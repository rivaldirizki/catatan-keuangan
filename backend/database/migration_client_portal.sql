-- =====================================================================
-- Migration: Client Portal (outstanding.linc-indo.com), Client Cashback,
--            Project Documents (PDF/Excel/PNG/JPG) & Payment Claims (ACC)
-- Target DB: linn6192_uangku (MySQL 5.7+ / 8.0+ / MariaDB 10.11+)
-- =====================================================================

-- 1. Tambah role 'client' pada tabel users
ALTER TABLE `users`
  MODIFY COLUMN `role` ENUM('user','admin','client') DEFAULT 'user';

-- 2. Tambah kolom client & cashback pada tabel projects
ALTER TABLE `projects`
  ADD COLUMN `client_user_id` INT(11) NULL DEFAULT NULL AFTER `created_by`,
  ADD COLUMN `client_cashback_percent` DECIMAL(5,2) NOT NULL DEFAULT 0.00 AFTER `fee_management`,
  ADD COLUMN `client_cashback_amount` BIGINT(20) NOT NULL DEFAULT 0 AFTER `client_cashback_percent`,
  ADD KEY `idx_projects_client` (`client_user_id`),
  ADD CONSTRAINT `fk_projects_client` FOREIGN KEY (`client_user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL;

-- 3. Buat tabel dokumen kelengkapan proyek (PDF, Excel, PNG, JPG)
CREATE TABLE IF NOT EXISTS `project_documents` (
  `id` INT(11) NOT NULL AUTO_INCREMENT,
  `project_id` INT(11) NOT NULL,
  `uploaded_by` INT(11) NOT NULL,
  `title` VARCHAR(150) NOT NULL,
  `file_name` VARCHAR(255) NOT NULL,
  `file_url` VARCHAR(500) NOT NULL,
  `file_type` VARCHAR(30) NOT NULL,
  `file_size` BIGINT(20) NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_proj_docs_project` (`project_id`),
  CONSTRAINT `fk_proj_docs_project` FOREIGN KEY (`project_id`) REFERENCES `projects` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_proj_docs_user` FOREIGN KEY (`uploaded_by`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Buat tabel klaim/konfirmasi pembayaran dari Client
CREATE TABLE IF NOT EXISTS `project_payment_claims` (
  `id` INT(11) NOT NULL AUTO_INCREMENT,
  `project_id` INT(11) NOT NULL,
  `company_id` INT(11) NOT NULL,
  `client_user_id` INT(11) NOT NULL,
  `amount` BIGINT(20) NOT NULL,
  `transfer_date` DATE NOT NULL,
  `proof_url` VARCHAR(500) NOT NULL,
  `notes` TEXT NULL,
  `status` ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  `reviewed_by` INT(11) NULL DEFAULT NULL,
  `reviewed_at` TIMESTAMP NULL DEFAULT NULL,
  `review_notes` TEXT NULL,
  `transaction_id` INT(11) NULL DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_claims_project_status` (`project_id`, `status`),
  KEY `idx_claims_company_status` (`company_id`, `status`),
  CONSTRAINT `fk_claims_project` FOREIGN KEY (`project_id`) REFERENCES `projects` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_claims_client` FOREIGN KEY (`client_user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Buat akun Client default "Bappenas Mila Dyah" & hubungkan ke semua proyek LINC (company_id = 2)
-- Email: mila.bappenas@linc-indo.com | Password: Bappenas2026!
INSERT INTO `users` (`name`, `email`, `password_hash`, `role`, `company_id`, `chat_invite_code`)
VALUES (
  'Bappenas Mila Dyah',
  'mila.bappenas@linc-indo.com',
  'a1b2c3d4e5f67890:127d1b54990bd9e3c90cdcd4e29573e09ec6c1a259ffa3fe3d6c24a47a6735eb008c8f3e4864620d5070e831818e04faa0e4c2668020b5d6e87f8a42ac78bc3a',
  'client',
  2,
  'CHAT-BAPPENAS1'
);

SET @client_id = LAST_INSERT_ID();
UPDATE `projects` SET `client_user_id` = @client_id WHERE `company_id` = 2;
