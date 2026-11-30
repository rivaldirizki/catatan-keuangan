import { db } from '../config/database.js';

const DEFAULT_COA_ACCOUNTS = [
  { code: '1101', name: 'Kas Tunai / Petty Cash', account_type: 'asset', is_payment_account: 1 },
  { code: '1102', name: 'Bank BCA', account_type: 'asset', is_payment_account: 1 },
  { code: '1103', name: 'Bank BRI', account_type: 'asset', is_payment_account: 1 },
  { code: '1104', name: 'Bank Mandiri', account_type: 'asset', is_payment_account: 1 },
  { code: '1105', name: 'Rekening Pembayaran Lainnya', account_type: 'asset', is_payment_account: 1 },
  { code: '2101', name: 'Hutang Usaha / Vendor', account_type: 'liability', is_payment_account: 0 },
  { code: '5101', name: 'Biaya Material & Proyek', account_type: 'expense', is_payment_account: 0 },
  { code: '5102', name: 'Biaya Operasional Perusahaan', account_type: 'expense', is_payment_account: 0 }
];

export const CoaService = {
  async ensureDefaultCoa(companyId) {
    const existing = await db.query(
      'SELECT id FROM chart_of_accounts WHERE company_id = ? LIMIT 1',
      [companyId]
    );
    if (existing && existing.length > 0) return;

    for (const acc of DEFAULT_COA_ACCOUNTS) {
      try {
        await db.query(
          `INSERT INTO chart_of_accounts (company_id, code, name, account_type, is_payment_account, wallet_id, is_active)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [companyId, acc.code, acc.name, acc.account_type, acc.is_payment_account, null, 1]
        );
      } catch (_) {
        // Ignore duplicate code race conditions
      }
    }
  },

  async getCoaList(companyId, { paymentOnly = false, includeInactive = false } = {}) {
    await this.ensureDefaultCoa(companyId);

    let sql = 'SELECT * FROM chart_of_accounts WHERE company_id = ?';
    const params = [companyId];

    if (paymentOnly) {
      sql += ' AND is_payment_account = ?';
      params.push(1);
    }
    if (!includeInactive) {
      sql += ' AND is_active = ?';
      params.push(1);
    }
    sql += ' ORDER BY code ASC';

    const rows = await db.query(sql, params);
    return (rows || []).map(r => ({
      ...r,
      is_payment_account: Number(r.is_payment_account) === 1,
      is_active: Number(r.is_active) === 1
    }));
  },

  async createCoa(companyId, { code, name, account_type = 'asset', is_payment_account = true, wallet_id = null }) {
    if (!code || !String(code).trim()) throw new Error('Kode Akun COA wajib diisi');
    if (!name || !String(name).trim()) throw new Error('Nama Akun COA wajib diisi');

    const validTypes = ['asset', 'liability', 'equity', 'revenue', 'expense'];
    const accType = validTypes.includes(account_type) ? account_type : 'asset';
    const cleanCode = String(code).trim();
    const cleanName = String(name).trim();
    const isPay = is_payment_account ? 1 : 0;
    const wId = wallet_id ? Number(wallet_id) : null;

    const dup = await db.query(
      'SELECT id FROM chart_of_accounts WHERE company_id = ? AND code = ?',
      [companyId, cleanCode]
    );
    if (dup && dup.length > 0) {
      throw new Error(`Kode COA "${cleanCode}" sudah terdaftar di perusahaan ini`);
    }

    const res = await db.query(
      `INSERT INTO chart_of_accounts (company_id, code, name, account_type, is_payment_account, wallet_id, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [companyId, cleanCode, cleanName, accType, isPay, wId, 1]
    );

    return {
      id: res.insertId,
      company_id: companyId,
      code: cleanCode,
      name: cleanName,
      account_type: accType,
      is_payment_account: isPay === 1,
      wallet_id: wId,
      is_active: true
    };
  },

  async updateCoa(companyId, coaId, data = {}) {
    const existing = await db.query(
      'SELECT * FROM chart_of_accounts WHERE id = ? AND company_id = ?',
      [coaId, companyId]
    );
    if (!existing || existing.length === 0) {
      throw new Error('Akun COA tidak ditemukan');
    }
    const cur = existing[0];

    const cleanCode = data.code !== undefined ? String(data.code).trim() : cur.code;
    const cleanName = data.name !== undefined ? String(data.name).trim() : cur.name;
    const accType = data.account_type !== undefined ? data.account_type : cur.account_type;
    const isPay = data.is_payment_account !== undefined ? (data.is_payment_account ? 1 : 0) : Number(cur.is_payment_account);
    const isActive = data.is_active !== undefined ? (data.is_active ? 1 : 0) : Number(cur.is_active);
    const wId = data.wallet_id !== undefined ? (data.wallet_id ? Number(data.wallet_id) : null) : cur.wallet_id;

    await db.query(
      `UPDATE chart_of_accounts SET code = ?, name = ?, account_type = ?, is_payment_account = ?, wallet_id = ?, is_active = ?
       WHERE id = ? AND company_id = ?`,
      [cleanCode, cleanName, accType, isPay, wId, isActive, coaId, companyId]
    );

    return {
      id: coaId,
      company_id: companyId,
      code: cleanCode,
      name: cleanName,
      account_type: accType,
      is_payment_account: isPay === 1,
      wallet_id: wId,
      is_active: isActive === 1
    };
  },

  async deleteCoa(companyId, coaId) {
    const existing = await db.query(
      'SELECT id FROM chart_of_accounts WHERE id = ? AND company_id = ?',
      [coaId, companyId]
    );
    if (!existing || existing.length === 0) {
      throw new Error('Akun COA tidak ditemukan');
    }
    await db.query(
      'UPDATE chart_of_accounts SET is_active = ? WHERE id = ? AND company_id = ?',
      [0, coaId, companyId]
    );
    return { success: true, id: coaId };
  }
};
