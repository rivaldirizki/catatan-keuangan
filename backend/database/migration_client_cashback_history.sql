-- =====================================================================
-- Migration: Client Cashback Disbursement / Payout History
-- Target DB: linn6192_uangku (MySQL 5.7+ / 8.0+ / MariaDB 10.11+)
-- =====================================================================

CREATE TABLE IF NOT EXISTS `project_cashback_disbursements` (
  `id` INT(11) NOT NULL AUTO_INCREMENT,
  `ref_code` VARCHAR(40) NOT NULL,
  `project_id` INT(11) NOT NULL,
  `company_id` INT(11) NOT NULL,
  `client_user_id` INT(11) NOT NULL,
  `amount` BIGINT(20) NOT NULL,
  `bank_name` VARCHAR(80) NOT NULL,
  `account_number` VARCHAR(60) NOT NULL,
  `account_name` VARCHAR(150) NOT NULL,
  `notes` TEXT NULL,
  `status` ENUM('requested','disbursed','rejected') NOT NULL DEFAULT 'requested',
  `proof_url` VARCHAR(500) NULL DEFAULT NULL,
  `paid_date` DATE NULL DEFAULT NULL,
  `reviewed_by` INT(11) NULL DEFAULT NULL,
  `reviewed_at` TIMESTAMP NULL DEFAULT NULL,
  `review_notes` TEXT NULL,
  `transaction_id` INT(11) NULL DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_cashback_ref` (`ref_code`),
  KEY `idx_cb_project_status` (`project_id`, `status`),
  KEY `idx_cb_client_status` (`client_user_id`, `status`),
  CONSTRAINT `fk_cb_project` FOREIGN KEY (`project_id`) REFERENCES `projects` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_cb_client` FOREIGN KEY (`client_user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
