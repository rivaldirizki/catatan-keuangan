import crypto from 'node:crypto';
import { db } from '../config/database.js';
import { WalletService } from './wallet.service.js';

function generateInviteCode() {
  return crypto.randomBytes(4).toString('hex').toUpperCase(); // 8 characters
}

export const CompanyService = {
  async createCompany(userId, companyName) {
    const inviteCode = generateInviteCode();
    const insertRes = await db.query(
      'INSERT INTO companies (name, invite_code, created_by) VALUES (?, ?, ?)',
      [companyName.trim(), inviteCode, userId]
    );

    const companyId = insertRes.insertId;

    // Link creator to company
    await db.query('UPDATE users SET company_id = ? WHERE id = ?', [companyId, userId]);

    // Create default company wallet
    await WalletService.createWallet(userId, 'Kas Operasional Perusahaan', 0, 'company', null, companyId);

    return {
      id: companyId,
      name: companyName.trim(),
      invite_code: inviteCode,
      created_by: userId
    };
  },

  async joinCompany(userId, inviteCode) {
    const companies = await db.query(
      'SELECT * FROM companies WHERE invite_code = ?',
      [inviteCode.trim().toUpperCase()]
    );
    if (!companies || companies.length === 0) {
      throw new Error('Invalid invite code');
    }

    const company = companies[0];
    await db.query('UPDATE users SET company_id = ? WHERE id = ?', [company.id, userId]);

    return {
      success: true,
      company: {
        id: company.id,
        name: company.name,
        invite_code: company.invite_code
      }
    };
  },

  async getCompanyMembers(companyId) {
    const members = await db.query(
      'SELECT id, name, email, role, company_id, created_at FROM users WHERE company_id = ?',
      [companyId]
    );
    return members || [];
  },

  async getCompanyById(companyId) {
    const companies = await db.query('SELECT * FROM companies WHERE id = ?', [companyId]);
    return companies && companies.length > 0 ? companies[0] : null;
  },

  async getCompanySummary(companyId) {
    // Calculate company real balance dynamically from all company cashflow mutations
    // (never rely solely on static wallets.balance)
    const txRows = await db.query(
      'SELECT type, amount, project_id, debt_id FROM transactions WHERE company_id = ? AND scope = "company"',
      [companyId]
    );

    let generalIncome = 0;
    let generalExpense = 0;
    let debtInflow = 0;
    let debtPayment = 0;
    let projectIncome = 0;
    let projectExpense = 0;

    for (const tx of (txRows || [])) {
      const amt = Number(tx.amount) || 0;
      if (tx.project_id) {
        if (tx.type === 'income') projectIncome += amt;
        else if (tx.type === 'expense') projectExpense += amt;
      } else if (tx.debt_id) {
        if (tx.type === 'income') debtInflow += amt;
        else if (tx.type === 'debt_payment') debtPayment += amt;
      } else {
        if (tx.type === 'income') generalIncome += amt;
        else if (tx.type === 'expense') generalExpense += amt;
        else if (tx.type === 'debt_payment') debtPayment += amt;
      }
    }

    const generalNet = generalIncome - generalExpense;
    const debtNet = debtInflow - debtPayment;
    const totalProjectMargin = projectIncome - projectExpense;
    const realBalance = generalNet + debtNet + totalProjectMargin;

    const debts = await db.query(
      'SELECT COALESCE(SUM(remaining_amount), 0) AS total_company_debt FROM debts WHERE company_id = ? AND scope = "company" AND status != "paid" AND type = "payable"',
      [companyId]
    );
    const totalCompanyDebt = Number(debts?.[0]?.total_company_debt || 0);

    return {
      general_income: generalIncome,
      general_expense: generalExpense,
      general_net: generalNet,
      debt_inflow: debtInflow,
      debt_payment: debtPayment,
      debt_net: debtNet,
      total_project_margin: totalProjectMargin,
      cash_balance: realBalance,
      real_balance: realBalance,
      total_company_debt: totalCompanyDebt
    };
  }
};
