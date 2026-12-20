CREATE TABLE `print_jobs` (
  `id` VARCHAR(36) NOT NULL,
  `bill_type` ENUM('POS', 'REPAIR', 'THIRD_PARTY') NOT NULL,
  `entity_id` VARCHAR(36) NOT NULL,
  `bill_no` VARCHAR(30) NOT NULL,
  `status` ENUM('PENDING', 'PRINTED', 'CANCELLED') NOT NULL DEFAULT 'PENDING',
  `outlet_id` VARCHAR(36) NOT NULL,
  `requested_by_id` VARCHAR(36) NOT NULL,
  `printed_by_id` VARCHAR(36) NULL,
  `printed_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  INDEX `print_jobs_status_created_at_idx`(`status`, `created_at`),
  INDEX `print_jobs_outlet_id_status_idx`(`outlet_id`, `status`),
  PRIMARY KEY (`id`),
  CONSTRAINT `print_jobs_outlet_id_fkey` FOREIGN KEY (`outlet_id`) REFERENCES `outlets`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `print_jobs_requested_by_id_fkey` FOREIGN KEY (`requested_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `print_jobs_printed_by_id_fkey` FOREIGN KEY (`printed_by_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
