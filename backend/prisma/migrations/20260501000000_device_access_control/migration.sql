-- Create device access control and bind refresh tokens to registered devices.
CREATE TABLE `devices` (
    `id` VARCHAR(36) NOT NULL,
    `device_id` VARCHAR(191) NOT NULL,
    `label` VARCHAR(120) NULL,
    `platform` VARCHAR(40) NULL,
    `user_agent` VARCHAR(255) NULL,
    `fingerprint_hash` VARCHAR(191) NULL,
    `is_allowed` BOOLEAN NOT NULL DEFAULT false,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `last_seen_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `created_by_id` VARCHAR(36) NULL,

    UNIQUE INDEX `devices_device_id_key`(`device_id`),
    INDEX `devices_is_allowed_is_active_idx`(`is_allowed`, `is_active`),
    INDEX `devices_created_by_id_idx`(`created_by_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `refresh_tokens` ADD COLUMN `device_id` VARCHAR(36) NOT NULL;

CREATE INDEX `refresh_tokens_device_id_idx` ON `refresh_tokens`(`device_id`);

ALTER TABLE `devices`
    ADD CONSTRAINT `devices_created_by_id_fkey`
    FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`)
    ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `refresh_tokens`
    ADD CONSTRAINT `refresh_tokens_device_id_fkey`
    FOREIGN KEY (`device_id`) REFERENCES `devices`(`id`)
    ON DELETE CASCADE ON UPDATE CASCADE;