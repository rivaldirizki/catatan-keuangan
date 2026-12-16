-- Database Schema for Personal & Family Finance Tracker
-- MySQL 5.7+ / 8.0+

CREATE DATABASE IF NOT EXISTS finance_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE finance_db;

-- 1. Families Table
CREATE TABLE IF NOT EXISTS families (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  invite_code VARCHAR(16) NOT NULL UNIQUE,
  created_by INT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 2. Companies Table
CREATE TABLE IF NOT EXISTS companies (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(150) NOT NULL,
  invite_code VARCHAR(16) NOT NULL UNIQUE,
  created_by INT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 3. Users Table
CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(150) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('user', 'admin', 'client') DEFAULT 'user',
  family_id INT NULL,
  company_id INT NULL,
  chat_invite_code VARCHAR(20) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (family_id) REFERENCES families(id) ON DELETE SET NULL,
  FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- 4. Projects Table (Under Company)
CREATE TABLE IF NOT EXISTS projects (
  id INT AUTO_INCREMENT PRIMARY KEY,
  company_id INT NOT NULL,
  created_by INT NOT NULL,
  client_user_id INT NULL,
  invoice_number VARCHAR(50) NULL,
  invoice_pdf_url VARCHAR(500) NULL,
  name VARCHAR(150) NOT NULL,
  description TEXT NULL,
  target_budget BIGINT NOT NULL DEFAULT 0,
  job_value BIGINT NOT NULL DEFAULT 0,
  billing_amount BIGINT NOT NULL DEFAULT 0,
  fee_management_percent DECIMAL(5,2) NOT NULL DEFAULT 0,
  fee_management BIGINT NOT NULL DEFAULT 0,
  client_cashback_percent DECIMAL(5,2) NOT NULL DEFAULT 0,
  client_cashback_amount BIGINT NOT NULL DEFAULT 0,
  subtotal_amount BIGINT NOT NULL DEFAULT 0,
  dpp_amount BIGINT NOT NULL DEFAULT 0,
  ppn_percent DECIMAL(5,2) NOT NULL DEFAULT 0,
  ppn_amount BIGINT NOT NULL DEFAULT 0,
  grand_total BIGINT NOT NULL DEFAULT 0,
  pph_percent DECIMAL(5,2) NOT NULL DEFAULT 0,
  pph_amount BIGINT NOT NULL DEFAULT 0,
  netto_amount BIGINT NOT NULL DEFAULT 0,
  payment_status ENUM('unpaid', 'paid') NOT NULL DEFAULT 'unpaid',
  current_income BIGINT NOT NULL DEFAULT 0,
  current_expense BIGINT NOT NULL DEFAULT 0,
  status ENUM('active', 'completed', 'on_hold') DEFAULT 'active',
  start_date DATE NULL,
  end_date DATE NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 5. Wallets Table
CREATE TABLE IF NOT EXISTS wallets (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  family_id INT NULL,
  company_id INT NULL,
  name VARCHAR(100) NOT NULL,
  balance BIGINT NOT NULL DEFAULT 0,
  scope ENUM('personal', 'family', 'company') DEFAULT 'personal',
  is_active TINYINT(1) DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (family_id) REFERENCES families(id) ON DELETE SET NULL,
  FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- 6. Categories Table
CREATE TABLE IF NOT EXISTS categories (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NULL,
  name VARCHAR(100) NOT NULL,
  type ENUM('income', 'expense') NOT NULL,
  color VARCHAR(20) DEFAULT '#10B981',
  icon VARCHAR(50) DEFAULT 'tag',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 7. Savings (Goals / Vault) Table
CREATE TABLE IF NOT EXISTS savings (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  family_id INT NULL,
  goal_name VARCHAR(150) NOT NULL,
  target_amount BIGINT NOT NULL,
  current_amount BIGINT NOT NULL DEFAULT 0,
  target_date DATE NULL,
  scope ENUM('personal', 'family') DEFAULT 'personal',
  status ENUM('active', 'completed') DEFAULT 'active',
  idempotency_key VARCHAR(64) NULL UNIQUE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (family_id) REFERENCES families(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- 8. Debts (Hutang & Piutang) Table
CREATE TABLE IF NOT EXISTS debts (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  family_id INT NULL,
  company_id INT NULL,
  type ENUM('payable', 'receivable') NOT NULL,
  person_name VARCHAR(150) NOT NULL,
  principal_amount BIGINT NOT NULL DEFAULT 0,
  interest_amount BIGINT NOT NULL DEFAULT 0,
  total_amount BIGINT NOT NULL,
  remaining_amount BIGINT NOT NULL,
  installments_count INT NOT NULL DEFAULT 1,
  invoice_date DATE NULL,
  due_date DATE NOT NULL,
  status ENUM('unpaid', 'partially_paid', 'paid', 'overdue') DEFAULT 'unpaid',
  scope ENUM('personal', 'family', 'company') DEFAULT 'personal',
  notes TEXT NULL,
  receipt_url VARCHAR(500) NULL,
  is_client_visible TINYINT(1) NOT NULL DEFAULT 0,
  idempotency_key VARCHAR(64) NULL UNIQUE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (family_id) REFERENCES families(id) ON DELETE SET NULL,
  FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- 9. Transactions Table
CREATE TABLE IF NOT EXISTS transactions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  family_id INT NULL,
  company_id INT NULL,
  project_id INT NULL,
  invoice_number VARCHAR(50) NULL,
  wallet_id INT NOT NULL,
  category_id INT NULL,
  type ENUM('income', 'expense', 'transfer', 'saving_deposit', 'saving_withdrawal', 'debt_payment') NOT NULL,
  amount BIGINT NOT NULL,
  transaction_date DATE NOT NULL,
  notes TEXT NULL,
  receipt_url VARCHAR(500) NULL,
  is_client_visible TINYINT(1) NOT NULL DEFAULT 0,
  idempotency_key VARCHAR(64) NULL UNIQUE,
  destination_wallet_id INT NULL,
  destination_saving_id INT NULL,
  debt_id INT NULL,
  scope ENUM('personal', 'family', 'company') DEFAULT 'personal',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (family_id) REFERENCES families(id) ON DELETE SET NULL,
  FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE SET NULL,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE SET NULL,
  FOREIGN KEY (wallet_id) REFERENCES wallets(id) ON DELETE CASCADE,
  FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL,
  FOREIGN KEY (destination_wallet_id) REFERENCES wallets(id) ON DELETE SET NULL,
  FOREIGN KEY (destination_saving_id) REFERENCES savings(id) ON DELETE SET NULL,
  FOREIGN KEY (debt_id) REFERENCES debts(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- 10. Chat Rooms Table
CREATE TABLE IF NOT EXISTS chat_rooms (
  id INT AUTO_INCREMENT PRIMARY KEY,
  type ENUM('family', 'company', 'direct') NOT NULL,
  family_id INT NULL,
  company_id INT NULL,
  name VARCHAR(255) NULL,
  created_by INT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (family_id) REFERENCES families(id) ON DELETE CASCADE,
  FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 11. Chat Members Table
CREATE TABLE IF NOT EXISTS chat_members (
  id INT AUTO_INCREMENT PRIMARY KEY,
  room_id INT NOT NULL,
  user_id INT NOT NULL,
  role ENUM('admin', 'member') DEFAULT 'member',
  status ENUM('pending', 'accepted', 'rejected') DEFAULT 'accepted',
  last_read_message_id INT NOT NULL DEFAULT 0,
  last_read_at TIMESTAMP NULL,
  joined_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (room_id) REFERENCES chat_rooms(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  UNIQUE KEY unique_room_user (room_id, user_id)
) ENGINE=InnoDB;

-- 12. Chat Messages Table
CREATE TABLE IF NOT EXISTS chat_messages (
  id INT AUTO_INCREMENT PRIMARY KEY,
  room_id INT NOT NULL,
  user_id INT NOT NULL,
  message TEXT NOT NULL,
  message_type ENUM('text', 'system', 'financial_share', 'image', 'video', 'file') DEFAULT 'text',
  metadata JSON NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (room_id) REFERENCES chat_rooms(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 13. User Device Tokens Table (for FCM Push Notifications)
CREATE TABLE IF NOT EXISTS user_device_tokens (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  fcm_token VARCHAR(500) NOT NULL,
  platform VARCHAR(20) DEFAULT 'android',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  UNIQUE KEY unique_fcm_token (fcm_token),
  INDEX idx_user_tokens (user_id)
) ENGINE=InnoDB;

-- 14. Client Cashback Disbursements Table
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
  status ENUM('requested', 'disbursed', 'rejected') NOT NULL DEFAULT 'requested',
  proof_url VARCHAR(500) NULL DEFAULT NULL,
  paid_date DATE NULL DEFAULT NULL,
  reviewed_by INT NULL DEFAULT NULL,
  reviewed_at TIMESTAMP NULL DEFAULT NULL,
  review_notes TEXT NULL,
  transaction_id INT NULL DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_cb_project_status (project_id, status),
  INDEX idx_cb_client_status (client_user_id, status)
) ENGINE=InnoDB;

-- Seed Admin User (admin@gmail.com / alvian14)
INSERT INTO users (id, name, email, password_hash, role, family_id)
VALUES (1, 'Admin Finance', 'admin@gmail.com', 'a1b2c3d4e5f67890:51bfa9b7929491be078f2da9091ab9351c8c19546d6b738e383b86f9e26d5d8792ea6f3fd4f9f88a1216cf1199b216f2781d6c87e2b337c6756565cd95b76e1e', 'admin', NULL)
ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash), role = 'admin';

-- Seed Default Wallet for Admin
INSERT INTO wallets (id, user_id, family_id, name, balance, scope, is_active)
VALUES (1, 1, NULL, 'Kas Utama Admin', 0, 'personal', 1)
ON DUPLICATE KEY UPDATE name = VALUES(name);

-- Seed Default Categories
INSERT INTO categories (id, user_id, name, type, color, icon) VALUES
(1, NULL, 'Makanan & Minuman', 'expense', '#EF4444', 'utensils'),
(2, NULL, 'Transportasi', 'expense', '#F97316', 'car'),
(3, NULL, 'Tagihan & Utilitas', 'expense', '#EAB308', 'receipt'),
(4, NULL, 'Belanja & Kebutuhan', 'expense', '#EC4899', 'shopping-bag'),
(5, NULL, 'Kesehatan & Medis', 'expense', '#14B8A6', 'heart-pulse'),
(6, NULL, 'Pendidikan', 'expense', '#3B82F6', 'graduation-cap'),
(7, NULL, 'Hiburan & Gaya Hidup', 'expense', '#8B5CF6', 'gamepad-2'),
(8, NULL, 'Lain-lain', 'expense', '#6B7280', 'tag'),
(9, NULL, 'Gaji Pokok', 'income', '#10B981', 'briefcase'),
(10, NULL, 'Investasi & Dividen', 'income', '#06B6D4', 'trending-up'),
(11, NULL, 'Bonus & THR', 'income', '#F59E0B', 'gift'),
(12, NULL, 'Pendapatan Usaha', 'income', '#6366F1', 'store'),
(13, NULL, 'Lain-lain', 'income', '#6B7280', 'tag')
ON DUPLICATE KEY UPDATE name = VALUES(name), type = VALUES(type), color = VALUES(color), icon = VALUES(icon);
