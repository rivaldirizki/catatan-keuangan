-- =========================================================================
-- SQL Manual Migration: Master Akun COA & Purchase Order (PO) Split Payment
-- Database: MySQL / MariaDB (Aman dijalankan berulang kali)
-- =========================================================================

-- 1. Tabel Daftar Akun COA (Chart of Accounts)
CREATE TABLE IF NOT EXISTS `chart_of_accounts` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `company_id` INT NOT NULL,
  `code` VARCHAR(20) NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `account_type` ENUM('asset', 'liability', 'equity', 'revenue', 'expense') NOT NULL DEFAULT 'asset',
  `is_payment_account` TINYINT(1) NOT NULL DEFAULT 0,
  `wallet_id` INT NULL,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE CASCADE,
  FOREIGN KEY (`wallet_id`) REFERENCES `wallets`(`id`) ON DELETE SET NULL,
  UNIQUE KEY `unique_company_coa_code` (`company_id`, `code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Tabel Purchase Orders (PO)
CREATE TABLE IF NOT EXISTS `purchase_orders` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `company_id` INT NOT NULL,
  `project_id` INT NULL,
  `po_number` VARCHAR(50) NOT NULL,
  `vendor_name` VARCHAR(150) NOT NULL,
  `description` TEXT NULL,
  `issue_date` DATE NOT NULL,
  `due_date` DATE NULL,
  `total_amount` BIGINT NOT NULL DEFAULT 0,
  `paid_amount` BIGINT NOT NULL DEFAULT 0,
  `payment_status` ENUM('unpaid', 'partial', 'paid') NOT NULL DEFAULT 'unpaid',
  `expense_coa_id` INT NULL,
  `created_by` INT NOT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE CASCADE,
  FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON DELETE SET NULL,
  FOREIGN KEY (`expense_coa_id`) REFERENCES `chart_of_accounts`(`id`) ON DELETE SET NULL,
  FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Tabel Pembayaran PO Multi-Rekening (Split Payment)
CREATE TABLE IF NOT EXISTS `po_payments` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `po_id` INT NOT NULL,
  `company_id` INT NOT NULL,
  `payment_group_id` VARCHAR(36) NULL,
  `coa_id` INT NOT NULL,
  `amount` BIGINT NOT NULL,
  `payment_date` DATE NOT NULL,
  `reference_no` VARCHAR(100) NULL,
  `notes` TEXT NULL,
  `transaction_id` INT NULL,
  `created_by` INT NOT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (`po_id`) REFERENCES `purchase_orders`(`id`) ON DELETE CASCADE,
  FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE CASCADE,
  FOREIGN KEY (`coa_id`) REFERENCES `chart_of_accounts`(`id`) ON DELETE RESTRICT,
  FOREIGN KEY (`transaction_id`) REFERENCES `transactions`(`id`) ON DELETE SET NULL,
  FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
