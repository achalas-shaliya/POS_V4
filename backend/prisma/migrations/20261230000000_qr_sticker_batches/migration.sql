CREATE TABLE `qr_sticker_counters` (
  `id` VARCHAR(36) NOT NULL,
  `prefix` VARCHAR(20) NOT NULL,
  `pad_length` INTEGER NOT NULL,
  `last_serial` BIGINT NOT NULL DEFAULT 0,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `qr_sticker_batches` (
  `id` VARCHAR(36) NOT NULL,
  `prefix` VARCHAR(20) NOT NULL,
  `pad_length` INTEGER NOT NULL,
  `start_serial` BIGINT NOT NULL,
  `end_serial` BIGINT NOT NULL,
  `sheets` JSON NOT NULL,
  `reprint_metadata` JSON NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  INDEX `qr_sticker_batches_created_at_idx` (`created_at`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
