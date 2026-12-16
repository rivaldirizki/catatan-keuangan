import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import dotenv from 'dotenv';
dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.pbkdf2Sync(password, salt, 1000, 64, 'sha512').toString('hex');
  return `${salt}:${hash}`;
}

export async function runMigration() {
  const host = process.env.DB_HOST || 'localhost';
  const port = Number(process.env.DB_PORT) || 3306;
  const user = process.env.DB_USER || 'root';
  const password = process.env.DB_PASSWORD || '';
  const database = process.env.DB_NAME || 'finance_db';

  console.log(`[Migration] Menghubungkan ke MySQL ${host}:${port}...`);
  let connection;
  try {
    connection = await mysql.createConnection({
      host,
      port,
      user,
      password,
      connectTimeout: 5000,
      multipleStatements: true
    });
  } catch (err) {
    if (err.code === 'ETIMEDOUT' || err.code === 'ECONNREFUSED') {
      console.error('\n======================================================');
      console.error('[Migration Error] Gagal terhubung ke MySQL pada port 3306!');
      console.error('Penyebab utama: MySQL di XAMPP belum aktif atau mengalami port clash.');
      console.error('Langkah perbaikan:');
      console.error(' 1. Buka XAMPP Control Panel, pastikan MySQL dalam status START (warna hijau).');
      console.error(' 2. Jika muncul error "Port 3306 in use":');
      console.error('    - Buka Task Manager (Ctrl+Shift+Esc) -> Details -> End task semua "mysqld.exe".');
      console.error('    - Cek services.msc, jika ada service "MySQL80" atau "MySQL" lain, klik Stop.');
      console.error('    - Klik Start kembali di XAMPP Control Panel.');
      console.error(' 3. Atau import langsung file schema.sql ke http://localhost/phpmyadmin:');
      console.error('    c:\\xampp\\htdocs\\finance\\backend\\database\\schema.sql');
      console.error('======================================================\n');
    }
    throw err;
  }

  console.log(`[Migration] Memastikan database \`${database}\` siap digunakan...`);
  try {
    await connection.query(`CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;`);
  } catch (dbErr) {
    console.warn('[Migration Note] CREATE DATABASE dilewati:', dbErr.message);
  }
  await connection.query(`USE \`${database}\`;`);

  const schemaPath = path.join(__dirname, 'schema.sql');
  const sql = fs.readFileSync(schemaPath, 'utf8');

  console.log('[Migration] Menjalankan skema tabel...');
  try {
    await connection.query(sql);
  } catch (schemaErr) {
    console.warn('[Migration Warning] Skema awal:', schemaErr.message);
  }

  try {
    await connection.query(`
      CREATE TABLE IF NOT EXISTS project_cashback_disbursements (
        id INT AUTO_INCREMENT PRIMARY KEY,
        ref_code VARCHAR(40) NOT NULL UNIQUE,
        batch_ref VARCHAR(40) NULL DEFAULT NULL,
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
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_cb_project_status (project_id, status),
        INDEX idx_cb_client_status (client_user_id, status)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);
  } catch (cbErr) {
    console.warn('[Migration Warning] Tabel project_cashback_disbursements:', cbErr.message);
  }

  console.log('[Migration] Memastikan kolom dan relasi termutakhir ada...');
  try {
    await connection.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS company_id INT NULL AFTER family_id;');
    await connection.query('ALTER TABLE wallets ADD COLUMN IF NOT EXISTS company_id INT NULL AFTER family_id;');
    await connection.query("ALTER TABLE wallets MODIFY COLUMN scope ENUM('personal', 'family', 'company') DEFAULT 'personal';");
    await connection.query('ALTER TABLE transactions ADD COLUMN IF NOT EXISTS company_id INT NULL AFTER family_id;');
    await connection.query('ALTER TABLE transactions ADD COLUMN IF NOT EXISTS project_id INT NULL AFTER company_id;');
    await connection.query("ALTER TABLE transactions MODIFY COLUMN scope ENUM('personal', 'family', 'company') DEFAULT 'personal';");
    await connection.query('ALTER TABLE debts ADD COLUMN IF NOT EXISTS company_id INT NULL AFTER family_id;');
    await connection.query('ALTER TABLE debts ADD COLUMN IF NOT EXISTS installments_count INT NOT NULL DEFAULT 1 AFTER remaining_amount;');
    await connection.query("ALTER TABLE debts MODIFY COLUMN scope ENUM('personal', 'family', 'company') DEFAULT 'personal';");
    await connection.query('ALTER TABLE transactions ADD COLUMN IF NOT EXISTS idempotency_key VARCHAR(64) NULL UNIQUE AFTER notes;');
    await connection.query('ALTER TABLE debts ADD COLUMN IF NOT EXISTS idempotency_key VARCHAR(64) NULL UNIQUE AFTER notes;');
    await connection.query('ALTER TABLE savings ADD COLUMN IF NOT EXISTS idempotency_key VARCHAR(64) NULL UNIQUE AFTER status;');
  } catch (colErr) {
    console.warn('[Migration Warning] Penyesuaian kolom:', colErr.message);
  }

  // Seed Admin user
  const adminEmail = 'admin@gmail.com';
  const adminPass = 'alvian14';
  const [existingAdmin] = await connection.query('SELECT id FROM users WHERE email = ?', [adminEmail]);

  let adminId;
  if (existingAdmin.length === 0) {
    console.log(`[Migration] Mendaftarkan admin user: ${adminEmail}...`);
    const passwordHash = hashPassword(adminPass);
    const [res] = await connection.query(
      'INSERT INTO users (name, email, password_hash, role, family_id) VALUES (?, ?, ?, ?, ?)',
      ['Admin Finance', adminEmail, passwordHash, 'admin', null]
    );
    adminId = res.insertId;

    // Create default wallet for admin
    await connection.query(
      'INSERT INTO wallets (user_id, family_id, name, balance, scope, is_active) VALUES (?, ?, ?, ?, ?, ?)',
      [adminId, null, 'Kas Utama Admin', 0, 'personal', 1]
    );
    console.log(`[Migration] Admin user ${adminEmail} berhasil dibuat! (ID: ${adminId})`);
  } else {
    adminId = existingAdmin[0].id;
    const passwordHash = hashPassword(adminPass);
    await connection.query('UPDATE users SET password_hash = ?, role = "admin" WHERE id = ?', [passwordHash, adminId]);
    console.log(`[Migration] Password untuk admin ${adminEmail} berhasil diperbarui!`);
  }

  // Seed default categories if empty
  const [categories] = await connection.query('SELECT id FROM categories LIMIT 1');
  if (categories.length === 0) {
    console.log('[Migration] Mengisi kategori default...');
    const defaultCategories = [
      ['Gaji', 'income', '#10B981', 'briefcase'],
      ['Investasi & Bonus', 'income', '#059669', 'trending-up'],
      ['Makanan & Minuman', 'expense', '#EF4444', 'utensils'],
      ['Transportasi', 'expense', '#F59E0B', 'car'],
      ['Tagihan & Utilitas', 'expense', '#6366F1', 'receipt'],
      ['Belanja Kebutuhan', 'expense', '#EC4899', 'shopping-bag'],
      ['Kesehatan', 'expense', '#14B8A6', 'heart-pulse']
    ];
    for (const [name, type, color, icon] of defaultCategories) {
      await connection.query(
        'INSERT INTO categories (user_id, name, type, color, icon) VALUES (?, ?, ?, ?, ?)',
        [null, name, type, color, icon]
      );
    }
  }

  console.log('[Migration] Seluruh tabel dan data admin berhasil dimigrasi ke MySQL!');
  await connection.end();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runMigration().then(() => {
    console.log('[Migration] Selesai.');
    process.exit(0);
  }).catch(err => {
    console.error('[Migration Error]', err.message);
    process.exit(1);
  });
}
