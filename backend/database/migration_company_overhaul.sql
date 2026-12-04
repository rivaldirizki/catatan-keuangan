-- =====================================================================
-- Migration: Company Overhaul (Perusahaan, Hutang Modal, Bukti Foto)
-- Target DB: linn6192_uangku / finance_db (MySQL 5.7+ / 8.0+)
-- JAMINAN: Tidak menghapus atau mengubah data Pribadi & Keluarga!
-- =====================================================================

-- 1. Tambah kolom Pokok & Bunga Nominal pada tabel debts
ALTER TABLE `debts`
  ADD COLUMN `principal_amount` BIGINT NOT NULL DEFAULT 0 AFTER `person_name`,
  ADD COLUMN `interest_amount` BIGINT NOT NULL DEFAULT 0 AFTER `principal_amount`;

-- Backfill data hutang yang sudah ada agar principal_amount terisi
UPDATE `debts`
SET `principal_amount` = `total_amount`,
    `interest_amount` = 0
WHERE `principal_amount` = 0 AND `total_amount` > 0;

-- 2. Tambah kolom bukti foto (receipt_url) pada tabel transactions
ALTER TABLE `transactions`
  ADD COLUMN `receipt_url` VARCHAR(500) NULL DEFAULT NULL AFTER `notes`;

-- 3. Bersihkan dompet perusahaan yatim (company_id NULL dan saldo 0)
DELETE FROM `wallets`
WHERE `scope` = 'company' AND `company_id` IS NULL AND `balance` = 0;

-- 4. Index ringan untuk mempercepat query isolasi scope & sync polling
CREATE INDEX `idx_wallets_scope_company` ON `wallets` (`scope`, `company_id`, `user_id`);
CREATE INDEX `idx_transactions_scope_company` ON `transactions` (`scope`, `company_id`, `project_id`);

-- =====================================================================
-- OPSIONAL: Jalankan HANYA jika ingin reset ulang data PERUSAHAAN saja
-- (Data Pribadi & Keluarga tetap 100% aman / tidak tersentuh)
-- =====================================================================
-- DELETE FROM `transactions` WHERE `scope` = 'company';
-- DELETE FROM `debts` WHERE `scope` = 'company';
-- DELETE FROM `projects`;
-- UPDATE `wallets` SET `balance` = 0 WHERE `scope` = 'company';
