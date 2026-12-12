ALTER TABLE `payment_transactions`
  ADD COLUMN `status` ENUM('ACTIVE', 'VOIDED') NOT NULL DEFAULT 'ACTIVE',
  ADD COLUMN `voided_at` DATETIME(3) NULL,
  ADD COLUMN `void_reason` VARCHAR(255) NULL,
  ADD COLUMN `voided_by_id` VARCHAR(36) NULL,
  ADD INDEX `payment_transactions_status_idx`(`status`),
  ADD INDEX `payment_transactions_voided_by_id_idx`(`voided_by_id`),
  ADD CONSTRAINT `payment_transactions_voided_by_id_fkey`
    FOREIGN KEY (`voided_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
