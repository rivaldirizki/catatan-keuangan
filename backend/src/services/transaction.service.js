import { db } from '../config/database.js';
import { WalletService } from './wallet.service.js';

export const TransactionService = {
  async recordIncome(userId, walletId, categoryId, amount, date, notes = '', isFamily = false, familyId = null, idempotencyKey = null, companyId = null, isCompany = false, receiptUrl = null) {
    const numAmount = Number(amount);
    if (!Number.isFinite(numAmount) || numAmount <= 0) throw new Error('Amount must be greater than 0');
    const wallet = await WalletService.getWalletById(walletId);
    if (!wallet) throw new Error('Wallet not found');

    const isOwner = wallet.user_id === userId;
    const isFamilyWallet = isFamily && familyId && wallet.family_id === familyId && wallet.scope === 'family';
    const isCompanyWallet = isCompany && companyId && wallet.company_id === companyId && wallet.scope === 'company';
    if (!isOwner && !isFamilyWallet && !isCompanyWallet) {
      throw new Error('Akses ditolak: Dompet bukan milik Anda atau organisasi Anda');
    }

    if (idempotencyKey) {
      const existing = await db.query(
        'SELECT * FROM transactions WHERE idempotency_key = ? LIMIT 1',
        [idempotencyKey]
      );
      if (existing && existing.length > 0) {
        const tx = existing[0];
        const curWallet = await WalletService.getWalletById(tx.wallet_id);
        return {
          id: tx.id,
          user_id: tx.user_id,
          wallet_id: tx.wallet_id,
          type: tx.type,
          amount: Number(tx.amount),
          date: tx.transaction_date,
          new_wallet_balance: curWallet ? Number(curWallet.balance) : 0,
          already_processed: true,
          idempotency_key: idempotencyKey
        };
      }
    }

    return await db.transaction(async (trx) => {
      let validCategoryId = null;
      if (categoryId) {
        const catRows = await trx.query('SELECT id FROM categories WHERE id = ?', [Number(categoryId)]);
        if (catRows && catRows.length > 0) {
          validCategoryId = Number(categoryId);
        }
      }

      const scope = isCompany ? 'company' : (isFamily ? 'family' : 'personal');
      const insertRes = await trx.query(
        'INSERT INTO transactions (user_id, family_id, company_id, wallet_id, category_id, type, amount, transaction_date, notes, receipt_url, destination_wallet_id, destination_saving_id, debt_id, scope, idempotency_key) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [userId, isFamily ? familyId : null, isCompany ? companyId : null, walletId, validCategoryId, 'income', numAmount, date, notes, receiptUrl || null, null, null, null, scope, idempotencyKey]
      );

      const newBalance = Number(wallet.balance) + numAmount;
      await trx.query('UPDATE wallets SET balance = ? WHERE id = ?', [newBalance, walletId]);

      return {
        id: insertRes.insertId,
        user_id: userId,
        wallet_id: walletId,
        type: 'income',
        amount: numAmount,
        date,
        receipt_url: receiptUrl || null,
        new_wallet_balance: newBalance,
        idempotency_key: idempotencyKey
      };
    });
  },

  async recordExpense(userId, walletId, categoryId, amount, date, notes = '', isFamily = false, familyId = null, idempotencyKey = null, companyId = null, isCompany = false, receiptUrl = null) {
    const numAmount = Number(amount);
    if (!Number.isFinite(numAmount) || numAmount <= 0) throw new Error('Amount must be greater than 0');
    const wallet = await WalletService.getWalletById(walletId);
    if (!wallet) throw new Error('Wallet not found');

    const isOwner = wallet.user_id === userId;
    const isFamilyWallet = isFamily && familyId && wallet.family_id === familyId && wallet.scope === 'family';
    const isCompanyWallet = isCompany && companyId && wallet.company_id === companyId && wallet.scope === 'company';
    if (isCompany && !isCompanyWallet) {
      throw new Error('Akses ditolak: Pengeluaran perusahaan wajib menggunakan dompet perusahaan');
    }
    if (!isOwner && !isFamilyWallet && !isCompanyWallet) {
      throw new Error('Akses ditolak: Dompet bukan milik Anda atau organisasi Anda');
    }

    if (idempotencyKey) {
      const existing = await db.query(
        'SELECT * FROM transactions WHERE idempotency_key = ? LIMIT 1',
        [idempotencyKey]
      );
      if (existing && existing.length > 0) {
        const tx = existing[0];
        const curWallet = await WalletService.getWalletById(tx.wallet_id);
        return {
          id: tx.id,
          user_id: tx.user_id,
          wallet_id: tx.wallet_id,
          type: tx.type,
          amount: Number(tx.amount),
          date: tx.transaction_date,
          new_wallet_balance: curWallet ? Number(curWallet.balance) : 0,
          already_processed: true,
          idempotency_key: idempotencyKey
        };
      }
    }

    return await db.transaction(async (trx) => {
      const scope = isCompany ? 'company' : (isFamily ? 'family' : 'personal');
      let finalNotes = notes ? notes.trim() : '';
      if (isCompany && !isCompanyWallet && !finalNotes.includes('Talangan Pribadi')) {
        finalNotes = finalNotes ? `${finalNotes} (Talangan Pribadi)` : 'Talangan Pribadi';
      }

      let validCategoryId = null;
      if (categoryId) {
        const catRows = await trx.query('SELECT id FROM categories WHERE id = ?', [Number(categoryId)]);
        if (catRows && catRows.length > 0) {
          validCategoryId = Number(categoryId);
        }
      }

      const insertRes = await trx.query(
        'INSERT INTO transactions (user_id, family_id, company_id, wallet_id, category_id, type, amount, transaction_date, notes, receipt_url, destination_wallet_id, destination_saving_id, debt_id, scope, idempotency_key) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [userId, isFamily ? familyId : null, isCompany ? companyId : null, walletId, validCategoryId, 'expense', numAmount, date, finalNotes, receiptUrl || null, null, null, null, scope, idempotencyKey]
      );

      const newBalance = Number(wallet.balance) - numAmount;
      await trx.query('UPDATE wallets SET balance = ? WHERE id = ?', [newBalance, walletId]);

      return {
        id: insertRes.insertId,
        user_id: userId,
        wallet_id: walletId,
        type: 'expense',
        amount: numAmount,
        date,
        receipt_url: receiptUrl || null,
        new_wallet_balance: newBalance,
        idempotency_key: idempotencyKey
      };
    });
  },

  async transfer(userId, fromWalletId, toWalletId, amount, date, notes = '', idempotencyKey = null) {
    const numAmount = Number(amount);
    if (!Number.isFinite(numAmount) || numAmount <= 0) throw new Error('Amount must be greater than 0');
    if (Number(fromWalletId) === Number(toWalletId)) throw new Error('Source and destination wallets must be different');

    const fromWallet = await WalletService.getWalletById(fromWalletId);
    const toWallet = await WalletService.getWalletById(toWalletId);
    if (!fromWallet || !toWallet) throw new Error('Wallet not found');

    if (fromWallet.user_id !== userId) {
      throw new Error('Akses ditolak: Dompet sumber bukan milik Anda');
    }

    if (Number(fromWallet.balance) < numAmount) {
      throw new Error('Insufficient balance in source wallet');
    }

    if (idempotencyKey) {
      const existing = await db.query(
        'SELECT * FROM transactions WHERE idempotency_key = ? LIMIT 1',
        [idempotencyKey]
      );
      if (existing && existing.length > 0) {
        const curFrom = await WalletService.getWalletById(fromWalletId);
        const curTo = await WalletService.getWalletById(toWalletId);
        return {
          id: existing[0].id,
          success: true,
          from_wallet_balance: curFrom ? Number(curFrom.balance) : 0,
          to_wallet_balance: curTo ? Number(curTo.balance) : 0,
          already_processed: true,
          idempotency_key: idempotencyKey
        };
      }
    }

    return await db.transaction(async (trx) => {
      const insertRes = await trx.query(
        'INSERT INTO transactions (user_id, family_id, wallet_id, category_id, type, amount, transaction_date, notes, destination_wallet_id, destination_saving_id, debt_id, scope, idempotency_key) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [userId, null, fromWalletId, null, 'transfer', numAmount, date, notes, toWalletId, null, null, 'personal', idempotencyKey]
      );

      const newFromBal = Number(fromWallet.balance) - numAmount;
      const newToBal = Number(toWallet.balance) + numAmount;

      await trx.query('UPDATE wallets SET balance = ? WHERE id = ?', [newFromBal, fromWalletId]);
      await trx.query('UPDATE wallets SET balance = ? WHERE id = ?', [newToBal, toWalletId]);

      return {
        id: insertRes.insertId,
        success: true,
        from_wallet_balance: newFromBal,
        to_wallet_balance: newToBal,
        idempotency_key: idempotencyKey
      };
    });
  },

  async getTransactions(userId, familyId = null, familyView = false, filters = {}, companyId = null, companyView = false) {
    let sql = 'SELECT t.*, u.name as user_name, c.name as category_name, c.color as category_color, c.icon as category_icon FROM transactions t LEFT JOIN users u ON t.user_id = u.id LEFT JOIN categories c ON t.category_id = c.id WHERE ';
    const params = [];

    if (companyView && companyId) {
      sql += 't.company_id = ? AND t.scope = "company"';
      params.push(companyId);
    } else if (familyView && familyId) {
      const members = await db.query('SELECT id FROM users WHERE family_id = ?', [familyId]);
      const memberIds = (members || []).map(m => Number(m.id)).filter(Boolean);
      if (!memberIds.includes(Number(userId))) memberIds.push(Number(userId));
      const placeholders = memberIds.map(() => '?').join(', ');
      sql += `((t.family_id = ? AND t.scope = ?) OR (t.user_id IN (${placeholders}) AND (t.scope IS NULL OR t.scope != ?)))`;
      params.push(familyId, 'family', ...memberIds, 'company');
    } else {
      sql += 't.user_id = ? AND (t.scope IS NULL OR t.scope = "personal")';
      params.push(userId);
    }

    if (filters.user_id) {
      sql += ' AND t.user_id = ?';
      params.push(Number(filters.user_id));
    }
    if (filters.type) {
      sql += ' AND t.type = ?';
      params.push(filters.type);
    }
    if (filters.wallet_id) {
      sql += ' AND t.wallet_id = ?';
      params.push(Number(filters.wallet_id));
    }
    if (filters.startDate) {
      sql += ' AND t.transaction_date >= ?';
      params.push(filters.startDate);
    }
    if (filters.endDate) {
      sql += ' AND t.transaction_date <= ?';
      params.push(filters.endDate);
    }

    sql += ' ORDER BY t.transaction_date DESC, t.id DESC';
    return await db.query(sql, params);
  },

  async getMemberSummary(familyId, targetUserId) {
    const memberRows = await db.query('SELECT id, name, email, role, family_id FROM users WHERE id = ?', [targetUserId]);
    const member = memberRows && memberRows.length > 0 ? memberRows[0] : null;
    if (!member || Number(member.family_id) !== Number(familyId)) {
      throw new Error('Akses ditolak: Anggota bukan bagian dari keluarga ini');
    }

    const transactions = await db.query(
      'SELECT t.*, u.name as user_name, c.name as category_name, c.color as category_color, c.icon as category_icon FROM transactions t LEFT JOIN users u ON t.user_id = u.id LEFT JOIN categories c ON t.category_id = c.id WHERE t.user_id = ? AND t.scope != ? ORDER BY t.transaction_date DESC, t.id DESC',
      [targetUserId, 'company']
    );
    let totalIncome = 0;
    let totalExpense = 0;
    for (const tx of transactions) {
      if (tx.type === 'income') totalIncome += Number(tx.amount);
      if (tx.type === 'expense' || tx.type === 'saving_deposit') totalExpense += Number(tx.amount);
    }
    const wallets = await db.query('SELECT balance FROM wallets WHERE user_id = ? AND (scope IS NULL OR scope != ?)', [targetUserId, 'company']);
    const totalBalance = (wallets || []).reduce((sum, w) => sum + Number(w.balance || 0), 0);

    return {
      member,
      total_balance: totalBalance,
      total_income: totalIncome,
      total_expense: totalExpense,
      transactions: transactions || []
    };
  },

  async getSummary(userId, familyId = null, familyView = false, companyId = null, companyView = false) {
    const transactions = await this.getTransactions(userId, familyId, familyView, {}, companyId, companyView);
    let totalIncome = 0;
    let totalExpense = 0;

    for (const tx of transactions) {
      if (tx.type === 'income') totalIncome += Number(tx.amount);
      if (tx.type === 'expense' || tx.type === 'saving_deposit') totalExpense += Number(tx.amount);
    }

    const wallets = await WalletService.getWallets(userId, familyId, familyView, companyId, companyView);
    const totalBalance = wallets.reduce((acc, w) => acc + Number(w.balance), 0);

    return {
      total_balance: totalBalance,
      total_income: totalIncome,
      total_expense: totalExpense,
      net_cashflow: totalIncome - totalExpense
    };
  },

  async getCompanyCashflowLedger(companyId) {
    const rows = await db.query(
      `SELECT t.*, p.name as project_name, p.invoice_number as project_invoice_number
       FROM transactions t
       LEFT JOIN projects p ON t.project_id = p.id
       WHERE t.company_id = ? AND t.scope = ?
       ORDER BY t.transaction_date ASC, t.id ASC`,
      [companyId, 'company']
    );

    let runningBalance = 0;
    let totalCashIn = 0;
    let totalCashOut = 0;

    const entries = (rows || []).map((tx, idx) => {
      const amount = Number(tx.amount) || 0;
      let cashIn = 0;
      let cashOut = 0;

      if (tx.type === 'income') {
        cashIn = amount;
        totalCashIn += amount;
        runningBalance += amount;
      } else if (tx.type === 'expense' || tx.type === 'debt_payment' || tx.type === 'saving_deposit') {
        cashOut = amount;
        totalCashOut += amount;
        runningBalance -= amount;
      } else if (tx.type === 'saving_withdrawal') {
        cashIn = amount;
        totalCashIn += amount;
        runningBalance += amount;
      }

      const inv = tx.invoice_number || tx.project_invoice_number || null;
      const proj = tx.project_name || null;
      const invoiceOrProject = inv && proj
        ? `${inv} / ${proj}`
        : (inv || proj || 'Operasional Umum');

      return {
        row_number: idx + 1,
        id: tx.id,
        transaction_date: tx.transaction_date,
        invoice_number: inv,
        project_id: tx.project_id || null,
        project_name: proj,
        invoice_or_project: invoiceOrProject,
        description: tx.notes || '-',
        type: tx.type,
        cash_in: cashIn,
        cash_out: cashOut,
        balance: runningBalance
      };
    });

    return {
      summary: {
        total_cash_in: totalCashIn,
        total_cash_out: totalCashOut,
        final_balance: runningBalance
      },
      entries
    };
  },

  async deleteTransaction(userId, transactionId, companyId = null) {
    return await db.transaction(async (trx) => {
      const rows = await trx.query('SELECT * FROM transactions WHERE id = ?', [transactionId]);
      if (!rows || rows.length === 0) {
        throw new Error('Transaksi tidak ditemukan');
      }
      const tx = rows[0];

      const isOwner = Number(tx.user_id) === Number(userId);
      const isCompanyMember = tx.scope === 'company' && companyId && Number(tx.company_id) === Number(companyId);
      if (!isOwner && !isCompanyMember) {
        throw new Error('Akses ditolak untuk menghapus transaksi ini');
      }

      const amount = Number(tx.amount) || 0;
      const wallets = await trx.query('SELECT * FROM wallets WHERE id = ?', [tx.wallet_id]);
      if (wallets && wallets.length > 0) {
        const wallet = wallets[0];
        let delta = 0;
        if (tx.type === 'income' || tx.type === 'saving_withdrawal') {
          delta = -amount;
        } else if (tx.type === 'expense' || tx.type === 'debt_payment' || tx.type === 'saving_deposit') {
          delta = amount;
        }
        if (delta !== 0) {
          await trx.query('UPDATE wallets SET balance = ? WHERE id = ?', [Number(wallet.balance) + delta, wallet.id]);
        }
      }

      if (tx.project_id) {
        const projects = await trx.query('SELECT * FROM projects WHERE id = ?', [tx.project_id]);
        if (projects && projects.length > 0) {
          const p = projects[0];
          if (tx.type === 'income') {
            await trx.query('UPDATE projects SET current_income = ? WHERE id = ?', [Math.max(0, Number(p.current_income) - amount), p.id]);
          } else if (tx.type === 'expense') {
            await trx.query('UPDATE projects SET current_expense = ? WHERE id = ?', [Math.max(0, Number(p.current_expense) - amount), p.id]);
          }
        }
      }

      if (tx.debt_id && tx.type === 'debt_payment') {
        const debts = await trx.query('SELECT * FROM debts WHERE id = ?', [tx.debt_id]);
        if (debts && debts.length > 0) {
          const d = debts[0];
          const restored = Math.min(Number(d.total_amount), Number(d.remaining_amount) + amount);
          const status = restored >= Number(d.total_amount) ? 'unpaid' : 'partially_paid';
          await trx.query('UPDATE debts SET remaining_amount = ?, status = ? WHERE id = ?', [restored, status, d.id]);
        }
      }

      await trx.query('DELETE FROM transactions WHERE id = ?', [transactionId]);
      return { success: true, id: Number(transactionId), receipt_url: tx.receipt_url || null };
    });
  },

  async updateTransaction(userId, transactionId, data = {}, companyId = null) {
    return await db.transaction(async (trx) => {
      const rows = await trx.query('SELECT * FROM transactions WHERE id = ?', [transactionId]);
      if (!rows || rows.length === 0) {
        throw new Error('Transaksi tidak ditemukan');
      }
      const tx = rows[0];

      const isOwner = Number(tx.user_id) === Number(userId);
      const isCompanyMember = tx.scope === 'company' && companyId && Number(tx.company_id) === Number(companyId);
      if (!isOwner && !isCompanyMember) {
        throw new Error('Akses ditolak untuk mengedit transaksi ini');
      }

      const oldAmount = Number(tx.amount) || 0;
      const newAmount = data.amount !== undefined ? Number(data.amount) : oldAmount;
      if (!Number.isFinite(newAmount) || newAmount <= 0) {
        throw new Error('Nominal transaksi harus lebih besar dari 0');
      }

      const newType = data.type && ['income', 'expense'].includes(data.type) && ['income', 'expense'].includes(tx.type)
        ? data.type
        : tx.type;
      const newDate = data.transaction_date || data.date || tx.transaction_date;
      const newNotes = data.notes !== undefined ? String(data.notes).trim() : (tx.notes || '');
      const newCategoryId = data.category_id !== undefined
        ? (data.category_id ? Number(data.category_id) : null)
        : tx.category_id;
      const newWalletId = data.wallet_id !== undefined ? Number(data.wallet_id) : Number(tx.wallet_id);
      const newProjectId = data.project_id !== undefined
        ? (data.project_id ? Number(data.project_id) : null)
        : tx.project_id;
      const newReceiptUrl = data.receipt_url !== undefined ? (data.receipt_url || null) : (tx.receipt_url || null);
      const newClientVisible = data.is_client_visible !== undefined
        ? (data.is_client_visible ? 1 : 0)
        : (tx.is_client_visible !== undefined ? tx.is_client_visible : (newType === 'income' ? 1 : 0));
      const oldReceiptUrl = tx.receipt_url || null;

      // 1. Rollback old wallet effect
      const oldWallets = await trx.query('SELECT * FROM wallets WHERE id = ?', [tx.wallet_id]);
      if (oldWallets && oldWallets.length > 0) {
        const ow = oldWallets[0];
        let rollbackDelta = 0;
        if (tx.type === 'income' || tx.type === 'saving_withdrawal') rollbackDelta = -oldAmount;
        else if (tx.type === 'expense' || tx.type === 'debt_payment' || tx.type === 'saving_deposit') rollbackDelta = oldAmount;
        if (rollbackDelta !== 0) {
          await trx.query('UPDATE wallets SET balance = ? WHERE id = ?', [Number(ow.balance) + rollbackDelta, ow.id]);
        }
      }

      // 2. Rollback old project effect
      if (tx.project_id) {
        const oldProjects = await trx.query('SELECT * FROM projects WHERE id = ?', [tx.project_id]);
        if (oldProjects && oldProjects.length > 0) {
          const op = oldProjects[0];
          if (tx.type === 'income') {
            await trx.query('UPDATE projects SET current_income = ? WHERE id = ?', [Math.max(0, Number(op.current_income) - oldAmount), op.id]);
          } else if (tx.type === 'expense') {
            await trx.query('UPDATE projects SET current_expense = ? WHERE id = ?', [Math.max(0, Number(op.current_expense) - oldAmount), op.id]);
          }
        }
      }

      // 3. Rollback old debt payment effect
      if (tx.debt_id && tx.type === 'debt_payment') {
        const debts = await trx.query('SELECT * FROM debts WHERE id = ?', [tx.debt_id]);
        if (debts && debts.length > 0) {
          const d = debts[0];
          const restored = Math.min(Number(d.total_amount), Number(d.remaining_amount) + oldAmount);
          const status = restored >= Number(d.total_amount) ? 'unpaid' : 'partially_paid';
          await trx.query('UPDATE debts SET remaining_amount = ?, status = ? WHERE id = ?', [restored, status, d.id]);
        }
      }

      // 4. Apply new wallet effect
      const newWallets = await trx.query('SELECT * FROM wallets WHERE id = ?', [newWalletId]);
      if (!newWallets || newWallets.length === 0) {
        throw new Error('Dompet tujuan tidak ditemukan');
      }
      const nw = newWallets[0];
      let applyDelta = 0;
      if (newType === 'income' || newType === 'saving_withdrawal') applyDelta = newAmount;
      else if (newType === 'expense' || newType === 'debt_payment' || newType === 'saving_deposit') applyDelta = -newAmount;
      await trx.query('UPDATE wallets SET balance = ? WHERE id = ?', [Number(nw.balance) + applyDelta, nw.id]);

      // 5. Apply new project effect
      if (newProjectId) {
        const newProjects = await trx.query('SELECT * FROM projects WHERE id = ?', [newProjectId]);
        if (newProjects && newProjects.length > 0) {
          const np = newProjects[0];
          if (newType === 'income') {
            await trx.query('UPDATE projects SET current_income = ? WHERE id = ?', [Number(np.current_income) + newAmount, np.id]);
          } else if (newType === 'expense') {
            await trx.query('UPDATE projects SET current_expense = ? WHERE id = ?', [Number(np.current_expense) + newAmount, np.id]);
          }
        }
      }

      // 6. Apply new debt payment effect
      if (tx.debt_id && newType === 'debt_payment') {
        const debts = await trx.query('SELECT * FROM debts WHERE id = ?', [tx.debt_id]);
        if (debts && debts.length > 0) {
          const d = debts[0];
          const nextRemaining = Math.max(0, Number(d.remaining_amount) - newAmount);
          const nextStatus = nextRemaining === 0 ? 'paid' : (nextRemaining < Number(d.total_amount) ? 'partially_paid' : 'unpaid');
          await trx.query('UPDATE debts SET remaining_amount = ?, status = ? WHERE id = ?', [nextRemaining, nextStatus, d.id]);
        }
      }

      // 7. Update transaction row
      await trx.query(
        'UPDATE transactions SET wallet_id = ?, category_id = ?, project_id = ?, type = ?, amount = ?, transaction_date = ?, notes = ?, receipt_url = ?, is_client_visible = ? WHERE id = ?',
        [newWalletId, newCategoryId, newProjectId, newType, newAmount, newDate, newNotes, newReceiptUrl, newClientVisible, transactionId]
      );

      return {
        success: true,
        id: Number(transactionId),
        wallet_id: newWalletId,
        project_id: newProjectId,
        type: newType,
        amount: newAmount,
        transaction_date: newDate,
        notes: newNotes,
        receipt_url: newReceiptUrl,
        old_receipt_url: oldReceiptUrl !== newReceiptUrl ? oldReceiptUrl : null
      };
    });
  }
};
