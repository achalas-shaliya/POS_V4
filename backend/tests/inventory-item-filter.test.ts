import test from 'node:test';
import assert from 'node:assert/strict';
import { listItemsSchema } from '../src/modules/inventory/inventory.schema';

test('parses the optional excludeServices query parameter', () => {
  assert.equal(listItemsSchema.parse({ excludeServices: 'true' }).excludeServices, true);
  assert.equal(listItemsSchema.parse({ excludeServices: 'false' }).excludeServices, false);
  assert.equal(listItemsSchema.parse({}).excludeServices, undefined);
  assert.throws(() => listItemsSchema.parse({ excludeServices: 'invalid' }));
});

test('filters services before pagination while preserving search and active filters', async () => {
  process.env.DATABASE_URL ??= 'mysql://user:password@localhost:3306/test';
  const { prisma } = await import('../src/config/database');
  const repo = await import('../src/modules/inventory/inventory.repository');
  const originalFindMany = prisma.item.findMany;
  const originalCount = prisma.item.count;
  const originalTransaction = prisma.$transaction;
  let args: Parameters<typeof prisma.item.findMany>[0];
  prisma.item.findMany = ((input) => { args = input; return Promise.resolve([]); }) as typeof prisma.item.findMany;
  prisma.item.count = (() => Promise.resolve(0)) as typeof prisma.item.count;
  prisma.$transaction = (() => Promise.resolve([[], 0])) as typeof prisma.$transaction;
  try {
    await repo.listItems(500, 100, { search: 'sku', isActive: true, excludeServices: true });
    assert.equal(args?.skip, 500);
    assert.equal(args?.take, 100);
    assert.deepEqual(args?.where, {
      isActive: true,
      NOT: { type: 'SERVICE' },
      OR: [
        { name: { contains: 'sku' } },
        { sku: { contains: 'sku' } },
        { barcode: { contains: 'sku' } },
      ],
    });
    assert.deepEqual(args?.orderBy, [{ name: 'asc' }, { id: 'asc' }]);
  } finally {
    prisma.item.findMany = originalFindMany;
    prisma.item.count = originalCount;
    prisma.$transaction = originalTransaction;
    await prisma.$disconnect();
  }
});
