import { strict as assert } from 'node:assert';
import { test, after } from 'node:test';
import { prisma } from '../src/config/database';
import { checkoutSchema } from '../src/modules/sales/sales.schema';
import { checkout, listCreditSales, voidSale } from '../src/modules/sales/sales.service';
import { recordSalePayment } from '../src/modules/payment/payment.service';
import { createReturn } from '../src/modules/returns/returns.service';

const database = new URL(process.env.DATABASE_URL ?? '').pathname.slice(1);
if (!/^pos_credit_test_\d+$/.test(database)) {
  throw new Error('Credit integration tests require a dedicated pos_credit_test_<number> database');
}

after(async () => { await prisma.$disconnect(); });

test('credit checkout and installment settlement preserve balances and cash', async () => {
  const role = await prisma.role.create({ data: { name: 'TEST' } });
  const user = await prisma.user.create({ data: {
    email: 'credit-test@example.invalid', passwordHash: 'test', fullName: 'Test Cashier', roleId: role.id,
  } });
  const outlet = await prisma.outlet.create({ data: { name: 'Test outlet' } });
  const category = await prisma.category.create({ data: { name: 'Test category' } });
  const item = await prisma.item.create({ data: {
    sku: 'CREDIT-TEST', name: 'Test item', categoryId: category.id, costPrice: 50, sellingPrice: 100,
  } });
  const customer = await prisma.customer.create({ data: { name: 'Test customer', phone: '1234567890' } });
  await prisma.outletStock.create({ data: { outletId: outlet.id, itemId: item.id, quantity: 5 } });
  const register = await prisma.cashRegister.create({ data: {
    outletId: outlet.id, openedById: user.id, openingBalance: 0,
  } });
  const base = { outletId: outlet.id, items: [{ itemId: item.id, quantity: 1 }], payments: [], creditDueDate: '2027-01-15' };
  assert.equal(checkoutSchema.safeParse(base).success, false);
  assert.equal(checkoutSchema.safeParse({ ...base, customerId: customer.id }).success, true);

  const sale = await checkout(checkoutSchema.parse({
    ...base, customerId: customer.id, payments: [{ method: 'CASH', amount: 20 }],
  }), user.id);
  assert.equal(Number(sale.creditBalance), 80);
  assert.equal(sale.creditDueDate?.toISOString().slice(0, 10), '2027-01-15');
  assert.equal((await prisma.outletStock.findFirstOrThrow({ where: { outletId: outlet.id, itemId: item.id } })).quantity, 4);
  await assert.rejects(() => voidSale(sale.id, { reason: 'test' }, user.id), /Credit sales cannot be voided/);
  await assert.rejects(() => createReturn({
    saleId: sale.id, outletId: outlet.id, reason: 'DEFECTIVE',
    items: [{ saleItemId: sale.items[0].id, quantity: 1 }],
  }, user.id), /Returns are not available for credit sales/);

  await recordSalePayment({ saleId: sale.id, payments: [{ method: 'CASH', amount: 30 }] }, user.id);
  const concurrent = await Promise.allSettled([
    recordSalePayment({ saleId: sale.id, payments: [{ method: 'CASH', amount: 40 }] }, user.id),
    recordSalePayment({ saleId: sale.id, payments: [{ method: 'CASH', amount: 40 }] }, user.id),
  ]);
  assert.equal(concurrent.filter((result) => result.status === 'fulfilled').length, 1);
  assert.equal(concurrent.filter((result) => result.status === 'rejected').length, 1);
  assert.equal(Number((await prisma.sale.findUniqueOrThrow({ where: { id: sale.id } })).creditBalance), 10);
  await assert.rejects(() => recordSalePayment({ saleId: sale.id, payments: [{ method: 'CARD', amount: 11 }] }, user.id), /exceeds the outstanding/);
  await recordSalePayment({ saleId: sale.id, payments: [{ method: 'CARD', amount: 10 }] }, user.id);
  const settled = await prisma.sale.findUniqueOrThrow({ where: { id: sale.id } });
  assert.equal(Number(settled.creditBalance), 0);
  assert.ok(settled.creditSettledAt);
  await assert.rejects(() => voidSale(sale.id, { reason: 'test' }, user.id), /Credit sales cannot be voided/);
  const movements = await prisma.cashMovement.findMany({ where: { registerId: register.id } });
  assert.equal(movements.reduce((sum, movement) => sum + Number(movement.amount), 0), 90);

  const unpaid = await checkout(checkoutSchema.parse({ ...base, customerId: customer.id }), user.id);
  assert.equal(Number(unpaid.creditBalance), 100);
  assert.equal(unpaid.payments.length, 0);
  const [outstanding, outstandingCount] = await listCreditSales({ page: 1, limit: 20, sortOrder: 'desc', status: 'outstanding' });
  assert.equal(outstandingCount, 1);
  assert.equal(outstanding[0].id, unpaid.id);
  const [settledSales] = await listCreditSales({ page: 1, limit: 20, sortOrder: 'desc', status: 'settled' });
  assert.equal(settledSales[0].id, sale.id);
  await prisma.cashRegister.update({ where: { id: register.id }, data: { status: 'CLOSED' } });
  await assert.rejects(() => recordSalePayment({ saleId: unpaid.id, payments: [{ method: 'CASH', amount: 10 }] }, user.id), /open register/);
  assert.equal(Number((await prisma.sale.findUniqueOrThrow({ where: { id: unpaid.id } })).creditBalance), 100);
});
