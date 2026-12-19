-- Allow the shared POS fallback barcode 0000 to be assigned to multiple items.
ALTER TABLE `items` DROP INDEX `items_barcode_key`;
