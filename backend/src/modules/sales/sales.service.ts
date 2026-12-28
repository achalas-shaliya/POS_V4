import { prisma } from '../../config/database';
import { AppError, notFound, conflict } from '../../shared/middleware/errorHandler';
import { ItemType, MovementType, LocationType, SaleStatus, CashMovementType, ReturnStatus, ReturnReason } from '../../generated/prisma/enums';
import { getPaginationArgs } from '../../shared/utils/pagination';
import * as repo from './sales.repository';
import * as invRepo from '../inventory/inventory.repository';
import * as cashRepo from '../cash/cash.repository';
import { recordCashFromPayment } from '../cash/cash.service';
import { enqueuePrintJob } from '../print/print.service';
import jwt from 'jsonwebtoken';
import { env } from '../../config/env';
import type {
  CheckoutInput,
  VoidSaleInput,
  CreateCustomerInput,
  ListSalesInput,
  ListCustomersInput,
  listCreditSalesSchema,
} from './sales.schema';
import type { z } from 'zod';

// ---------------------------------------------------------------------------
// Receipt number — e.g. RCP-20260329-1K7P3Q
// Stored with @unique; the extremely low collision chance is caught by P2002.
// ---------------------------------------------------------------------------
const generateReceiptNo = (): string => {
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, ''); // YYYYMMDD
  const suffix = Date.now().toString(36).toUpperCase().slice(-6);
  return `RCP-${date}-${suffix}`;
};

// Payment transaction number — e.g. PAY-20260329-1K7P3Q
const generateExchangeNo = (): string => {
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const suffix = Date.now().toString(36).toUpperCase().slice(-6);
  return `EXC-${date}-${suffix}`;
};

const generatePaymentTxNo = (): string => {
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const suffix = (Date.now() + 1).toString(36).toUpperCase().slice(-6); // +1 avoids collision with receiptNo
  return `PAY-${date}-${suffix}`;
};

// ---------------------------------------------------------------------------
// Checkout — the core POS transaction
// All stock checks, deductions, sale creation, and payment recording happen
// inside a single $transaction so the DB stays consistent on any failure.
// ---------------------------------------------------------------------------
export const checkout = async (data: CheckoutInput, userId: string) => {
  // ── 0. Verify cashier session is still valid ───────────────────────────────
  const cashier = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, isActive: true } });
  if (!cashier || !cashier.isActive) {
    throw new AppError('Your session is invalid. Please log out and log in again.', 401);
  }

  // ── 1. Validate outlet ────────────────────────────────────────────────────
  const outlet = await invRepo.findOutletById(data.outletId);
  if (!outlet || !outlet.isActive) throw notFound('Outlet');

  // ── 1.1 Enforce: cashier must have an OPEN register for this outlet ──────
  const openRegister = await cashRepo.findOpenRegisterByUser(userId);
  if (!openRegister) {
    throw new AppError(
      'Open cash register is required to run POS checkout. Please open a register first.',
      400,
    );
  }
  if (openRegister.outletId !== data.outletId) {
    throw new AppError(
      `Your open register belongs to a different outlet (${openRegister.outlet.name}). Please open/register at this outlet first.`,
      400,
    );
  }

  // ── 2. Resolve items from DB (batch-fetch) ────────────────────────────────
  const itemIds = data.items.map((i) => i.itemId);
  const dbItems = await invRepo.findItemsByIds(itemIds);
  const itemMap = new Map(dbItems.map((i) => [i.id, i]));

  if (dbItems.length !== itemIds.length) {
    throw new AppError('One or more items not found', 404);
  }

  // ── 2b. Resolve tiers from DB (if any line uses a tierId) ──────────────────
  const tierIds = [...new Set(data.items.map((i) => i.tierId).filter(Boolean) as string[])];
  const dbTiers = tierIds.length > 0
    ? await prisma.itemPriceTier.findMany({ where: { id: { in: tierIds } } })
    : [];
  const tierMap = new Map(dbTiers.map((t) => [t.id, t]));

  // ── 3. Build line items with locked prices ────────────────────────────────
  const lineItems = data.items.map((line) => {
    const dbItem = itemMap.get(line.itemId)!;
    if (!dbItem.isActive) {
      throw new AppError(`Item "${dbItem.name}" is inactive`, 400);
    }

    // If a tier is specified, validate it and use its selling price as default
    let tierSellingPrice: number | undefined;
    if (line.tierId) {
      if (dbItem.type === ItemType.SERVICE) {
        throw new AppError(`Service item "${dbItem.name}" cannot use inventory price tiers`, 400);
      }
      const tier = tierMap.get(line.tierId);
      if (!tier) throw new AppError(`Price tier not found for item "${dbItem.name}"`, 404);
      if (tier.itemId !== line.itemId) throw new AppError(`Tier does not belong to item "${dbItem.name}"`, 400);
      if (!tier.isActive) throw new AppError(`Price tier for "${dbItem.name}" is archived`, 400);
      if (tier.quantity < line.quantity) {
        throw new AppError(
          `Insufficient tier stock for "${dbItem.name}" (tier available: ${tier.quantity})`,
          400,
        );
      }
      tierSellingPrice = Number(tier.sellingPrice);
    }

    const unitPrice = line.unitPrice ?? tierSellingPrice ?? Number(dbItem.sellingPrice);
    const discount = line.discount ?? 0;
    const maxAllowedPerUnit = Number(dbItem.discountPrice ?? 0);
    if (discount > unitPrice * line.quantity) {
      throw new AppError(
        `Discount exceeds the line subtotal for "${dbItem.name}"`,
        400,
      );
    }
    if (discount > unitPrice) {
      throw new AppError(
        `Discount (${discount}) exceeds unit price (${unitPrice}) for "${dbItem.name}"`,
        400,
      );
    }
    const lineSubtotal = (unitPrice - discount) * line.quantity;
    return {
      itemId: line.itemId,
      quantity: line.quantity,
      unitPrice,
      discount,
      subtotal: lineSubtotal,
      tierId: line.tierId,
    };
  });

  const requiresOverride = lineItems.some((line) => {
    const dbItem = itemMap.get(line.itemId)!;
    return line.discount > Number(dbItem.discountPrice ?? 0) * line.quantity;
  });
  if (requiresOverride) {
    if (!data.discountApprovalToken) {
      throw new AppError('Manager authenticator approval is required for this discount', 400);
    }
    if (!env.JWT_SECRET) {
      throw new AppError('JWT secret is not configured', 500);
    }
    try {
      const approval = jwt.verify(data.discountApprovalToken, env.JWT_SECRET) as {
        purpose?: string;
        approverId?: string;
      };
      if (approval.purpose !== 'DISCOUNT_OVERRIDE' || !approval.approverId) {
        throw new AppError('Invalid discount approval', 401);
      }
      const approver = await prisma.user.findUnique({
        where: { id: approval.approverId },
        select: { isActive: true, totpEnabled: true, role: { select: { name: true } } },
      });
      if (
        !approver?.isActive ||
        !approver.totpEnabled ||
        (approver.role.name !== 'MANAGER' && approver.role.name !== 'SUPER_ADMIN' && approver.role.name !== 'DEVELOPER')
      ) {
        throw new AppError('Discount approver is not authorized', 403);
      }
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new AppError('Discount approval is invalid or expired', 401);
    }
  }

  // ── 4. Compute sale totals ────────────────────────────────────────────────
  const subtotal = lineItems.reduce((acc, l) => acc + l.subtotal, 0);
  const discountAmt = data.discountAmt ?? 0;
  const total = subtotal - discountAmt;
  if (total < 0) throw new AppError('Sale total cannot be negative', 400);

  // ── 5. Validate payments ──────────────────────────────────────────────────
  const totalPaid = data.payments.reduce((sum, p) => sum + p.amount, 0);
  const isCredit = !!data.creditDueDate;
  if (isCredit) {
    const isMoney = (value: number) => Math.abs(value * 100 - Math.round(value * 100)) < 0.000001;
    if (![total, discountAmt, ...lineItems.flatMap((line) => [line.unitPrice, line.discount])].every(isMoney)) {
      throw new AppError('Credit sale prices and discounts must have at most two decimal places', 400);
    }
    if (Math.round(totalPaid * 100) >= Math.round(total * 100)) throw new AppError('A credit sale must have an outstanding balance', 400);
    if (!data.customerId || !(await repo.findCustomerById(data.customerId))) throw new AppError('A valid customer is required for a credit sale', 400);
    if (data.payments.some((p) => p.amount < 0.01 || !isMoney(p.amount))) {
      throw new AppError('Payments must be at least 0.01 and have at most two decimal places', 400);
    }
  } else {
    validatePayments(data.payments, total);
  }
  const change = isCredit ? 0 : parseFloat((totalPaid - total).toFixed(2));

  // Build payment rows — change is assigned to the first CASH leg
  let changeRemaining = change;
  const paymentRows = data.payments.map((p) => {
    let changeForLeg = 0;
    if (p.method === 'CASH' && changeRemaining > 0) {
      changeForLeg = changeRemaining;
      changeRemaining = 0;
    }
    return {
      method: p.method,
      amount: p.amount,
      change: changeForLeg,
      reference: p.reference,
    };
  });

  // ── 6. One receipt number per attempt (retry handled by caller if needed) ─
  const receiptNo = generateReceiptNo();
  const paymentTxNo = generatePaymentTxNo();

  // ── 7. Atomic transaction ─────────────────────────────────────────────────
  const sale = await prisma.$transaction(async (tx) => {
    if (isCredit) {
      const registers = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM cash_registers
        WHERE id = ${openRegister.id} AND status = 'OPEN' FOR UPDATE
      `;
      if (!registers.length) throw new AppError('The cash register is no longer open', 400);
    }
    if (data.exchangeSession) {
      const originalSale = await tx.sale.findUnique({
        where: { id: data.exchangeSession.originalSaleId },
        include: { items: true },
      });
      if (!originalSale) throw new AppError('Original sale for exchange was not found', 400);
      if (originalSale.status !== SaleStatus.COMPLETED) throw new AppError('Only completed sales can be exchanged', 400);
      if (originalSale.outletId !== data.outletId) throw new AppError('The exchange must be completed at the original outlet', 400);

      const originalItems = new Map(originalSale.items.map((item) => [item.id, item]));
      const exchangeReturnLines: Array<{ saleItemId: string; itemId: string; quantity: number; unitPrice: number; subtotal: number }> = [];

      for (const returned of data.exchangeSession.returnedItems) {
        const originalItem = originalItems.get(returned.saleItemId);
        if (!originalItem) throw new AppError(`Returned sale item ${returned.saleItemId} does not belong to the original sale`, 400);
        if (returned.quantity > originalItem.quantity) throw new AppError(`Exchange quantity exceeds sold quantity for ${originalItem.itemId}`, 400);

        const unitPrice = Number(originalItem.unitPrice) - Number(originalItem.discount ?? 0);
        exchangeReturnLines.push({
          saleItemId: returned.saleItemId,
          itemId: originalItem.itemId,
          quantity: returned.quantity,
          unitPrice,
          subtotal: parseFloat((unitPrice * returned.quantity).toFixed(2)),
        });

        const returnedItem = await tx.item.findUnique({
          where: { id: originalItem.itemId },
          select: { type: true },
        });
        if (returnedItem?.type !== ItemType.SERVICE) {
          await invRepo.upsertOutletStock(tx, data.outletId, originalItem.itemId, returned.quantity);
          await invRepo.createMovement(tx, {
            movementType: MovementType.RETURN,
            quantity: returned.quantity,
            referenceId: originalSale.id,
            itemId: originalItem.itemId,
            toType: LocationType.OUTLET,
            toId: data.outletId,
            note: `Exchange return for sale ${originalSale.receiptNo}`,
            createdBy: userId,
          });
        }
      }

      const replacementValue = lineItems.reduce((sum, line) => sum + line.subtotal, 0);
      const returnedValue = exchangeReturnLines.reduce((sum, line) => sum + line.subtotal, 0);
      const adjustmentAmount = parseFloat(Math.abs(replacementValue - returnedValue).toFixed(2));

      const replacementSummary = lineItems.map((line) => {
        const item = itemMap.get(line.itemId);
        return `${item?.name ?? line.itemId} x${line.quantity} @ Rs. ${line.unitPrice.toFixed(2)} = Rs. ${line.subtotal.toFixed(2)}`;
      }).join('; ');
      const adjustmentType = replacementValue > returnedValue
        ? 'CHARGE_CUSTOMER'
        : replacementValue < returnedValue
          ? 'REFUND_CUSTOMER'
          : 'NONE';

      await tx.saleReturn.create({
        data: {
          returnNo: generateExchangeNo(),
          status: ReturnStatus.APPROVED,
          reason: ReturnReason.OTHER,
          note: [
            'POS exchange transaction',
            `Replacement items: ${replacementSummary}`,
            `Returned value: Rs. ${returnedValue.toFixed(2)}; replacement value: Rs. ${replacementValue.toFixed(2)}`,
            `Adjustment: ${adjustmentType} Rs. ${adjustmentAmount.toFixed(2)}`,
            data.note?.trim(),
          ].filter(Boolean).join(' | '),
          saleId: originalSale.id,
          outletId: data.outletId,
          createdById: userId,
          processedById: userId,
          processedAt: new Date(),
          refundAmount: returnedValue,
          items: { create: exchangeReturnLines.map((line) => ({
            saleItemId: line.saleItemId,
            itemId: line.itemId,
            quantity: line.quantity,
            unitPrice: line.unitPrice,
            subtotal: line.subtotal,
          })) },
        },
      });
    }

    // Check & decrement stock for every replacement line inside the transaction
    for (const line of lineItems) {
      if (itemMap.get(line.itemId)!.type === ItemType.SERVICE) continue;

      const stock = await invRepo.getOutletStockInTx(tx, data.outletId, line.itemId);
      if (!stock || stock.quantity < line.quantity) {
        const name = itemMap.get(line.itemId)!.name;
        throw new AppError(
          `Insufficient stock for "${name}" (available: ${stock?.quantity ?? 0})`,
          400,
        );
      }
      await invRepo.upsertOutletStock(tx, data.outletId, line.itemId, -line.quantity);

      // Deduct from tier quantity if a tier was selected
      if (line.tierId) {
        await invRepo.updateTierQuantity(tx, line.tierId, -line.quantity);
        // Auto-archive tier if it reaches zero
        const updatedTier = await tx.itemPriceTier.findUnique({ where: { id: line.tierId }, select: { quantity: true } });
        if (updatedTier && updatedTier.quantity <= 0) {
          await tx.itemPriceTier.update({ where: { id: line.tierId }, data: { isActive: false } });
        }
      }
    }

    // Persist sale + items + single payment transaction (with per-method legs)
    const saleRecord = await repo.createSaleInTx(tx, {
      receiptNo,
      outletId: data.outletId,
      cashierId: userId,
      customerId: data.customerId,
      note: data.note,
      subtotal,
      discountAmt,
      total,
      creditDueDate: data.creditDueDate ? new Date(`${data.creditDueDate}T00:00:00.000Z`) : undefined,
      creditBalance: isCredit ? (Math.round(total * 100) - Math.round(totalPaid * 100)) / 100 : undefined,
      items: lineItems,
      payment: data.payments.length ? {
        txNo: paymentTxNo,
        totalAmount: totalPaid,
        totalChange: change,
        legs: paymentRows,
      } : undefined,
    });

    if (isCredit) {
      const cash = paymentRows.filter((leg) => leg.method === 'CASH').reduce((sum, leg) => sum + leg.amount, 0);
      if (cash > 0) {
        await tx.cashMovement.create({ data: {
          registerId: openRegister.id,
          createdById: userId,
          type: CashMovementType.SALE_CASH,
          amount: cash,
          referenceId: saleRecord.id,
          note: 'Credit sale cash',
        } });
      }
      await tx.printJob.create({ data: {
        billType: 'POS',
        entityId: saleRecord.id,
        billNo: saleRecord.receiptNo,
        outletId: data.outletId,
        requestedById: userId,
      } });
    }
    // Record a SALE movement per line item for audit trail
    for (const line of lineItems) {
      if (itemMap.get(line.itemId)!.type === ItemType.SERVICE) continue;

      await invRepo.createMovement(tx, {
        movementType: MovementType.SALE,
        quantity: line.quantity,
        referenceId: saleRecord.id,
        itemId: line.itemId,
        fromType: LocationType.OUTLET,
        fromId: data.outletId,
        createdBy: userId,
      });
    }

    return saleRecord;
  });

  // Post-transaction: record cash inflow in the cashier's open register (if any).
  // Intentionally outside the sale transaction — a missing register must not
  // roll back a completed sale.
  if (!isCredit) await recordSaleCash({
    id: sale.id,
    payments: sale.payments.map((pt) => ({
      legs: pt.legs.map((l) => ({
        method: l.method,
        amount: Number(l.amount),
        change: Number(l.change),
      })),
    })),
  }, userId);

  if (!isCredit) await enqueuePrintJob({
    billType: 'POS',
    entityId: sale.id,
    billNo: sale.receiptNo,
    outletId: data.outletId,
    requestedById: userId,
  });

  return sale;
};

const recordSaleCash = async (
  sale: { id: string; payments: Array<{ legs: Array<{ method: string; amount: number; change: number }> }> },
  userId: string,
) => {
  const allLegs = sale.payments.flatMap((pt) => pt.legs ?? []);
  const cashLegs = allLegs.filter((l) => l.method === 'CASH');
  const netCash = cashLegs.reduce((sum, l) => sum + l.amount - l.change, 0);
  if (netCash <= 0) return;

  try {
    await recordCashFromPayment({
      userId,
      entityType: 'SALE',
      netAmount: parseFloat(netCash.toFixed(2)),
      referenceId: sale.id,
      note: 'Sale cash',
    });
  } catch {
    // No open register — silently skip
  }
};
export const voidSale = async (id: string, input: VoidSaleInput, userId: string) => {
  const sale = await repo.findSaleById(id);
  if (!sale) throw notFound('Sale');
  if (sale.creditDueDate) throw new AppError('Credit sales cannot be voided', 400);
  if (sale.status === SaleStatus.VOIDED) throw conflict('Sale is already voided');

  await prisma.$transaction(async (tx) => {
    // Restore stock and create RETURN movements for each line
    for (const line of sale.items) {
      const item = await tx.item.findUnique({
        where: { id: line.itemId },
        select: { type: true },
      });
      if (item?.type === ItemType.SERVICE) continue;

      await invRepo.upsertOutletStock(tx, sale.outletId, line.itemId, line.quantity);
      await invRepo.createMovement(tx, {
        movementType: MovementType.RETURN,
        quantity: line.quantity,
        referenceId: sale.id,
        itemId: line.itemId,
        toType: LocationType.OUTLET,
        toId: sale.outletId,
        note: `Void — ${input.reason}`,
        createdBy: userId,
      });
    }

    await repo.voidSaleInTx(tx, id, userId, input.reason);
  });
};

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

export const getSaleById = async (id: string) => {
  const sale = await repo.findSaleById(id);
  if (!sale) throw notFound('Sale');
  return sale;
};

export const getSaleByReceiptNo = async (receiptNo: string) => {
  const sale = await repo.findSaleByReceiptNo(receiptNo);
  if (!sale) throw notFound('Sale');
  return sale;
};

export const listCreditSales = (input: z.infer<typeof listCreditSalesSchema>) => {
  const { skip, take } = getPaginationArgs(input);
  return repo.listCreditSales(skip, take, input.search, input.status);
};

export const listSales = async (input: ListSalesInput) => {
  const { skip, take } = getPaginationArgs(input);
  const [data, total] = await repo.listSales(skip, take, {
    search: input.search,
    outletId: input.outletId,
    cashierId: input.cashierId,
    customerId: input.customerId,
    status: input.status,
    fromDate: input.fromDate,
    toDate: input.toDate,
  });
  return { data, total, page: input.page, limit: input.limit };
};

// ---------------------------------------------------------------------------
// Customers
// ---------------------------------------------------------------------------

export const createCustomer = async (data: CreateCustomerInput) => {
  const existing = await repo.findCustomerByPhone(data.phone);
  if (existing) throw conflict(`Customer with phone "${data.phone}" already exists`);
  return repo.createCustomer(data);
};

export const listCustomers = async (input: ListCustomersInput) => {
  const { skip, take, search } = getPaginationArgs(input);
  const [data, total] = await repo.listCustomers(skip, take, search);
  return { data, total, page: input.page, limit: input.limit };
};

// ---------------------------------------------------------------------------
// Payment validation helper
// ---------------------------------------------------------------------------
function validatePayments(
  payments: { method: string; amount: number; reference?: string }[],
  total: number,
) {
  const totalPaid = payments.reduce((sum, p) => sum + p.amount, 0);

  if (totalPaid < total) {
    throw new AppError(
      `Underpayment: sale total is ${total.toFixed(2)}, paid ${totalPaid.toFixed(2)}`,
      400,
    );
  }

  const change = totalPaid - total;
  const hasCash = payments.some((p) => p.method === 'CASH');

  if (change > 0 && !hasCash) {
    throw new AppError(
      'Overpayment without a CASH leg — no change can be given for card-only payments',
      400,
    );
  }

  // Each CARD payment must carry a reference in a real POS,
  // but we leave it optional (some integrations post-reconcile separately).
}
