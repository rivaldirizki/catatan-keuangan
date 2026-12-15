-- =====================================================================
-- Migration: Client Cashflow Visibility (Internal vs Client-visible)
-- Target DB: linn6192_uangku
-- =====================================================================

ALTER TABLE `transactions`
  ADD COLUMN `is_client_visible` TINYINT(1) NOT NULL DEFAULT 0 AFTER `receipt_url`;

-- Pemasukan proyek yang sudah ada otomatis visible ke client
UPDATE `transactions`
SET `is_client_visible` = 1
WHERE `project_id` IS NOT NULL AND `type` = 'income';
