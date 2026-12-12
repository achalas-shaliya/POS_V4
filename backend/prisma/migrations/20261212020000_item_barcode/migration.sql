ALTER TABLE `items`
  ADD COLUMN `barcode` VARCHAR(100) NULL,
  ADD UNIQUE INDEX `items_barcode_key`(`barcode`),
  ADD INDEX `items_barcode_idx`(`barcode`);
