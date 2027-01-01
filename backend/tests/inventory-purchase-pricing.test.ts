import test from 'node:test';
import assert from 'node:assert/strict';
import { purchaseStockSchema } from '../src/modules/inventory/inventory.schema';

test('accepts a non-negative default selling price on a purchase', () => {
  const parsed = purchaseStockSchema.parse({
    warehouseId: '00000000-0000-4000-8000-000000000001',
    itemId: '00000000-0000-4000-8000-000000000002',
    quantity: 3,
    defaultSellingPrice: 890,
  });
  assert.equal(parsed.defaultSellingPrice, 890);
});

test('rejects a negative default selling price on a purchase', () => {
  assert.throws(() => purchaseStockSchema.parse({
    warehouseId: '00000000-0000-4000-8000-000000000001',
    itemId: '00000000-0000-4000-8000-000000000002',
    quantity: 3,
    defaultSellingPrice: -1,
  }));
});

test('accepts a batch identifier on purchase stock movements', () => {
  const parsed = purchaseStockSchema.parse({
    warehouseId: '00000000-0000-4000-8000-000000000001',
    itemId: '00000000-0000-4000-8000-000000000002',
    quantity: 3,
    batchId: '00000000-0000-4000-8000-000000000003',
  });
  assert.equal(parsed.batchId, '00000000-0000-4000-8000-000000000003');
});
