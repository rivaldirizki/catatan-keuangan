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
    const wallets = await db.query(
      'SELECT COALESCE(SUM(balance), 0) AS cash_balance FROM wallets WHERE company_id = ? AND scope = "company"',
      [companyId]
    );
    const cashBalance = Number(wallets?.[0]?.cash_balance || 0);

    const projects = await db.query(
      'SELECT COALESCE(SUM(current_income - current_expense), 0) AS total_project_margin FROM projects WHERE company_id = ?',
      [companyId]
    );
    const totalProjectMargin = Number(projects?.[0]?.total_project_margin || 0);

    const debts = await db.query(
      'SELECT COALESCE(SUM(remaining_amount), 0) AS total_company_debt FROM debts WHERE company_id = ? AND scope = "company" AND status != "paid" AND type = "payable"',
      [companyId]
    );
    const totalCompanyDebt = Number(debts?.[0]?.total_company_debt || 0);

    return {
      cash_balance: cashBalance,
      total_project_margin: totalProjectMargin,
      real_balance: cashBalance + totalProjectMargin,
      total_company_debt: totalCompanyDebt
    };
  }
};
