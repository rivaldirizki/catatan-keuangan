import { db } from '../config/database.js';
import { getWibDateString } from '../utils/wib_date.js';

let cashbackTableEnsured = false;

async function ensureCashbackTable() {
  if (cashbackTableEnsured) return;
  try {
    await db.query(`
      CREATE TABLE IF NOT EXISTS project_cashback_disbursements (
        id INT AUTO_INCREMENT PRIMARY KEY,
        ref_code VARCHAR(40) NOT NULL UNIQUE,
        project_id INT NOT NULL,
        company_id INT NOT NULL,
        client_user_id INT NOT NULL,
        amount BIGINT NOT NULL,
        bank_name VARCHAR(80) NOT NULL,
        account_number VARCHAR(60) NOT NULL,
        account_name VARCHAR(150) NOT NULL,
        notes TEXT NULL,
        status ENUM('requested','disbursed','rejected') NOT NULL DEFAULT 'requested',
        proof_url VARCHAR(500) NULL DEFAULT NULL,
        paid_date DATE NULL DEFAULT NULL,
        reviewed_by INT NULL DEFAULT NULL,
        reviewed_at TIMESTAMP NULL DEFAULT NULL,
        review_notes TEXT NULL,
        transaction_id INT NULL DEFAULT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_cb_project_status (project_id, status),
        INDEX idx_cb_client_status (client_user_id, status)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    cashbackTableEnsured = true;
  } catch (err) {
    console.warn('[Cashback] ensureCashbackTable note:', err.message);
  }
}

async function safeQueryDisbursements(sql, params = []) {
  await ensureCashbackTable();
  try {
    const rows = await db.query(sql, params);
    return rows || [];
  } catch (err) {
    console.warn('[Cashback] query fallback:', err.message);
    return [];
  }
}

function toYmd(val, fallback = '') {
  if (!val) return fallback;
  if (val instanceof Date) {
    if (Number.isNaN(val.getTime())) return fallback;
    return val.toISOString().split('T')[0];
  }
  const str = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) return str.slice(0, 10);
  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) return parsed.toISOString().split('T')[0];
  return fallback;
}

function calculateProjectFinancials(data = {}) {
  const hasJobValue = data.job_value !== undefined && data.job_value !== null && Number(data.job_value) > 0;
  if (hasJobValue) {
    const jobValue = Math.max(0, Number(data.job_value) || 0);
    const feeManagement = Math.max(0, Number(data.fee_management) || 0);
    const subtotalAmount = jobValue + feeManagement;
    const dppAmount = Math.round((11 / 12) * subtotalAmount);
    const ppnPercent = 12;
    const ppnAmount = Math.round(0.12 * dppAmount);
    const grandTotal = subtotalAmount + ppnAmount;
    const pphPercent = 1.5;
    const pphAmount = Math.round(0.015 * subtotalAmount);
    const nettoAmount = Math.max(0, grandTotal - ppnAmount - pphAmount);
    const clientCashbackPercent = Math.max(0, Math.min(100, Number(data.client_cashback_percent) || 0));
    const clientCashbackAmount = Math.round((feeManagement * clientCashbackPercent) / 100);

    return {
      job_value: jobValue,
      billing_amount: grandTotal,
      fee_management_percent: 0,
      fee_management: feeManagement,
      client_cashback_percent: clientCashbackPercent,
      client_cashback_amount: clientCashbackAmount,
      subtotal_amount: subtotalAmount,
      dpp_amount: dppAmount,
      ppn_percent: ppnPercent,
      ppn_amount: ppnAmount,
      grand_total: grandTotal,
      pph_percent: pphPercent,
      pph_amount: pphAmount,
      netto_amount: nettoAmount
    };
  }

  const billingAmount = Math.max(0, Number(data.billing_amount) || 0);
  const feePercent = Math.max(0, Number(data.fee_management_percent) || 0);
  const feeManagement = feePercent > 0
    ? Math.round((billingAmount * feePercent) / 100)
    : Math.max(0, Number(data.fee_management) || 0);

  const ppnPercent = Math.max(0, Number(data.ppn_percent) || 0);
  const ppnAmount = ppnPercent > 0
    ? Math.round((billingAmount * ppnPercent) / 100)
    : Math.max(0, Number(data.ppn_amount) || 0);

  const pphPercent = Math.max(0, Number(data.pph_percent) || 0);
  const pphAmount = pphPercent > 0
    ? Math.round((billingAmount * pphPercent) / 100)
    : Math.max(0, Number(data.pph_amount) || 0);

  const nettoAmount = Math.max(0, billingAmount - feeManagement - ppnAmount - pphAmount);
  const clientCashbackPercent = Math.max(0, Math.min(100, Number(data.client_cashback_percent) || 0));
  const clientCashbackAmount = Math.round((feeManagement * clientCashbackPercent) / 100);

  return {
    job_value: 0,
    billing_amount: billingAmount,
    fee_management_percent: feePercent,
    fee_management: feeManagement,
    client_cashback_percent: clientCashbackPercent,
    client_cashback_amount: clientCashbackAmount,
    subtotal_amount: billingAmount,
    dpp_amount: 0,
    ppn_percent: ppnPercent,
    ppn_amount: ppnAmount,
    grand_total: billingAmount + ppnAmount,
    pph_percent: pphPercent,
    pph_amount: pphAmount,
    netto_amount: nettoAmount
  };
}

function normalizeProjectRow(p) {
  const budget = Number(p.target_budget) || 0;
  const income = Number(p.current_income) || 0;
  const expense = Number(p.current_expense) || 0;
  const netProfit = income - expense;
  const budgetProgress = budget > 0 ? Math.min(100, Math.round((expense / budget) * 100)) : 0;

  const jobValue = Number(p.job_value) || 0;
  const billingAmount = Number(p.billing_amount) || 0;
  const feePercent = Number(p.fee_management_percent) || 0;
  const feeManagement = Number(p.fee_management) || 0;
  const subtotalAmount = p.subtotal_amount !== undefined && p.subtotal_amount !== null && Number(p.subtotal_amount) > 0
    ? Number(p.subtotal_amount)
    : (jobValue > 0 ? jobValue + feeManagement : billingAmount);
  const dppAmount = Number(p.dpp_amount) || 0;
  const ppnPercent = Number(p.ppn_percent) || 0;
  const ppnAmount = Number(p.ppn_amount) || 0;
  const grandTotal = p.grand_total !== undefined && p.grand_total !== null && Number(p.grand_total) > 0
    ? Number(p.grand_total)
    : (subtotalAmount + ppnAmount);
  const pphPercent = Number(p.pph_percent) || 0;
  const pphAmount = Number(p.pph_amount) || 0;
  const nettoAmount = p.netto_amount !== undefined && p.netto_amount !== null
    ? Number(p.netto_amount)
    : Math.max(0, billingAmount - feeManagement - ppnAmount - pphAmount);

  const clientCashbackPercent = Number(p.client_cashback_percent) || 0;
  const clientCashbackAmount = p.client_cashback_amount !== undefined && p.client_cashback_amount !== null
    ? Number(p.client_cashback_amount)
    : Math.round((feeManagement * clientCashbackPercent) / 100);

  return {
    ...p,
    client_user_id: p.client_user_id ? Number(p.client_user_id) : null,
    client_name: p.client_name || null,
    client_email: p.client_email || null,
    invoice_number: p.invoice_number || null,
    invoice_pdf_url: p.invoice_pdf_url || null,
    target_budget: budget,
    job_value: jobValue,
    billing_amount: billingAmount,
    fee_management_percent: feePercent,
    fee_management: feeManagement,
    client_cashback_percent: clientCashbackPercent,
    client_cashback_amount: clientCashbackAmount,
    subtotal_amount: subtotalAmount,
    dpp_amount: dppAmount,
    ppn_percent: ppnPercent,
    ppn_amount: ppnAmount,
    grand_total: grandTotal,
    pph_percent: pphPercent,
    pph_amount: pphAmount,
    netto_amount: nettoAmount,
    payment_status: p.payment_status === 'paid' ? 'paid' : 'unpaid',
    current_income: income,
    current_expense: expense,
    net_profit: netProfit,
    budget_progress: budgetProgress,
    documents_count: Number(p.documents_count) || 0
  };
}

export const ProjectService = {
  async createProject(companyId, userId, {
    name,
    description = null,
    target_budget = 0,
    start_date = null,
    end_date = null,
    invoice_number = null,
    invoice_pdf_url = null,
    client_user_id = null,
    client_cashback_percent = 0,
    job_value = 0,
    billing_amount = 0,
    fee_management_percent = 0,
    fee_management = 0,
    ppn_percent = 0,
    ppn_amount = 0,
    pph_percent = 0,
    pph_amount = 0,
    payment_status = 'unpaid'
  }) {
    if (!name || !name.trim()) {
      throw new Error('Nama proyek wajib diisi');
    }

    const budget = Math.max(0, Number(target_budget) || 0);
    const fin = calculateProjectFinancials({
      job_value,
      billing_amount,
      fee_management_percent,
      fee_management,
      client_cashback_percent,
      ppn_percent,
      ppn_amount,
      pph_percent,
      pph_amount
    });
    const payStatus = payment_status === 'paid' ? 'paid' : 'unpaid';
    const invNumber = invoice_number ? String(invoice_number).trim() : null;
    const invPdfUrl = invoice_pdf_url ? String(invoice_pdf_url).trim() : null;
    const clientUid = client_user_id ? Number(client_user_id) : null;

    const insertRes = await db.query(
      `INSERT INTO projects (company_id, created_by, client_user_id, invoice_number, invoice_pdf_url, name, description, target_budget, job_value, billing_amount, fee_management_percent, fee_management, client_cashback_percent, client_cashback_amount, subtotal_amount, dpp_amount, ppn_percent, ppn_amount, grand_total, pph_percent, pph_amount, netto_amount, payment_status, current_income, current_expense, status, start_date, end_date)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 'active', ?, ?)`,
      [
        companyId,
        userId,
        clientUid,
        invNumber,
        invPdfUrl,
        name.trim(),
        description,
        budget,
        fin.job_value,
        fin.billing_amount,
        fin.fee_management_percent,
        fin.fee_management,
        fin.client_cashback_percent,
        fin.client_cashback_amount,
        fin.subtotal_amount,
        fin.dpp_amount,
        fin.ppn_percent,
        fin.ppn_amount,
        fin.grand_total,
        fin.pph_percent,
        fin.pph_amount,
        fin.netto_amount,
        payStatus,
        start_date,
        end_date
      ]
    );

    return normalizeProjectRow({
      id: insertRes.insertId,
      company_id: companyId,
      created_by: userId,
      client_user_id: clientUid,
      invoice_number: invNumber,
      invoice_pdf_url: invPdfUrl,
      name: name.trim(),
      description,
      target_budget: budget,
      ...fin,
      payment_status: payStatus,
      current_income: 0,
      current_expense: 0,
      status: 'active',
      start_date,
      end_date
    });
  },

  async getProjects(companyId, status = null) {
    let sql = 'SELECT * FROM projects WHERE company_id = ?';
    const params = [companyId];

    if (status) {
      sql += ' AND status = ?';
      params.push(status);
    }
    sql += ' ORDER BY id DESC';

    const projects = await db.query(sql, params);
    if (!projects || projects.length === 0) return [];

    const clientUsers = await db.query('SELECT id, name, email FROM users WHERE role = ?', ['client']);
    const clientMap = new Map((clientUsers || []).map(u => [Number(u.id), u]));

    return projects.map(p => {
      const cu = p.client_user_id ? clientMap.get(Number(p.client_user_id)) : null;
      return normalizeProjectRow({
        ...p,
        client_name: cu?.name || null,
        client_email: cu?.email || null
      });
    });
  },

  async getProjectById(companyId, projectId) {
    const projects = await db.query(
      'SELECT * FROM projects WHERE id = ? AND company_id = ?',
      [projectId, companyId]
    );
    if (!projects || projects.length === 0) {
      throw new Error('Proyek tidak ditemukan');
    }

    const raw = projects[0];
    let clientName = null;
    let clientEmail = null;
    if (raw.client_user_id) {
      const cu = await db.query('SELECT id, name, email FROM users WHERE id = ?', [raw.client_user_id]);
      if (cu && cu.length > 0) {
        clientName = cu[0].name;
        clientEmail = cu[0].email;
      }
    }

    const normalized = normalizeProjectRow({
      ...raw,
      client_name: clientName,
      client_email: clientEmail
    });

    // Fetch related transactions, documents, client payment claims, and cashback disbursements
    const [transactions, documents, paymentClaims, cashbackDisbursements] = await Promise.all([
      db.query(
        `SELECT t.*, u.name as user_name, w.name as wallet_name 
         FROM transactions t 
         LEFT JOIN users u ON t.user_id = u.id 
         LEFT JOIN wallets w ON t.wallet_id = w.id 
         WHERE t.project_id = ? 
         ORDER BY t.id DESC`,
        [projectId]
      ),
      db.query('SELECT * FROM project_documents WHERE project_id = ? ORDER BY id DESC', [projectId]),
      db.query('SELECT * FROM project_payment_claims WHERE project_id = ? ORDER BY id DESC', [projectId]),
      safeQueryDisbursements('SELECT * FROM project_cashback_disbursements WHERE project_id = ? ORDER BY id DESC', [projectId])
    ]);

    return {
      ...normalized,
      project: normalized,
      transactions: transactions || [],
      documents: documents || [],
      payment_claims: paymentClaims || [],
      cashback_disbursements: cashbackDisbursements || []
    };
  },

  async updateProject(companyId, projectId, data = {}) {
    const existing = await db.query(
      'SELECT * FROM projects WHERE id = ? AND company_id = ?',
      [projectId, companyId]
    );
    if (!existing || existing.length === 0) {
      throw new Error('Proyek tidak ditemukan');
    }
    const p = existing[0];

    const name = data.name !== undefined ? String(data.name).trim() : p.name;
    if (!name) throw new Error('Nama proyek wajib diisi');
    const description = data.description !== undefined ? data.description : p.description;
    const invNumber = data.invoice_number !== undefined
      ? (data.invoice_number ? String(data.invoice_number).trim() : null)
      : p.invoice_number;
    const invPdfUrl = data.invoice_pdf_url !== undefined
      ? (data.invoice_pdf_url ? String(data.invoice_pdf_url).trim() : null)
      : p.invoice_pdf_url;
    const clientUid = data.client_user_id !== undefined
      ? (data.client_user_id ? Number(data.client_user_id) : null)
      : (p.client_user_id ? Number(p.client_user_id) : null);
    const budget = data.target_budget !== undefined
      ? Math.max(0, Number(data.target_budget) || 0)
      : Number(p.target_budget || 0);

    const fin = calculateProjectFinancials({
      job_value: data.job_value !== undefined ? data.job_value : p.job_value,
      billing_amount: data.billing_amount !== undefined ? data.billing_amount : p.billing_amount,
      fee_management_percent: data.fee_management_percent !== undefined ? data.fee_management_percent : p.fee_management_percent,
      fee_management: data.fee_management !== undefined ? data.fee_management : p.fee_management,
      client_cashback_percent: data.client_cashback_percent !== undefined ? data.client_cashback_percent : p.client_cashback_percent,
      ppn_percent: data.ppn_percent !== undefined ? data.ppn_percent : p.ppn_percent,
      ppn_amount: data.ppn_amount !== undefined ? data.ppn_amount : p.ppn_amount,
      pph_percent: data.pph_percent !== undefined ? data.pph_percent : p.pph_percent,
      pph_amount: data.pph_amount !== undefined ? data.pph_amount : p.pph_amount
    });
    const payStatus = data.payment_status !== undefined
      ? (data.payment_status === 'paid' ? 'paid' : 'unpaid')
      : (p.payment_status === 'paid' ? 'paid' : 'unpaid');

    await db.query(
      `UPDATE projects SET client_user_id = ?, invoice_number = ?, invoice_pdf_url = ?, name = ?, description = ?, target_budget = ?, job_value = ?, billing_amount = ?, fee_management_percent = ?, fee_management = ?, client_cashback_percent = ?, client_cashback_amount = ?, subtotal_amount = ?, dpp_amount = ?, ppn_percent = ?, ppn_amount = ?, grand_total = ?, pph_percent = ?, pph_amount = ?, netto_amount = ?, payment_status = ?
       WHERE id = ? AND company_id = ?`,
      [
        clientUid,
        invNumber,
        invPdfUrl,
        name,
        description,
        budget,
        fin.job_value,
        fin.billing_amount,
        fin.fee_management_percent,
        fin.fee_management,
        fin.client_cashback_percent,
        fin.client_cashback_amount,
        fin.subtotal_amount,
        fin.dpp_amount,
        fin.ppn_percent,
        fin.ppn_amount,
        fin.grand_total,
        fin.pph_percent,
        fin.pph_amount,
        fin.netto_amount,
        payStatus,
        projectId,
        companyId
      ]
    );

    return normalizeProjectRow({
      ...p,
      client_user_id: clientUid,
      invoice_number: invNumber,
      invoice_pdf_url: invPdfUrl,
      name,
      description,
      target_budget: budget,
      ...fin,
      payment_status: payStatus
    });
  },

  async updatePaymentStatus(companyId, projectId, paymentStatus) {
    if (paymentStatus !== 'paid' && paymentStatus !== 'unpaid') {
      throw new Error('Status pembayaran harus "paid" atau "unpaid"');
    }
    const existing = await db.query(
      'SELECT id FROM projects WHERE id = ? AND company_id = ?',
      [projectId, companyId]
    );
    if (!existing || existing.length === 0) {
      throw new Error('Proyek tidak ditemukan');
    }

    await db.query(
      'UPDATE projects SET payment_status = ? WHERE id = ? AND company_id = ?',
      [paymentStatus, projectId, companyId]
    );
    return { id: projectId, payment_status: paymentStatus };
  },

  async getOutstandingProjects(companyId) {
    const projects = await this.getProjects(companyId);
    let totalBilling = 0;
    let totalFee = 0;
    let totalPpn = 0;
    let totalPph = 0;
    let totalNetto = 0;
    let totalPaidNetto = 0;
    let totalUnpaidNetto = 0;
    let paidCount = 0;
    let unpaidCount = 0;

    const items = projects.map((p, idx) => {
      totalBilling += p.billing_amount;
      totalFee += p.fee_management;
      totalPpn += p.ppn_amount;
      totalPph += p.pph_amount;
      totalNetto += p.netto_amount;
      if (p.payment_status === 'paid') {
        totalPaidNetto += p.netto_amount;
        paidCount++;
      } else {
        totalUnpaidNetto += p.netto_amount;
        unpaidCount++;
      }

      const invoiceAndName = p.invoice_number ? `${p.invoice_number} - ${p.name}` : p.name;
      return {
        row_number: idx + 1,
        ...p,
        invoice_and_name: invoiceAndName,
        payment_label: p.payment_status === 'paid' ? 'Lunas' : 'Belum Lunas'
      };
    });

    return {
      summary: {
        total_billing: totalBilling,
        total_fee_management: totalFee,
        total_ppn: totalPpn,
        total_pph: totalPph,
        total_netto: totalNetto,
        total_paid_netto: totalPaidNetto,
        total_unpaid_netto: totalUnpaidNetto,
        paid_count: paidCount,
        unpaid_count: unpaidCount
      },
      items
    };
  },

  async recordTransaction(userId, companyId, projectId, { wallet_id, category_id = null, type, amount, date = null, notes = null, receipt_url = null, is_client_visible = null }) {
    const parsedAmount = Number(amount);
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      throw new Error('Nominal transaksi harus lebih besar dari 0');
    }

    if (type !== 'income' && type !== 'expense') {
      throw new Error('Jenis transaksi proyek harus "income" atau "expense"');
    }

    const txDate = date || getWibDateString();

    return await db.transaction(async (trx) => {
      // 1. Verify project exists in company
      const projects = await trx.query(
        'SELECT * FROM projects WHERE id = ? AND company_id = ?',
        [projectId, companyId]
      );
      if (!projects || projects.length === 0) {
        throw new Error('Proyek tidak ditemukan di perusahaan ini');
      }
      const project = projects[0];

      // 2. Verify wallet strictly belongs to this company
      const wallets = await trx.query('SELECT * FROM wallets WHERE id = ?', [wallet_id]);
      if (!wallets || wallets.length === 0) {
        throw new Error('Dompet / Rekening tidak ditemukan');
      }
      const wallet = wallets[0];
      const isCompanyWallet = String(wallet.company_id) === String(companyId) && wallet.scope === 'company';

      if (!isCompanyWallet) {
        throw new Error('Akses ditolak: Transaksi proyek wajib menggunakan kas/dompet perusahaan');
      }

      const finalNotes = notes ? notes.trim() : '';

      const walletBalance = Number(wallet.balance) || 0;
      let newWalletBalance = walletBalance;
      let newProjectIncome = Number(project.current_income) || 0;
      let newProjectExpense = Number(project.current_expense) || 0;

      if (type === 'income') {
        newWalletBalance += parsedAmount;
        newProjectIncome += parsedAmount;
      } else {
        // Allow negative balance for company & project expenses
        newWalletBalance -= parsedAmount;
        newProjectExpense += parsedAmount;
      }

      // Update wallet balance
      await trx.query('UPDATE wallets SET balance = ? WHERE id = ?', [newWalletBalance, wallet_id]);

      // Update project income/expense
      await trx.query(
        'UPDATE projects SET current_income = ?, current_expense = ? WHERE id = ?',
        [newProjectIncome, newProjectExpense, projectId]
      );

      // 3. Verify category exists if provided (prevent foreign key constraint failure)
      let validCategoryId = null;
      if (category_id) {
        const catRows = await trx.query('SELECT id FROM categories WHERE id = ?', [Number(category_id)]);
        if (catRows && catRows.length > 0) {
          validCategoryId = Number(category_id);
        }
      }

      // Record transaction
      const txInvoice = project.invoice_number || null;
      const clientVisible = is_client_visible !== null && is_client_visible !== undefined
        ? (is_client_visible ? 1 : 0)
        : (type === 'income' ? 1 : 0);
      const insertRes = await trx.query(
        `INSERT INTO transactions (user_id, company_id, project_id, invoice_number, wallet_id, category_id, type, amount, transaction_date, notes, receipt_url, is_client_visible, scope)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [userId, companyId, projectId, txInvoice, wallet_id, validCategoryId, type, parsedAmount, txDate, finalNotes, receipt_url || null, clientVisible, 'company']
      );

      return {
        id: insertRes.insertId,
        project_id: projectId,
        company_id: companyId,
        wallet_id: wallet_id,
        funding_source: 'company',
        type,
        amount: parsedAmount,
        notes: finalNotes,
        receipt_url: receipt_url || null,
        is_client_visible: clientVisible,
        wallet_balance: newWalletBalance,
        project_income: newProjectIncome,
        project_expense: newProjectExpense
      };
    });
  },

  async updateProjectStatus(companyId, projectId, status) {
    const validStatuses = ['active', 'completed', 'on_hold'];
    if (!validStatuses.includes(status)) {
      throw new Error(`Status tidak valid: ${status}`);
    }

    await db.query(
      'UPDATE projects SET status = ? WHERE id = ? AND company_id = ?',
      [status, projectId, companyId]
    );

    return { id: projectId, status };
  },

  // ======================= PROJECT DOCUMENTS =======================
  async getDocuments(projectId) {
    const rows = await db.query(
      'SELECT * FROM project_documents WHERE project_id = ? ORDER BY id DESC',
      [projectId]
    );
    return rows || [];
  },

  async addDocument(companyId, projectId, userId, { title, file_name, file_url, file_type, file_size = 0 }) {
    const projects = await db.query(
      'SELECT id FROM projects WHERE id = ? AND company_id = ?',
      [projectId, companyId]
    );
    if (!projects || projects.length === 0) {
      throw new Error('Proyek tidak ditemukan');
    }
    if (!file_url || !file_name) {
      throw new Error('File dokumen wajib diunggah');
    }
    const cleanTitle = (title && String(title).trim()) || String(file_name);
    const res = await db.query(
      'INSERT INTO project_documents (project_id, uploaded_by, title, file_name, file_url, file_type, file_size) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [projectId, userId, cleanTitle, file_name, file_url, file_type || 'pdf', Number(file_size) || 0]
    );
    return {
      id: res.insertId,
      project_id: Number(projectId),
      uploaded_by: userId,
      title: cleanTitle,
      file_name,
      file_url,
      file_type: file_type || 'pdf',
      file_size: Number(file_size) || 0
    };
  },

  async deleteDocument(companyId, projectId, docId) {
    const projects = await db.query(
      'SELECT id FROM projects WHERE id = ? AND company_id = ?',
      [projectId, companyId]
    );
    if (!projects || projects.length === 0) {
      throw new Error('Proyek tidak ditemukan');
    }
    const docs = await db.query('SELECT * FROM project_documents WHERE id = ? AND project_id = ?', [docId, projectId]);
    if (!docs || docs.length === 0) {
      throw new Error('Dokumen tidak ditemukan');
    }
    const doc = docs[0];
    await db.query('DELETE FROM project_documents WHERE id = ?', [docId]);
    return { success: true, id: Number(docId), file_url: doc.file_url };
  },

  // ======================= CLIENT PORTAL & PAYMENT CLAIMS =======================
  async getClientProjects(clientUserId) {
    const rows = await db.query(
      'SELECT * FROM projects WHERE client_user_id = ? ORDER BY id DESC',
      [clientUserId]
    );
    const docCounts = await Promise.all(
      (rows || []).map(async (r) => {
        const docs = await db.query('SELECT id FROM project_documents WHERE project_id = ?', [r.id]);
        return (docs || []).length;
      })
    );
    const projects = (rows || []).map((r, idx) =>
      normalizeProjectRow({ ...r, documents_count: docCounts[idx] })
    );
    let paidCount = 0;
    let unpaidCount = 0;
    let totalGrandTotal = 0;
    let totalCashback = 0;

    for (const p of projects) {
      if (p.payment_status === 'paid') paidCount++;
      else unpaidCount++;
      totalGrandTotal += p.grand_total;
      totalCashback += p.client_cashback_amount;
    }

    return {
      summary: {
        total_projects: projects.length,
        paid_count: paidCount,
        unpaid_count: unpaidCount,
        total_grand_total: totalGrandTotal,
        total_cashback: totalCashback
      },
      projects
    };
  },

  async getClientProjectById(clientUserId, projectId) {
    const rows = await db.query(
      'SELECT * FROM projects WHERE id = ? AND client_user_id = ?',
      [projectId, clientUserId]
    );
    if (!rows || rows.length === 0) {
      throw new Error('Akses ditolak: Proyek tidak ditemukan untuk akun client ini');
    }
    const project = normalizeProjectRow(rows[0]);
    const [rawTransactions, documents, paymentClaims, cashbackDisbursements] = await Promise.all([
      db.query(
        'SELECT id, type, amount, transaction_date, notes, receipt_url, is_client_visible, created_at FROM transactions WHERE project_id = ? ORDER BY id DESC',
        [projectId]
      ),
      db.query('SELECT * FROM project_documents WHERE project_id = ? ORDER BY id DESC', [projectId]),
      db.query('SELECT * FROM project_payment_claims WHERE project_id = ? ORDER BY id DESC', [projectId]),
      safeQueryDisbursements('SELECT * FROM project_cashback_disbursements WHERE project_id = ? ORDER BY id DESC', [projectId])
    ]);

    // Client only sees payment inflows (income) and explicit client-facing outflows (e.g. cashback)
    const visibleTransactions = (rawTransactions || []).filter(
      t => t.type === 'income' || Number(t.is_client_visible) === 1
    );

    return {
      project,
      transactions: visibleTransactions,
      documents: documents || [],
      payment_claims: paymentClaims || [],
      cashback_disbursements: cashbackDisbursements || []
    };
  },

  async submitPaymentClaim(clientUserId, projectId, { amount, transfer_date = null, proof_url, notes = '' }) {
    const parsedAmount = Number(amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      throw new Error('Nominal transfer harus lebih besar dari 0');
    }
    if (!proof_url) {
      throw new Error('Bukti transfer wajib diunggah');
    }

    const rows = await db.query(
      'SELECT * FROM projects WHERE id = ? AND client_user_id = ?',
      [projectId, clientUserId]
    );
    if (!rows || rows.length === 0) {
      throw new Error('Akses ditolak: Proyek tidak ditemukan untuk akun client ini');
    }
    const project = rows[0];
    if (project.payment_status === 'paid' || Number(project.current_income) > 0) {
      throw new Error('Pembayaran untuk proyek ini sudah tercatat oleh tim perusahaan');
    }
    const txDate = transfer_date || getWibDateString();

    const res = await db.query(
      'INSERT INTO project_payment_claims (project_id, company_id, client_user_id, amount, transfer_date, proof_url, notes, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [projectId, project.company_id, clientUserId, parsedAmount, txDate, proof_url, notes ? String(notes).trim() : '', 'pending']
    );

    return {
      id: res.insertId,
      project_id: Number(projectId),
      company_id: project.company_id,
      client_user_id: clientUserId,
      amount: parsedAmount,
      transfer_date: txDate,
      proof_url,
      notes: notes ? String(notes).trim() : '',
      status: 'pending'
    };
  },

  async approvePaymentClaim(companyId, reviewerUserId, projectId, claimId, { wallet_id = null, mark_paid = false } = {}) {
    return await db.transaction(async (trx) => {
      const claimRows = await trx.query(
        'SELECT * FROM project_payment_claims WHERE id = ? AND project_id = ? AND company_id = ?',
        [claimId, projectId, companyId]
      );
      if (!claimRows || claimRows.length === 0) {
        throw new Error('Data konfirmasi pembayaran tidak ditemukan');
      }
      const claim = claimRows[0];
      if (claim.status !== 'pending') {
        throw new Error('Konfirmasi pembayaran ini sudah diproses sebelumnya');
      }

      const projRows = await trx.query('SELECT * FROM projects WHERE id = ? AND company_id = ?', [projectId, companyId]);
      if (!projRows || projRows.length === 0) {
        throw new Error('Proyek tidak ditemukan');
      }
      const project = projRows[0];

      // Pick company wallet
      let targetWallet = null;
      if (wallet_id) {
        const wRows = await trx.query('SELECT * FROM wallets WHERE id = ? AND company_id = ? AND scope = "company"', [wallet_id, companyId]);
        if (wRows && wRows.length > 0) targetWallet = wRows[0];
      }
      if (!targetWallet) {
        const wRows = await trx.query('SELECT * FROM wallets WHERE company_id = ? AND scope = "company" ORDER BY id ASC LIMIT 1', [companyId]);
        if (wRows && wRows.length > 0) targetWallet = wRows[0];
      }
      if (!targetWallet) {
        throw new Error('Dompet kas perusahaan belum tersedia');
      }

      const amount = Number(claim.amount);
      const newWalletBal = Number(targetWallet.balance) + amount;
      const newProjectIncome = Number(project.current_income) + amount;

      await trx.query('UPDATE wallets SET balance = ? WHERE id = ?', [newWalletBal, targetWallet.id]);

      const nextPayStatus = mark_paid ? 'paid' : project.payment_status;
      await trx.query(
        'UPDATE projects SET current_income = ?, payment_status = ? WHERE id = ?',
        [newProjectIncome, nextPayStatus, projectId]
      );

      const txNotes = claim.notes
        ? `Pembayaran Client (ACC): ${claim.notes}`
        : `Pembayaran Client (ACC): ${project.name}`;

      const txRes = await trx.query(
        `INSERT INTO transactions (user_id, company_id, project_id, invoice_number, wallet_id, category_id, type, amount, transaction_date, notes, receipt_url, is_client_visible, scope)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [reviewerUserId, companyId, projectId, project.invoice_number || null, targetWallet.id, null, 'income', amount, claim.transfer_date, txNotes, claim.proof_url, 1, 'company']
      );

      await trx.query(
        'UPDATE project_payment_claims SET status = ?, reviewed_by = ?, reviewed_at = CURRENT_TIMESTAMP, transaction_id = ? WHERE id = ?',
        ['approved', reviewerUserId, txRes.insertId, claimId]
      );

      return {
        success: true,
        claim_id: Number(claimId),
        status: 'approved',
        transaction_id: txRes.insertId,
        wallet_balance: newWalletBal,
        project_income: newProjectIncome,
        payment_status: nextPayStatus
      };
    });
  },

  async rejectPaymentClaim(companyId, reviewerUserId, projectId, claimId, { review_notes = '' } = {}) {
    const claimRows = await db.query(
      'SELECT * FROM project_payment_claims WHERE id = ? AND project_id = ? AND company_id = ?',
      [claimId, projectId, companyId]
    );
    if (!claimRows || claimRows.length === 0) {
      throw new Error('Data konfirmasi pembayaran tidak ditemukan');
    }
    if (claimRows[0].status !== 'pending') {
      throw new Error('Konfirmasi pembayaran ini sudah diproses sebelumnya');
    }
    await db.query(
      'UPDATE project_payment_claims SET status = ?, reviewed_by = ?, reviewed_at = CURRENT_TIMESTAMP, review_notes = ? WHERE id = ?',
      ['rejected', reviewerUserId, review_notes ? String(review_notes).trim() : 'Ditolak oleh tim perusahaan', claimId]
    );
    return { success: true, claim_id: Number(claimId), status: 'rejected' };
  },

  // ======================= CLIENT CASHBACK DISBURSEMENT HISTORY =======================
  async getClientCashbackHistory(clientUserId) {
    const [rawProjects, disbursements, userRows] = await Promise.all([
      db.query('SELECT * FROM projects WHERE client_user_id = ? ORDER BY id DESC', [clientUserId]),
      safeQueryDisbursements('SELECT * FROM project_cashback_disbursements WHERE client_user_id = ? ORDER BY id DESC', [clientUserId]),
      db.query('SELECT id, name, email FROM users WHERE id = ?', [clientUserId])
    ]);

    const clientUser = (userRows && userRows[0]) || null;
    const disbList = disbursements || [];

    const maskBank = (bankName, accountNumber) => {
      if (!bankName && !accountNumber) return '-';
      const num = String(accountNumber || '').trim();
      const tail = num.length >= 4 ? `•••• ${num.slice(-4)}` : num;
      return `${bankName || 'Rekening'} ${tail}`.trim();
    };

    // Group disbursements per project, prioritizing disbursed -> requested -> latest rejected
    const disbByProject = new Map();
    for (const d of disbList) {
      const pid = Number(d.project_id);
      const existing = disbByProject.get(pid);
      if (!existing) {
        disbByProject.set(pid, d);
      } else if (existing.status === 'rejected' && d.status !== 'rejected') {
        disbByProject.set(pid, d);
      } else if (existing.status === 'requested' && d.status === 'disbursed') {
        disbByProject.set(pid, d);
      }
    }

    const latestBankDisb = disbList.find(d => d.bank_name && d.account_number) || null;
    const defaultBank = {
      bank_name: latestBankDisb ? latestBankDisb.bank_name : '',
      account_number: latestBankDisb ? latestBankDisb.account_number : '',
      account_name: latestBankDisb ? latestBankDisb.account_name : (clientUser?.name || '')
    };

    const records = [];
    let readyAmount = 0;
    let readyCount = 0;
    let pendingAmount = 0;
    let pendingCount = 0;
    let processingAmount = 0;
    let processingCount = 0;
    let disbursedAmount = 0;
    let disbursedCount = 0;

    for (const raw of rawProjects || []) {
      const p = normalizeProjectRow(raw);
      const d = disbByProject.get(p.id) || null;
      const cashbackAmt = d ? Number(d.amount) || 0 : p.client_cashback_amount;
      if (cashbackAmt <= 0 && !d) continue;

      let statusLabel;
      if (d && d.status === 'disbursed') {
        statusLabel = 'Sudah Dicairkan';
        disbursedAmount += cashbackAmt;
        disbursedCount++;
      } else if (d && d.status === 'requested') {
        statusLabel = 'Sedang Diproses';
        processingAmount += cashbackAmt;
        processingCount++;
      } else if (p.payment_status === 'paid') {
        statusLabel = 'Siap Dicairkan';
        readyAmount += cashbackAmt;
        readyCount++;
      } else {
        statusLabel = 'Menunggu Pelunasan';
        pendingAmount += cashbackAmt;
        pendingCount++;
      }

      const rawDate = (d && d.created_at) || p.start_date || p.created_at || getWibDateString();
      const dateStr = toYmd(rawDate, getWibDateString());
      const yearStr = dateStr.slice(0, 4) || getWibDateString().slice(0, 4);
      const refCode = d && d.ref_code
        ? d.ref_code
        : `CB-${yearStr}-${String(p.id).padStart(3, '0')}`;

      const bankName = d ? d.bank_name : defaultBank.bank_name;
      const accountNumber = d ? d.account_number : defaultBank.account_number;
      const accountName = d ? d.account_name : (defaultBank.account_name || clientUser?.name || 'Client');

      records.push({
        id: d ? Number(d.id) : null,
        project_id: p.id,
        ref_code: refCode,
        date: dateStr,
        project_name: p.name,
        invoice_number: p.invoice_number || 'Tanpa No. Invoice',
        bank_name: bankName || '',
        account_number: accountNumber || '',
        account_name: accountName,
        bank_display: bankName && accountNumber ? maskBank(bankName, accountNumber) : 'Belum diatur',
        amount: cashbackAmt,
        cashback_percent: p.client_cashback_percent,
        status: statusLabel,
        disbursement_status: d ? d.status : null,
        paid_date: d && d.paid_date ? toYmd(d.paid_date, null) : null,
        proof_url: d && d.proof_url ? d.proof_url : null,
        notes: d && d.notes ? d.notes : '',
        review_notes: d && d.review_notes ? d.review_notes : '',
        can_disburse: statusLabel === 'Siap Dicairkan'
      });
    }

    return {
      summary: {
        ready_amount: readyAmount,
        ready_count: readyCount,
        pending_amount: pendingAmount,
        pending_count: pendingCount,
        processing_amount: processingAmount,
        processing_count: processingCount,
        disbursed_amount: disbursedAmount,
        disbursed_count: disbursedCount,
        last_bank_label: latestBankDisb ? maskBank(latestBankDisb.bank_name, latestBankDisb.account_number) : 'Rekening tujuan client',
        default_bank: defaultBank
      },
      records
    };
  },

  async requestCashbackDisbursement(clientUserId, { project_ids, project_id, bank_name, account_number, account_name, notes = '' } = {}) {
    const rawIds = Array.isArray(project_ids)
      ? project_ids
      : (project_id !== undefined && project_id !== null ? [project_id] : []);
    const targetIds = [...new Set(rawIds.map(Number).filter(n => Number.isInteger(n) && n > 0))];
    if (targetIds.length === 0) {
      throw new Error('Pilih minimal satu proyek untuk pencairan cashback');
    }

    const cleanBank = String(bank_name || '').trim();
    const cleanAccNum = String(account_number || '').trim();
    const cleanAccName = String(account_name || '').trim();
    if (!cleanBank || !cleanAccNum || !cleanAccName) {
      throw new Error('Nama bank, nomor rekening, dan nama pemilik rekening wajib diisi');
    }

    await ensureCashbackTable();
    return await db.transaction(async (trx) => {
      const [projRows, existingDisbs] = await Promise.all([
        trx.query('SELECT * FROM projects WHERE client_user_id = ?', [clientUserId]),
        trx.query('SELECT * FROM project_cashback_disbursements WHERE client_user_id = ?', [clientUserId])
      ]);

      const projMap = new Map((projRows || []).map(p => [Number(p.id), normalizeProjectRow(p)]));
      const usedRefs = new Set((existingDisbs || []).map(d => String(d.ref_code)));
      const yearStr = getWibDateString().slice(0, 4);

      const created = [];
      let totalAmount = 0;

      for (const pid of targetIds) {
        const p = projMap.get(pid);
        if (!p) {
          throw new Error(`Proyek #${pid} tidak ditemukan untuk akun client ini`);
        }
        if (p.payment_status !== 'paid') {
          throw new Error(`Proyek "${p.name}" belum berstatus Lunas`);
        }
        if (p.client_cashback_amount <= 0) {
          throw new Error(`Proyek "${p.name}" tidak memiliki nominal cashback`);
        }
        const active = (existingDisbs || []).find(
          d => Number(d.project_id) === pid && (d.status === 'requested' || d.status === 'disbursed')
        );
        if (active) {
          throw new Error(`Cashback untuk proyek "${p.name}" sudah diajukan atau dicairkan`);
        }

        let refCode = `CB-${yearStr}-${String(pid).padStart(3, '0')}`;
        if (usedRefs.has(refCode)) {
          refCode = `CB-${yearStr}-${String(pid).padStart(3, '0')}-${Math.floor(100 + Math.random() * 900)}`;
        }
        usedRefs.add(refCode);

        const ins = await trx.query(
          `INSERT INTO project_cashback_disbursements
            (ref_code, project_id, company_id, client_user_id, amount, bank_name, account_number, account_name, notes, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [refCode, pid, p.company_id, clientUserId, p.client_cashback_amount, cleanBank, cleanAccNum, cleanAccName, String(notes || '').trim(), 'requested']
        );

        totalAmount += p.client_cashback_amount;
        created.push({
          id: ins.insertId,
          ref_code: refCode,
          project_id: pid,
          amount: p.client_cashback_amount,
          bank_name: cleanBank,
          account_number: cleanAccNum,
          account_name: cleanAccName,
          status: 'requested'
        });
      }

      return {
        success: true,
        requested_count: created.length,
        total_amount: totalAmount,
        records: created
      };
    });
  },

  async approveCashbackDisbursement(companyId, reviewerUserId, projectId, disbId, { wallet_id = null, transfer_date = null, proof_url = null, review_notes = '' } = {}) {
    await ensureCashbackTable();
    return await db.transaction(async (trx) => {
      const disbRows = await trx.query(
        'SELECT * FROM project_cashback_disbursements WHERE id = ? AND project_id = ? AND company_id = ?',
        [disbId, projectId, companyId]
      );
      if (!disbRows || disbRows.length === 0) {
        throw new Error('Pengajuan pencairan cashback tidak ditemukan');
      }
      const disb = disbRows[0];
      if (disb.status !== 'requested') {
        throw new Error('Pengajuan pencairan cashback ini sudah diproses sebelumnya');
      }

      const projRows = await trx.query('SELECT * FROM projects WHERE id = ? AND company_id = ?', [projectId, companyId]);
      if (!projRows || projRows.length === 0) {
        throw new Error('Proyek tidak ditemukan');
      }
      const project = projRows[0];

      let targetWallet = null;
      if (wallet_id) {
        const wRows = await trx.query('SELECT * FROM wallets WHERE id = ? AND company_id = ? AND scope = "company"', [wallet_id, companyId]);
        if (wRows && wRows.length > 0) targetWallet = wRows[0];
      }
      if (!targetWallet) {
        const wRows = await trx.query('SELECT * FROM wallets WHERE company_id = ? AND scope = "company" ORDER BY id ASC LIMIT 1', [companyId]);
        if (wRows && wRows.length > 0) targetWallet = wRows[0];
      }
      if (!targetWallet) {
        throw new Error('Dompet kas perusahaan belum tersedia');
      }

      const amount = Number(disb.amount);
      const txDate = transfer_date || getWibDateString();
      const newWalletBal = Number(targetWallet.balance) - amount;
      const newProjectExpense = Number(project.current_expense) + amount;

      await trx.query('UPDATE wallets SET balance = ? WHERE id = ?', [newWalletBal, targetWallet.id]);
      await trx.query('UPDATE projects SET current_expense = ? WHERE id = ?', [newProjectExpense, projectId]);

      const txNotes = `Pencairan Cashback Client (${disb.ref_code}): ${disb.bank_name} ${disb.account_number} a.n ${disb.account_name}`;
      const txRes = await trx.query(
        `INSERT INTO transactions (user_id, company_id, project_id, invoice_number, wallet_id, category_id, type, amount, transaction_date, notes, receipt_url, is_client_visible, scope)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [reviewerUserId, companyId, projectId, project.invoice_number || null, targetWallet.id, null, 'expense', amount, txDate, txNotes, proof_url || null, 1, 'company']
      );

      await trx.query(
        'UPDATE project_cashback_disbursements SET status = ?, proof_url = ?, paid_date = ?, reviewed_by = ?, reviewed_at = CURRENT_TIMESTAMP, review_notes = ?, transaction_id = ? WHERE id = ?',
        ['disbursed', proof_url || null, txDate, reviewerUserId, review_notes ? String(review_notes).trim() : '', txRes.insertId, disbId]
      );

      return {
        success: true,
        disbursement_id: Number(disbId),
        status: 'disbursed',
        paid_date: txDate,
        proof_url: proof_url || null,
        transaction_id: txRes.insertId,
        wallet_balance: newWalletBal,
        project_expense: newProjectExpense
      };
    });
  },

  async rejectCashbackDisbursement(companyId, reviewerUserId, projectId, disbId, { review_notes = '' } = {}) {
    await ensureCashbackTable();
    const disbRows = await db.query(
      'SELECT * FROM project_cashback_disbursements WHERE id = ? AND project_id = ? AND company_id = ?',
      [disbId, projectId, companyId]
    );
    if (!disbRows || disbRows.length === 0) {
      throw new Error('Pengajuan pencairan cashback tidak ditemukan');
    }
    if (disbRows[0].status !== 'requested') {
      throw new Error('Pengajuan pencairan cashback ini sudah diproses sebelumnya');
    }
    await db.query(
      'UPDATE project_cashback_disbursements SET status = ?, reviewed_by = ?, reviewed_at = CURRENT_TIMESTAMP, review_notes = ? WHERE id = ?',
      ['rejected', reviewerUserId, review_notes ? String(review_notes).trim() : 'Ditolak oleh tim perusahaan', disbId]
    );
    return { success: true, disbursement_id: Number(disbId), status: 'rejected' };
  }
};
