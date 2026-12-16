-- =====================================================================
-- Migration: Flexible Nominal & Batch Allocation on Client Cashback
-- Target DB: linn6192_uangku (MySQL 5.7+ / 8.0+ / MariaDB 10.11+)
-- =====================================================================

ALTER TABLE `project_cashback_disbursements`
  ADD COLUMN `batch_ref` VARCHAR(40) NULL DEFAULT NULL AFTER `ref_code`,
  ADD KEY `idx_cb_batch` (`batch_ref`);
