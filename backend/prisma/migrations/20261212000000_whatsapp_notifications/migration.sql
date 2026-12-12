CREATE TABLE `notification_settings` (
  `id` VARCHAR(36) NOT NULL DEFAULT 'whatsapp',
  `is_enabled` BOOLEAN NOT NULL DEFAULT false,
  `provider` VARCHAR(40) NOT NULL DEFAULT 'META_CLOUD',
  `phone_number_id` VARCHAR(100) NULL,
  `business_account_id` VARCHAR(100) NULL,
  `access_token` VARCHAR(512) NULL,
  `template_language` VARCHAR(10) NOT NULL DEFAULT 'en',
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`)
);

CREATE TABLE `notification_logs` (
  `id` VARCHAR(36) NOT NULL,
  `type` ENUM('POS_BILL','REPAIR_STATUS','REPAIR_CUSTOM','ITEM_RETURN','TEST') NOT NULL,
  `status` ENUM('QUEUE','SENT','FAILED') NOT NULL,
  `recipient_phone` VARCHAR(20) NOT NULL,
  `message` VARCHAR(4000) NOT NULL,
  `reference_type` VARCHAR(40) NULL,
  `reference_id` VARCHAR(36) NULL,
  `provider_message_id` VARCHAR(100) NULL,
  `error` VARCHAR(1000) NULL,
  `sent_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX `notification_logs_type_idx` (`type`),
  INDEX `notification_logs_status_idx` (`status`),
  INDEX `notification_logs_created_at_idx` (`created_at`),
  INDEX `notification_logs_type_status_created_at_idx` (`type`,`status`,`created_at`),
  PRIMARY KEY (`id`)
);
