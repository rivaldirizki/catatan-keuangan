import { db } from '../config/database.js';
import { WalletService } from './wallet.service.js';
import { AuthService } from './auth.service.js';
import { getWibDateString } from '../utils/wib_date.js';

function computeDueStatus(debt, today = getWibDateString()) {
  if (debt.status === 'paid' || Number(debt.remaining_amount) <= 0) {
    return 'paid';
  }
  if (debt.due_date < today) {
    return 'overdue';
  }
  const diffDays = Math.ceil((new Date(debt.due_date) - new Date(today)) / (1000 * 60 * 60 * 24));
  if (diffDays <= 3) {
    return 'due_soon';
  }
  return Number(debt.remaining_amount) < Number(debt.total_amount) ? 'partially_paid' : 'unpaid';
}

export const DebtService = {
  async createDebt(userId, type, personName, amount, dueDate, notes = '', scope = 'personal', familyId = null, companyId = null, installmentsCount = 1, idempotencyKey = null, invoiceDate = null, principalAmount = null, interestAmount = 0, walletId = null, receiptUrl = null) {
    const rawPrincipal = principalAmount !== null && principalAmount !== undefined ? Number(principalAmount) : Number(amount);
    const numInterest = Math.max(0, Number(interestAmount) || 0);
    const numPrincipal = Number(rawPrincipal);
    const numAmount = numPrincipal + numInterest;
    if (!Number.isFinite(numPrincipal) || numPrincipal <= 0) throw new Error('Debt principal amount must be greater than 0');
    if (!['payable', 'receivable'].includes(type)) {
      throw new Error("Invalid debt type: must be 'payable' or 'receivable'");
    }

    if (idempotencyKey) {
      const existing = await db.query(
        'SELECT * FROM debts WHERE idempotency_key = ? LIMIT 1',
        [idempotencyKey]
      );
      if (existing && existing.length > 0) {
        const d = existing[0];
        return {
          id: d.id,
          user_id: d.user_id,
          family_id: d.family_id,
          company_id: d.company_id,
          type: d.type,
          person_name: d.person_name,
          principal_amount: Number(d.principal_amount ?? d.total_amount),
          interest_amount: Number(d.interest_amount ?? 0),
          total_amount: Number(d.total_amount),
          remaining_amount: Number(d.remaining_amount),
          installments_count: Number(d.installments_count || 1),
          installment_amount: Math.round(Number(d.total_amount) / Math.max(1, Number(d.installments_count || 1))),
          invoice_date: d.invoice_date || null,
          due_date: d.due_date,
          status: d.status,
          scope: d.scope,
          notes: d.notes,
          already_processed: true,
          idempotency_key: idempotencyKey
        };
      }
    }

    const numInstallments = Math.max(1, Number(installmentsCount) || 1);
    const targetScope = ['personal', 'family', 'company'].includes(scope) ? scope : 'personal';
    const famId = targetScope === 'family' ? familyId : null;
    const compId = targetScope === 'company' ? companyId : null;
    const invDate = invoiceDate || null;

    return await db.transaction(async (trx) => {
      const insertRes = await trx.query(
        'INSERT INTO debts (user_id, family_id, company_id, type, person_name, principal_amount, interest_amount, total_amount, remaining_amount, installments_count, invoice_date, due_date, status, scope, notes, idempotency_key) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [userId, famId, compId, type, personName.trim(), numPrincipal, numInterest, numAmount, numAmount, numInstallments, invDate, dueDate, 'unpaid', targetScope, notes || '', idempotencyKey]
      );

      let creditedWalletId = null;
      let newWalletBalance = null;
      if (targetScope === 'company' && type === 'payable' && compId) {
        let targetWallet = null;
        if (walletId) {
          const wRows = await trx.query('SELECT * FROM wallets WHERE id = ? AND company_id = ? AND scope = "company"', [walletId, compId]);
          if (wRows && wRows.length > 0) targetWallet = wRows[0];
        }
        if (!targetWallet) {
          const wRows = await trx.query('SELECT * FROM wallets WHERE company_id = ? AND scope = "company" ORDER BY id ASC LIMIT 1', [compId]);
          if (wRows && wRows.length > 0) targetWallet = wRows[0];
        }
        if (targetWallet) {
          creditedWalletId = targetWallet.id;
          newWalletBalance = Number(targetWallet.balance) + numPrincipal;
          await trx.query('UPDATE wallets SET balance = ? WHERE id = ?', [newWalletBalance, targetWallet.id]);

          const txDate = invDate || getWibDateString();
          const txNotes = notes ? `Pencairan Hutang Modal (${personName.trim()}): ${notes}` : `Pencairan Hutang Modal dari ${personName.trim()}`;
          await trx.query(
            'INSERT INTO transactions (user_id, family_id, company_id, wallet_id, category_id, type, amount, transaction_date, notes, receipt_url, destination_wallet_id, destination_saving_id, debt_id, scope) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [userId, null, compId, targetWallet.id, null, 'income', numPrincipal, txDate, txNotes, receiptUrl || null, null, null, insertRes.insertId, 'company']
          );
        }
      }

      return {
        id: insertRes.insertId,
        user_id: userId,
        family_id: famId,
        company_id: compId,
        type,
        person_name: personName.trim(),
        principal_amount: numPrincipal,
        interest_amount: numInterest,
        total_amount: numAmount,
        remaining_amount: numAmount,
        installments_count: numInstallments,
        installment_amount: Math.round(numAmount / numInstallments),
        invoice_date: invDate,
        due_date: dueDate,
        status: 'unpaid',
        scope: targetScope,
        notes: notes || '',
        credited_wallet_id: creditedWalletId,
        new_wallet_balance: newWalletBalance
      };
    });
  },

  async getDebtById(debtId) {
    const rows = await db.query('SELECT * FROM debts WHERE id = ?', [debtId]);
    if (!rows || rows.length === 0) return null;
    const debt = rows[0];
    const total = Number(debt.total_amount);
    const count = Number(debt.installments_count || 1);
    return {
      ...debt,
      principal_amount: Number(debt.principal_amount ?? total),
      interest_amount: Number(debt.interest_amount ?? 0),
      total_amount: total,
      remaining_amount: Number(debt.remaining_amount),
      installments_count: count,
      installment_amount: Math.round(total / count),
      computed_status: computeDueStatus(debt)
    };
  },

  async getDebts(userId, familyId = null, companyIdOrFamilyView = null, viewModeParam = null) {
    let companyId = null;
    let viewMode = 'personal';

    if (typeof companyIdOrFamilyView === 'boolean') {
      viewMode = companyIdOrFamilyView ? 'family' : 'personal';
    } else {
      companyId = companyIdOrFamilyView;
      viewMode = viewModeParam || (familyId && viewModeParam === 'family' ? 'family' : 'personal');
    }

    let sql = 'SELECT * FROM debts WHERE ';
    const params = [];

    if (viewMode === 'family' && familyId) {
      sql += '((family_id = ? AND scope = "family") OR (user_id = ? AND scope = "family"))';
      params.push(familyId, userId);
    } else if (viewMode === 'company' && companyId) {
      sql += '(company_id = ? AND scope = "company")';
      params.push(companyId);
    } else {
      sql += '(user_id = ? AND (scope IS NULL OR scope = "personal"))';
      params.push(userId);
    }
    sql += ' ORDER BY due_date ASC';

    const rows = await db.query(sql, params);
    return (rows || []).map(debt => {
      const total = Number(debt.total_amount);
      const count = Number(debt.installments_count || 1);
      return {
        ...debt,
        principal_amount: Number(debt.principal_amount ?? total),
        interest_amount: Number(debt.interest_amount ?? 0),
        total_amount: total,
        remaining_amount: Number(debt.remaining_amount),
        installments_count: count,
        installment_amount: Math.round(total / count),
        computed_status: computeDueStatus(debt)
      };
    });
  },

  async getDebtReminders(userId, familyId = null, companyId = null, today = getWibDateString()) {
    const allDebts = await db.query('SELECT * FROM debts WHERE status != "paid" ORDER BY due_date ASC');

    const relevant = (allDebts || []).filter(d => {
      const rem = Number(d.remaining_amount || 0);
      if (rem <= 0 || d.status === 'paid') return false;

      // 1. Personal debt of this user
      if (d.user_id === userId && (d.scope === 'personal' || !d.scope)) return true;
      // 2. Family debt for family members
      if (familyId && d.family_id === familyId && d.scope === 'family') return true;
      // 3. Company debt for company members
      if (companyId && d.company_id === companyId && d.scope === 'company') return true;
      return false;
    });

    return relevant.map(d => {
      const remaining = Number(d.remaining_amount);
      const total = Number(d.total_amount);
      const count = Number(d.installments_count || 1);
      const installmentAmt = Math.round(total / count);

      const dueDateObj = new Date(d.due_date);
      const todayObj = new Date(today);
      const diffDays = Math.ceil((dueDateObj - todayObj) / (1000 * 60 * 60 * 24));
      const isOverdue = diffDays < 0;

      let scopeLabel = 'Pribadi';
      if (d.scope === 'family') scopeLabel = 'Keluarga';
      else if (d.scope === 'company') scopeLabel = 'Perusahaan';

      let urgency = 'normal';
      let title = '';
      if (isOverdue) {
        urgency = 'high';
        title = `Tagihan Lewat Jatuh Tempo (${scopeLabel})`;
      } else if (diffDays === 0) {
        urgency = 'high';
        title = `Jatuh Tempo Hari Ini (${scopeLabel})`;
      } else if (diffDays <= 3) {
        urgency = 'medium';
        title = `Jatuh Tempo dalam ${diffDays} Hari (${scopeLabel})`;
      } else {
        urgency = 'low';
        title = `Pengingat Tagihan (${scopeLabel})`;
      }

      const actionText = d.type === 'payable' ? 'Hutang kepada' : 'Piutang dari';
      const cicilanText = count > 1 ? ` (${count}x cicilan @ Rp ${installmentAmt.toLocaleString('id-ID')})` : '';
      const message = `${actionText} ${d.person_name} sisa Rp ${remaining.toLocaleString('id-ID')}${cicilanText} jatuh tempo ${d.due_date}.`;

      return {
        id: d.id,
        debt_id: d.id,
        type: d.type,
        person_name: d.person_name,
        scope: d.scope || 'personal',
        scope_label: scopeLabel,
        total_amount: total,
        remaining_amount: remaining,
        installments_count: count,
        installment_amount: installmentAmt,
        due_date: d.due_date,
        days_left: diffDays,
        is_overdue: isOverdue,
        is_due_today: diffDays === 0,
        urgency,
        title,
        message
      };
    });
  },

  async recordPayment(userId, debtId, walletId, paymentAmount, date = getWibDateString(), notes = '', receiptUrl = null) {
    const numPayment = Number(paymentAmount);
    if (!Number.isFinite(numPayment) || numPayment <= 0) throw new Error('Payment amount must be greater than 0');

    const debt = await this.getDebtById(debtId);
    if (!debt) throw new Error('Debt record not found');
    if (debt.status === 'paid' || debt.remaining_amount <= 0) {
      throw new Error('Debt is already fully paid');
    }

    const user = await AuthService.getUserById(userId);
    const isOwner = debt.user_id === userId;
    const isFamilyDebt = debt.scope === 'family' && user?.family_id && debt.family_id === user.family_id;
    const isCompanyDebt = debt.scope === 'company' && user?.company_id && debt.company_id === user.company_id;
    if (!isOwner && !isFamilyDebt && !isCompanyDebt) {
      throw new Error('Akses ditolak: Tagihan bukan milik Anda');
    }

    const wallet = await WalletService.getWalletById(walletId);
    if (!wallet) throw new Error('Wallet not found');
    const isWalletOwner = wallet.user_id === userId;
    const isCompanyWallet = isCompanyDebt && wallet.scope === 'company' && Number(wallet.company_id) === Number(debt.company_id);
    const isFamilyWallet = isFamilyDebt && wallet.scope === 'family' && Number(wallet.family_id) === Number(debt.family_id);
    if (!isWalletOwner && !isCompanyWallet && !isFamilyWallet) {
      throw new Error('Akses ditolak: Dompet bukan milik Anda atau perusahaan Anda');
    }

    return await db.transaction(async (trx) => {
      const newRemaining = Math.max(0, Number(debt.remaining_amount) - numPayment);
      const newStatus = newRemaining === 0 ? 'paid' : 'partially_paid';

      await trx.query('UPDATE debts SET remaining_amount = ?, status = ? WHERE id = ?', [newRemaining, newStatus, debtId]);

      const walletDelta = debt.type === 'payable' ? -numPayment : numPayment;
      const newWalletBal = Number(wallet.balance) + walletDelta;
      await trx.query('UPDATE wallets SET balance = ? WHERE id = ?', [newWalletBal, walletId]);

      const txType = 'debt_payment';
      const memo = notes || (debt.type === 'payable' ? `Bayar hutang ke: ${debt.person_name}` : `Terima piutang dari: ${debt.person_name}`);
      await trx.query(
        'INSERT INTO transactions (user_id, family_id, company_id, wallet_id, category_id, type, amount, transaction_date, notes, receipt_url, destination_wallet_id, destination_saving_id, debt_id, scope) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [userId, debt.family_id, debt.company_id || null, walletId, null, txType, numPayment, date, memo, receiptUrl || null, null, null, debtId, debt.scope]
      );

      return {
        success: true,
        debt_id: debtId,
        remaining_amount: newRemaining,
        status: newStatus,
        wallet_id: walletId,
        new_wallet_balance: newWalletBal
      };
    });
  },

  async getCompanyCapitalInvestments(companyId) {
    const rows = await db.query(
      'SELECT * FROM debts WHERE company_id = ? AND scope = ? AND type = ? ORDER BY due_date ASC, id ASC',
      [companyId, 'company', 'payable']
    );

    let totalTransferred = 0;
    let totalRemaining = 0;

    const items = (rows || []).map((d, idx) => {
      const total = Number(d.total_amount) || 0;
      const remaining = Number(d.remaining_amount) || 0;
      totalTransferred += total;
      totalRemaining += remaining;

      return {
        row_number: idx + 1,
        id: d.id,
        person_name: d.person_name,
        description: d.notes ? `${d.person_name} - ${d.notes}` : d.person_name,
        notes: d.notes || '',
        invoice_date: d.invoice_date || null,
        total_amount: total,
        remaining_amount: remaining,
        due_date: d.due_date,
        status: d.status,
        computed_status: computeDueStatus(d)
      };
    });

    return {
      summary: {
        total_capital_transferred: totalTransferred,
        total_capital_remaining: totalRemaining,
        total_capital_repaid: Math.max(0, totalTransferred - totalRemaining)
      },
      items
    };
  },

  async updateDebt(userId, debtId, data = {}) {
    const debt = await this.getDebtById(debtId);
    if (!debt) throw new Error('Catatan hutang/piutang tidak ditemukan');

    const user = await AuthService.getUserById(userId);
    const isOwner = debt.user_id === userId;
    const isFamilyDebt = debt.scope === 'family' && user?.family_id && debt.family_id === user.family_id;
    const isCompanyDebt = debt.scope === 'company' && user?.company_id && debt.company_id === user.company_id;
    if (!isOwner && !isFamilyDebt && !isCompanyDebt) {
      throw new Error('Akses ditolak: Tagihan bukan milik Anda');
    }

    const oldPrincipal = Number(debt.principal_amount ?? debt.total_amount);
    const newPrincipal = data.principal_amount !== undefined
      ? Number(data.principal_amount)
      : (data.amount !== undefined && data.interest_amount === undefined ? Number(data.amount) : oldPrincipal);
    const newInterest = data.interest_amount !== undefined
      ? Math.max(0, Number(data.interest_amount) || 0)
      : Number(debt.interest_amount ?? 0);

    if (!Number.isFinite(newPrincipal) || newPrincipal <= 0) {
      throw new Error('Nominal pokok harus lebih besar dari 0');
    }

    const newTotal = newPrincipal + newInterest;
    const alreadyPaid = Math.max(0, Number(debt.total_amount) - Number(debt.remaining_amount));
    const newRemaining = Math.max(0, newTotal - alreadyPaid);
    const newStatus = newRemaining === 0 ? 'paid' : (alreadyPaid > 0 ? 'partially_paid' : 'unpaid');

    const personName = data.person_name !== undefined ? String(data.person_name).trim() : debt.person_name;
    const dueDate = data.due_date || debt.due_date;
    const invoiceDate = data.invoice_date !== undefined ? (data.invoice_date || null) : debt.invoice_date;
    const installmentsCount = data.installments_count !== undefined
      ? Math.max(1, Number(data.installments_count) || 1)
      : debt.installments_count;
    const notes = data.notes !== undefined ? String(data.notes) : (debt.notes || '');

    return await db.transaction(async (trx) => {
      await trx.query(
        'UPDATE debts SET person_name = ?, principal_amount = ?, interest_amount = ?, total_amount = ?, remaining_amount = ?, installments_count = ?, invoice_date = ?, due_date = ?, status = ?, notes = ? WHERE id = ?',
        [personName, newPrincipal, newInterest, newTotal, newRemaining, installmentsCount, invoiceDate, dueDate, newStatus, notes, debtId]
      );

      // Update linked company capital inflow transaction if principal changed
      if (debt.scope === 'company' && debt.type === 'payable') {
        const txRows = await trx.query(
          'SELECT * FROM transactions WHERE debt_id = ? AND type = ? ORDER BY id ASC LIMIT 1',
          [debtId, 'income']
        );
        if (txRows && txRows.length > 0) {
          const inflowTx = txRows[0];
          const oldTxAmt = Number(inflowTx.amount) || 0;
          const diff = newPrincipal - oldTxAmt;
          await trx.query(
            'UPDATE transactions SET amount = ?, notes = ? WHERE id = ?',
            [newPrincipal, notes ? `Pencairan Hutang Modal (${personName}): ${notes}` : `Pencairan Hutang Modal dari ${personName}`, inflowTx.id]
          );
          if (diff !== 0) {
            const wRows = await trx.query('SELECT * FROM wallets WHERE id = ?', [inflowTx.wallet_id]);
            if (wRows && wRows.length > 0) {
              await trx.query('UPDATE wallets SET balance = ? WHERE id = ?', [Number(wRows[0].balance) + diff, wRows[0].id]);
            }
          }
        }
      }

      return {
        id: Number(debtId),
        person_name: personName,
        principal_amount: newPrincipal,
        interest_amount: newInterest,
        total_amount: newTotal,
        remaining_amount: newRemaining,
        installments_count: installmentsCount,
        invoice_date: invoiceDate,
        due_date: dueDate,
        status: newStatus,
        notes
      };
    });
  },

  async deleteDebt(userId, debtId) {
    const debt = await this.getDebtById(debtId);
    if (!debt) throw new Error('Catatan hutang/piutang tidak ditemukan');

    const user = await AuthService.getUserById(userId);
    const isOwner = debt.user_id === userId;
    const isFamilyDebt = debt.scope === 'family' && user?.family_id && debt.family_id === user.family_id;
    const isCompanyDebt = debt.scope === 'company' && user?.company_id && debt.company_id === user.company_id;
    if (!isOwner && !isFamilyDebt && !isCompanyDebt) {
      throw new Error('Akses ditolak: Tagihan bukan milik Anda');
    }

    return await db.transaction(async (trx) => {
      const txRows = await trx.query('SELECT * FROM transactions WHERE debt_id = ?', [debtId]);
      for (const tx of (txRows || [])) {
        const amt = Number(tx.amount) || 0;
        const wRows = await trx.query('SELECT * FROM wallets WHERE id = ?', [tx.wallet_id]);
        if (wRows && wRows.length > 0) {
          const delta = tx.type === 'income' ? -amt : amt;
          await trx.query('UPDATE wallets SET balance = ? WHERE id = ?', [Number(wRows[0].balance) + delta, wRows[0].id]);
        }
      }
      await trx.query('DELETE FROM transactions WHERE debt_id = ?', [debtId]);
      await trx.query('DELETE FROM debts WHERE id = ?', [debtId]);
      return { success: true, id: Number(debtId) };
    });
  }
};
