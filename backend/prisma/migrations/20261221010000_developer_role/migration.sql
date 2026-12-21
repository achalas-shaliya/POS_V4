INSERT INTO `roles` (`id`, `name`, `description`, `created_at`, `updated_at`)
VALUES (UUID(), 'DEVELOPER', 'Full access with role switching', CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3));

INSERT INTO `role_permissions` (`role_id`, `permission_id`)
SELECT `roles`.`id`, `permissions`.`id`
FROM `roles` CROSS JOIN `permissions`
WHERE `roles`.`name` = 'DEVELOPER';
