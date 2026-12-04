-- =====================================================================
-- Migration: Project Tax Auto-Calculation (DPP 11/12, PPN 12%, PPh 22) & PDF Invoice
-- Target DB: linn6192_uangku / finance_db (MySQL 5.7+ / 8.0+)
-- =====================================================================

ALTER TABLE `projects`
  ADD COLUMN `job_value` BIGINT NOT NULL DEFAULT 0 AFTER `target_budget`,
  ADD COLUMN `subtotal_amount` BIGINT NOT NULL DEFAULT 0 AFTER `fee_management`,
  ADD COLUMN `dpp_amount` BIGINT NOT NULL DEFAULT 0 AFTER `subtotal_amount`,
  ADD COLUMN `grand_total` BIGINT NOT NULL DEFAULT 0 AFTER `ppn_amount`,
  ADD COLUMN `invoice_pdf_url` VARCHAR(500) NULL DEFAULT NULL AFTER `invoice_number`;

-- Backfill proyek lama agar data tetap konsisten
UPDATE `projects`
SET `job_value` = CASE WHEN `billing_amount` > `fee_management` THEN `billing_amount` - `fee_management` ELSE `billing_amount` END,
    `subtotal_amount` = `billing_amount`,
    `grand_total` = `billing_amount` + `ppn_amount`
WHERE `job_value` = 0 AND `billing_amount` > 0;
