ALTER TABLE `sales`
  ADD COLUMN `credit_due_date` DATE NULL,
  ADD COLUMN `credit_balance` DECIMAL(12, 2) NULL,
  ADD COLUMN `credit_settled_at` DATETIME(3) NULL;

CREATE INDEX `sales_credit_due_date_credit_balance_idx` ON `sales`(`credit_due_date`, `credit_balance`);
