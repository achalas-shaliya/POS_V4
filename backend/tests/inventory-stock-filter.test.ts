import test from 'node:test';
import assert from 'node:assert/strict';
import { stockFilterSchema } from '../src/modules/inventory/inventory.schema';

test('parses false query value as false for inventory stock filter', () => {
  const parsed = stockFilterSchema.parse({ page: '1', limit: '15', lowStockOnly: 'false' });
  assert.equal(parsed.lowStockOnly, false);
});

test('parses true query value as true for inventory stock filter', () => {
  const parsed = stockFilterSchema.parse({ page: '1', limit: '15', lowStockOnly: 'true' });
  assert.equal(parsed.lowStockOnly, true);
});
