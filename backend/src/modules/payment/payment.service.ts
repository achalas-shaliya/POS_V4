import { prisma } from '../../config/database';
import { randomUUID } from 'crypto';
import { AppError, notFound } from '../../shared/middleware/errorHandler';
import { SaleStatus, RepairStatus, PaymentStatus, RegisterStatus, CashMovementType } from '../../generated/prisma/enums';
import { getPaginationArgs } from '../../shared/utils/pagination';
import * as repo from './payment.repository';
import { notifyRepairJobChanged } from '../../shared/realtime/repairRealtime';
import type {
  RecordSalePaymentInput,
  RecordRepairPaymentInput,
  SettleRepairInput,
  ListPaymentsInput,
  PaymentLegInput,
  VoidPaymentInput,
} from './payment.schema';

// ---------------------------------------------------------------------------
// Payment transaction number — PAY-YYYYMMDD-XXXXXX
// ---------------------------------------------------------------------------
const generateTxNo = (): string => {
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const suffix = Date.now().toString(36).toUpperCase().slice(-6);
  return `PAY-${date}-${suffix}`;
};

// ---------------------------------------------------------------------------
// Validate a set of payment legs:
//  • total paid must cover the required amount
//  • change can only be given on a CASH leg
// ---------------------------------------------------------------------------
function validateLegs(legs: PaymentLegInput[], required: number) {
  const totalPaid = legs.reduce((s, l) => s + l.amount, 0);

  if (totalPaid < required) {
    throw new AppError(
      `Underpayment: required ${required.toFixed(2)}, received ${totalPaid.toFixed(2)}`,
      400,
    );
  }

  const change = parseFloat((totalPaid - required).toFixed(2));
  const hasCash = legs.some((l) => l.method === 'CASH');

  if (change > 0 && !hasCash) {
    throw new AppError(
      'Change can only be given when at least one leg is CASH',
      400,
    );
  }

  return { totalPaid, change };
}

/**
 * Assign change to the first CASH leg (standard POS behaviour).
 * Returns legs enriched with a `change` field.
 */
function buildLegsWithChange(
  legs: PaymentLegInput[],
  change: number,
): { method: 'CASH' | 'CARD'; amount: number; change: number; reference?: string }[] {
  let remaining = change;
  return legs.map((l) => {
    let legChange = 0;
    if (l.method === 'CASH' && remaining > 0) {
      legChange = remaining;
      remaining = 0;
    }
    return { method: l.method, amount: l.amount, change: legChange, reference: l.reference };
  });
}

// ===========================================================================
// Sale payments
// ===========================================================================

/**
 * Record an additional payment against an existing (COMPLETED) sale.
 * Useful for deferred / split settlements recorded after the original checkout.
 */
export const recordSalePayment = async (
  input: RecordSalePaymentInput,
  userId: string,
) => {
  const sale = await prisma.sale.findUnique({
    where: { id: input.saleId },
    include: { payments: { select: { totalAmount: true } } },
  });
  if (!sale) throw notFound('Sale');
  if (sale.status === SaleStatus.VOIDED) {
    throw new AppError('Cannot add payment to a voided sale', 400);
  }

  if (sale.creditDueDate) {
    const amount = input.payments.reduce((sum, leg) => sum + leg.amount, 0);
    if (input.payments.some((leg) => leg.amount < 0.01 || Math.abs(leg.amount * 100 - Math.round(leg.amount * 100)) > 0.000001)) {
      throw new AppError('Payments must be at least 0.01 and have at most two decimal places', 400);
    }
    const paymentAmount = parseFloat(amount.toFixed(2));
    const register = await prisma.cashRegister.findFirst({
      where: { openedById: userId, outletId: sale.outletId, status: RegisterStatus.OPEN },
      select: { id: true },
    });
    if (!register) throw new AppError('An open register at the sale outlet is required', 400);

    return prisma.$transaction(async (dbTx) => {
      const registers = await dbTx.$queryRaw<{ id: string }[]>`
        SELECT id FROM cash_registers WHERE id = ${register.id} AND status = 'OPEN' FOR UPDATE
      `;
      if (!registers.length) throw new AppError('The cash register is no longer open', 400);

      const updated = await dbTx.sale.updateMany({
        where: { id: sale.id, status: SaleStatus.COMPLETED, creditBalance: { gte: paymentAmount } },
        data: { creditBalance: { decrement: paymentAmount } },
      });
      if (updated.count !== 1) throw new AppError('Payment exceeds the outstanding balance or the sale is no longer available', 400);

      const current = await dbTx.sale.findUniqueOrThrow({ where: { id: sale.id }, select: { creditBalance: true } });
      if (Number(current.creditBalance) === 0) {
        await dbTx.sale.update({ where: { id: sale.id }, data: { creditSettledAt: new Date() } });
      }

      const transaction = await repo.createTransactionInTx(dbTx, {
        txNo: `PAY-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${randomUUID().slice(0, 8).toUpperCase()}`,
        entityType: 'SALE',
        saleId: sale.id,
        totalAmount: paymentAmount,
        totalChange: 0,
        note: input.note,
        createdById: userId,
        legs: buildLegsWithChange(input.payments, 0),
      });
      const cash = input.payments.filter((leg) => leg.method === 'CASH').reduce((sum, leg) => sum + leg.amount, 0);
      if (cash > 0) {
        await dbTx.cashMovement.create({ data: {
          registerId: register.id,
          createdById: userId,
          type: CashMovementType.SALE_CASH,
          amount: parseFloat(cash.toFixed(2)),
          referenceId: transaction.id,
          note: 'Credit sale settlement',
        } });
      }
      return transaction;
    });
  }

  // Determine outstanding balance
  const alreadyPaid = sale.payments.reduce((s, p) => s + Number(p.totalAmount), 0);
  const outstanding = parseFloat((Number(sale.total) - alreadyPaid).toFixed(2));

  if (outstanding <= 0) {
    throw new AppError('Sale is already fully paid', 400);
  }

  const { totalPaid, change } = validateLegs(input.payments, outstanding);
  const enrichedLegs = buildLegsWithChange(input.payments, change);
  const txNo = generateTxNo();

  const tx = await prisma.$transaction(async (dbTx) =>
    repo.createTransactionInTx(dbTx, {
      txNo,
      entityType:  'SALE',
      saleId:      input.saleId,
      totalAmount: totalPaid,
      totalChange: change,
      note:        input.note,
      createdById: userId,
      legs:        enrichedLegs,
    }),
  );

  return tx;
};

/**
 * Get payment summary for a sale.
 */
export const getSalePaymentSummary = async (saleId: string) => {
  const sale = await prisma.sale.findUnique({ where: { id: saleId } });
  if (!sale) throw notFound('Sale');

  const transactions = await repo.listTransactionsBySale(saleId);
  const totalPaid    = transactions.reduce((s, t) => s + Number(t.totalAmount), 0);
  const saleTotal    = Number(sale.total);

  return {
    saleId,
    saleTotal,
    totalPaid: parseFloat(totalPaid.toFixed(2)),
    balance:   parseFloat(Math.max(0, saleTotal - totalPaid).toFixed(2)),
    transactions,
  };
};

// ===========================================================================
// Repair payments
// ===========================================================================

/**
 * Record one or more payment legs against a repair job (advance or partial).
 * Does NOT change the repair status — use settleRepair for final delivery.
 */
export const recordRepairPayment = async (
  repairJobId: string,
  input: RecordRepairPaymentInput,
  userId: string,
) => {
  const job = await prisma.repairJob.findUnique({ where: { id: repairJobId } });
  if (!job) throw notFound('Repair job');

  if (
    job.status === RepairStatus.DELIVERED ||
    job.status === RepairStatus.CANCELLED
  ) {
    throw new AppError('Cannot add payment to a finished repair', 400);
  }

  // Validate legs — amounts are free for partial/advance; just ensure > 0
  const totalPaid = input.payments.reduce((s, l) => s + l.amount, 0);
  if (totalPaid <= 0) throw new AppError('Payment amount must be positive', 400);

  const change     = 0;  // advances have no change
  const enrichedLegs = buildLegsWithChange(input.payments, change);
  const txNo = generateTxNo();

  const transaction = await prisma.$transaction(async (dbTx) => {
    const transaction = await repo.createTransactionInTx(dbTx, {
      txNo,
      entityType:  'REPAIR',
      repairJobId,
      totalAmount: totalPaid,
      totalChange: change,
      note:        input.note,
      createdById: userId,
      legs:        enrichedLegs,
    });

    // Keep denormalized advancePaid in sync
    const newTotal = await repo.sumRepairPaymentsInTx(dbTx, repairJobId);
    await dbTx.repairJob.update({
      where: { id: repairJobId },
      data:  { advancePaid: newTotal },
    });

    return transaction;
  });

  notifyRepairJobChanged({
    repairId: repairJobId,
    jobNo: job.jobNo,
    outletId: job.outletId,
    action: 'PAYMENT_ADDED',
  });

  return transaction;
};

/**
 * Settle a repair job: collect the remaining balance, record the payment,
 * and transition the job to DELIVERED — all in one atomic transaction.
 */
export const settleRepair = async (
  repairJobId: string,
  input: SettleRepairInput,
  userId: string,
) => {
  const job = await prisma.repairJob.findUnique({ where: { id: repairJobId } });
  if (!job) throw notFound('Repair job');

  if (job.status !== RepairStatus.DONE) {
    throw new AppError(
      `Only DONE jobs can be settled. Current status: ${job.status}`,
      400,
    );
  }

  const alreadyPaid  = Number(job.advancePaid);
  const totalCost    = Number(job.totalCost);
  const balance      = parseFloat(Math.max(0, totalCost - alreadyPaid).toFixed(2));

  const { totalPaid, change } = validateLegs(input.payments, balance);
  const enrichedLegs = buildLegsWithChange(input.payments, change);
  const txNo = generateTxNo();
  const now  = new Date();

  const settled = await prisma.$transaction(async (dbTx) => {
    // Record settlement payment
    const transaction = await repo.createTransactionInTx(dbTx, {
      txNo,
      entityType:  'REPAIR',
      repairJobId,
      totalAmount: totalPaid,
      totalChange: change,
      note:        input.note ?? 'Settlement on delivery',
      createdById: userId,
      legs:        enrichedLegs,
    });

    // Update advancePaid + status + deliveredAt atomically
    const newAdvancePaid = alreadyPaid + totalPaid - change;
    await dbTx.repairJob.update({
      where: { id: repairJobId },
      data: {
        advancePaid: newAdvancePaid,
        status:      RepairStatus.DELIVERED,
        deliveredAt: now,
      },
    });

    // Write status log
    await dbTx.repairStatusLog.create({
      data: {
        repairId:    repairJobId,
        changedById: userId,
        fromStatus:  RepairStatus.DONE,
        toStatus:    RepairStatus.DELIVERED,
        note:        input.note ?? 'Settled and delivered',
      },
    });

    return { transaction, status: RepairStatus.DELIVERED };
  });

  notifyRepairJobChanged({
    repairId: repairJobId,
    jobNo: job.jobNo,
    outletId: job.outletId,
    action: 'SETTLED',
  });

  return settled;
};

/**
 * Get payment summary for a repair job.
 */
export const getRepairPaymentSummary = async (repairJobId: string) => {
  const job = await prisma.repairJob.findUnique({ where: { id: repairJobId } });
  if (!job) throw notFound('Repair job');

  const transactions = await repo.listTransactionsByRepair(repairJobId);
  const totalPaid = transactions
    .filter((transaction) => transaction.status === PaymentStatus.ACTIVE)
    .reduce((sum, transaction) => sum + Number(transaction.totalAmount), 0);
  const totalCost    = Number(job.totalCost);

  return {
    repairJobId,
    jobNo:      job.jobNo,
    status:     job.status,
    totalCost,
    totalPaid:  parseFloat(totalPaid.toFixed(2)),
    balance:    parseFloat(Math.max(0, totalCost - totalPaid).toFixed(2)),
    transactions,
  };
};

// ===========================================================================
// Repair payment void / reversal
// ===========================================================================

export const voidRepairPayment = async (
  transactionId: string,
  input: VoidPaymentInput,
  userId: string,
) => {
  const transaction = await prisma.paymentTransaction.findUnique({
    where: { id: transactionId },
    include: { legs: true },
  });
  if (!transaction) throw notFound('Payment transaction');
  if (transaction.status === PaymentStatus.VOIDED) {
    throw new AppError('Payment transaction is already voided', 400);
  }
  if (transaction.entityType !== 'REPAIR' || !transaction.repairJobId) {
    throw new AppError('Only repair payments can be voided here', 400);
  }

  const job = await prisma.repairJob.findUnique({ where: { id: transaction.repairJobId } });
  if (!job) throw notFound('Repair job');

  const netCash = transaction.legs
    .filter((leg) => leg.method === 'CASH')
    .reduce((sum, leg) => sum + Number(leg.amount) - Number(leg.change), 0);

  const voided = await prisma.$transaction(async (tx) => {
    const updated = await repo.voidTransactionInTx(tx, transactionId, userId, input.reason);

    const newPaid = await repo.sumRepairPaymentsInTx(tx, transaction.repairJobId!);
    await tx.repairJob.update({
      where: { id: transaction.repairJobId! },
      data: {
        advancePaid: Math.max(0, newPaid),
        ...(job.status === RepairStatus.DELIVERED
          ? { status: RepairStatus.DONE, deliveredAt: null }
          : {}),
      },
    });

    if (job.status === RepairStatus.DELIVERED) {
      await tx.repairStatusLog.create({
        data: {
          repairId: transaction.repairJobId!,
          changedById: userId,
          fromStatus: RepairStatus.DELIVERED,
          toStatus: RepairStatus.DONE,
          note: `Payment voided: ${input.reason}`,
        },
      });
    }

    if (netCash > 0) {
      const register = await tx.cashRegister.findFirst({
        where: { status: RegisterStatus.OPEN, openedById: transaction.createdById },
      });
      if (register) {
        await tx.cashMovement.create({
          data: {
            registerId: register.id,
            createdById: userId,
            type: CashMovementType.CASH_OUT,
            amount: netCash,
            note: `Repair payment voided: ${transaction.txNo}. ${input.reason}`,
            referenceId: transaction.id,
          },
        });
      }
    }

    return updated;
  });

  notifyRepairJobChanged({
    repairId: transaction.repairJobId,
    jobNo: job.jobNo,
    outletId: job.outletId,
    action: 'PAYMENT_VOIDED',
  });

  return voided;
};

// ===========================================================================
// Generic reads
// ===========================================================================

export const getTransactionById = async (id: string) => {
  const tx = await repo.findTransactionById(id);
  if (!tx) throw notFound('Payment transaction');
  return tx;
};

export const listTransactions = async (input: ListPaymentsInput) => {
  const { skip, take } = getPaginationArgs(input);
  const [data, total] = await repo.listTransactions(skip, take, {
    entityType: input.entityType,
    fromDate:   input.fromDate,
    toDate:     input.toDate,
  });
  return { data, total, page: input.page, limit: input.limit };
};
