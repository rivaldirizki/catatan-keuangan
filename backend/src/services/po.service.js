import crypto from 'node:crypto';
import { db } from '../config/database.js';
import { CoaService } from './coa.service.js';

async function resolveFallbackWallet(trx, companyId, userId, linkedWalletId = null) {
  if (linkedWalletId) {
    const linked = await trx.query('SELECT * FROM wallets WHERE id = ?', [linkedWalletId]);
    if (linked && linked.length > 0) {
      return { wallet: linked[0], shouldDeductBalance: true };
    }
  }
  const compWallets = await trx.query(
    'SELECT * FROM wallets WHERE company_id = ? AND scope = ? LIMIT 1',
    [companyId, 'company']
  );
  if (compWallets && compWallets.length > 0) {
    return { wallet: compWallets[0], shouldDeductBalance: true };
  }
  const userWallets = await trx.query('SELECT * FROM wallets WHERE user_id = ? LIMIT 1', [userId]);
  if (userWallets && userWallets.length > 0) {
    return { wallet: userWallets[0], shouldDeductBalance: false };
  }
  throw new Error('Tidak ada dompet kas yang tersedia untuk mencatat transaksi PO');
}

async function processSplitPayments(trx, companyId, userId, po, rawSplits, paymentDate) {
  const splits = Array.isArray(rawSplits) ? rawSplits : [];
  if (splits.length === 0) {
    throw new Error('Minimal satu akun pembayaran COA harus dipilih');
  }

  const remaining = Math.max(0, Number(po.total_amount) - Number(po.paid_amount || 0));
  if (remaining <= 0) {
    throw new Error('PO ini sudah lunas');
  }

  let totalSplitAmount = 0;
  const validatedSplits = [];

  for (const item of splits) {
    const coaId = Number(item.coa_id);
    const amt = Number(item.amount);
    if (!coaId || !Number.isFinite(amt) || amt <= 0) {
      throw new Error('Setiap baris split payment harus memilih Akun COA dan nominal > 0');
    }

    const coaRows = await trx.query(
      'SELECT * FROM chart_of_accounts WHERE id = ? AND company_id = ?',
      [coaId, companyId]
    );
    if (!coaRows || coaRows.length === 0) {
      throw new Error(`Akun COA (ID: ${coaId}) tidak ditemukan di perusahaan ini`);
    }

    totalSplitAmount += amt;
    validatedSplits.push({
      coa: coaRows[0],
      amount: amt,
      reference_no: item.reference_no ? String(item.reference_no).trim() : null,
      notes: item.notes ? String(item.notes).trim() : null
    });
  }

  if (totalSplitAmount > remaining) {
    throw new Error(`Total split payment (Rp ${totalSplitAmount.toLocaleString('id-ID')}) melebihi sisa tagihan PO (Rp ${remaining.toLocaleString('id-ID')})`);
  }

  const groupId = crypto.randomUUID();
  const payDate = paymentDate || new Date().toISOString().split('T')[0];
  const createdPayments = [];

  for (const split of validatedSplits) {
    const { wallet, shouldDeductBalance } = await resolveFallbackWallet(trx, companyId, userId, split.coa.wallet_id);

    if (shouldDeductBalance) {
      const newBal = Number(wallet.balance || 0) - split.amount;
      await trx.query('UPDATE wallets SET balance = ? WHERE id = ?', [newBal, wallet.id]);
    }

    const txNotes = `[PO: ${po.po_number}] ${po.vendor_name} via ${split.coa.code} - ${split.coa.name}${split.notes ? ` (${split.notes})` : ''}`;
    const txRes = await trx.query(
      `INSERT INTO transactions (user_id, company_id, project_id, invoice_number, wallet_id, category_id, type, amount, transaction_date, notes, scope)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [userId, companyId, po.project_id || null, po.po_number, wallet.id, null, 'expense', split.amount, payDate, txNotes, 'company']
    );

    const payRes = await trx.query(
      `INSERT INTO po_payments (po_id, company_id, payment_group_id, coa_id, amount, payment_date, reference_no, notes, transaction_id, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [po.id, companyId, groupId, split.coa.id, split.amount, payDate, split.reference_no, split.notes, txRes.insertId, userId]
    );

    createdPayments.push({
      id: payRes.insertId,
      payment_group_id: groupId,
      coa_id: split.coa.id,
      coa_code: split.coa.code,
      coa_name: split.coa.name,
      amount: split.amount,
      payment_date: payDate,
      reference_no: split.reference_no,
      notes: split.notes,
      transaction_id: txRes.insertId
    });
  }

  const newPaidAmount = Number(po.paid_amount || 0) + totalSplitAmount;
  const newStatus = newPaidAmount >= Number(po.total_amount) ? 'paid' : 'partial';

  await trx.query(
    'UPDATE purchase_orders SET paid_amount = ?, payment_status = ? WHERE id = ? AND company_id = ?',
    [newPaidAmount, newStatus, po.id, companyId]
  );

  if (po.project_id) {
    const projRows = await trx.query('SELECT id, current_expense FROM projects WHERE id = ?', [po.project_id]);
    if (projRows && projRows.length > 0) {
      const updatedExp = Number(projRows[0].current_expense || 0) + totalSplitAmount;
      await trx.query('UPDATE projects SET current_expense = ? WHERE id = ?', [updatedExp, po.project_id]);
    }
  }

  return {
    payment_group_id: groupId,
    paid_now: totalSplitAmount,
    paid_amount: newPaidAmount,
    remaining_amount: Math.max(0, Number(po.total_amount) - newPaidAmount),
    payment_status: newStatus,
    payments: createdPayments
  };
}

export const PoService = {
  async createPurchaseOrder(companyId, userId, data = {}) {
    await CoaService.ensureDefaultCoa(companyId);

    const poNumber = data.po_number ? String(data.po_number).trim() : `PO-${Date.now().toString().slice(-6)}`;
    const vendorName = data.vendor_name ? String(data.vendor_name).trim() : '';
    if (!vendorName) throw new Error('Nama vendor / supplier wajib diisi');

    const totalAmount = Number(data.total_amount);
    if (!Number.isFinite(totalAmount) || totalAmount <= 0) {
      throw new Error('Total nominal PO harus lebih besar dari 0');
    }

    const issueDate = data.issue_date || new Date().toISOString().split('T')[0];
    const dueDate = data.due_date || null;
    const projectId = data.project_id ? Number(data.project_id) : null;
    const expenseCoaId = data.expense_coa_id ? Number(data.expense_coa_id) : null;
    const description = data.description ? String(data.description).trim() : null;

    return await db.transaction(async (trx) => {
      const insertRes = await trx.query(
        `INSERT INTO purchase_orders (company_id, project_id, po_number, vendor_name, description, issue_date, due_date, total_amount, paid_amount, payment_status, expense_coa_id, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [companyId, projectId, poNumber, vendorName, description, issueDate, dueDate, totalAmount, 0, 'unpaid', expenseCoaId, userId]
      );

      const po = {
        id: insertRes.insertId,
        company_id: companyId,
        project_id: projectId,
        po_number: poNumber,
        vendor_name: vendorName,
        description,
        issue_date: issueDate,
        due_date: dueDate,
        total_amount: totalAmount,
        paid_amount: 0,
        remaining_amount: totalAmount,
        payment_status: 'unpaid',
        expense_coa_id: expenseCoaId,
        created_by: userId
      };

      const initialSplits = Array.isArray(data.initial_payments) ? data.initial_payments : [];
      let paymentResult = null;
      if (initialSplits.length > 0) {
        paymentResult = await processSplitPayments(trx, companyId, userId, po, initialSplits, data.payment_date || issueDate);
        po.paid_amount = paymentResult.paid_amount;
        po.remaining_amount = paymentResult.remaining_amount;
        po.payment_status = paymentResult.payment_status;
      }

      return {
        ...po,
        payments: paymentResult ? paymentResult.payments : []
      };
    });
  },

  async recordPoPayment(companyId, userId, poId, payload = {}) {
    const rawSplits = Array.isArray(payload.splits) && payload.splits.length > 0
      ? payload.splits
      : (payload.coa_id && payload.amount ? [{
          coa_id: payload.coa_id,
          amount: payload.amount,
          reference_no: payload.reference_no || null,
          notes: payload.notes || null
        }] : []);

    return await db.transaction(async (trx) => {
      const rows = await trx.query(
        'SELECT * FROM purchase_orders WHERE id = ? AND company_id = ?',
        [poId, companyId]
      );
      if (!rows || rows.length === 0) {
        throw new Error('Purchase Order tidak ditemukan');
      }
      return await processSplitPayments(trx, companyId, userId, rows[0], rawSplits, payload.payment_date);
    });
  },

  async getPurchaseOrders(companyId, { projectId = null, paymentStatus = null } = {}) {
    let sql = `SELECT po.*, p.name as project_name
               FROM purchase_orders po
               LEFT JOIN projects p ON po.project_id = p.id
               WHERE po.company_id = ?`;
    const params = [companyId];

    if (projectId) {
      sql += ' AND po.project_id = ?';
      params.push(Number(projectId));
    }
    if (paymentStatus) {
      sql += ' AND po.payment_status = ?';
      params.push(paymentStatus);
    }
    sql += ' ORDER BY po.id DESC';

    const orders = await db.query(sql, params);
    if (!orders || orders.length === 0) {
      return {
        summary: { total_po_amount: 0, total_paid_amount: 0, total_remaining_amount: 0, count: 0 },
        items: []
      };
    }

    const allPayments = await db.query(
      `SELECT pay.*, coa.code as coa_code, coa.name as coa_name
       FROM po_payments pay
       LEFT JOIN chart_of_accounts coa ON pay.coa_id = coa.id
       WHERE pay.company_id = ?
       ORDER BY pay.id ASC`,
      [companyId]
    );

    let totalPo = 0;
    let totalPaid = 0;

    const items = orders.map((po, idx) => {
      const totalAmt = Number(po.total_amount) || 0;
      const paidAmt = Number(po.paid_amount) || 0;
      const remAmt = Math.max(0, totalAmt - paidAmt);
      totalPo += totalAmt;
      totalPaid += paidAmt;

      const payments = (allPayments || []).filter(pay => Number(pay.po_id) === Number(po.id));
      return {
        row_number: idx + 1,
        ...po,
        total_amount: totalAmt,
        paid_amount: paidAmt,
        remaining_amount: remAmt,
        payments
      };
    });

    return {
      summary: {
        total_po_amount: totalPo,
        total_paid_amount: totalPaid,
        total_remaining_amount: Math.max(0, totalPo - totalPaid),
        count: items.length
      },
      items
    };
  },

  async getPurchaseOrderById(companyId, poId) {
    const rows = await db.query(
      `SELECT po.*, p.name as project_name
       FROM purchase_orders po
       LEFT JOIN projects p ON po.project_id = p.id
       WHERE po.id = ? AND po.company_id = ?`,
      [poId, companyId]
    );
    if (!rows || rows.length === 0) {
      throw new Error('Purchase Order tidak ditemukan');
    }
    const po = rows[0];
    const payments = await db.query(
      `SELECT pay.*, coa.code as coa_code, coa.name as coa_name
       FROM po_payments pay
       LEFT JOIN chart_of_accounts coa ON pay.coa_id = coa.id
       WHERE pay.po_id = ?
       ORDER BY pay.id ASC`,
      [poId]
    );

    const totalAmt = Number(po.total_amount) || 0;
    const paidAmt = Number(po.paid_amount) || 0;

    return {
      ...po,
      total_amount: totalAmt,
      paid_amount: paidAmt,
      remaining_amount: Math.max(0, totalAmt - paidAmt),
      payments: payments || []
    };
  }
};
