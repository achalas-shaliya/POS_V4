import { prisma } from '../../config/database';
import type { Prisma } from '../../generated/prisma/client';
import type { CreateThirdPartyBillInput, ListThirdPartyBillsInput } from './third-party-bills.schema';

const INCLUDE = {
  outlet: { select: { id: true, name: true, address: true, phone: true, logoUrl: true } },
  cashier: { select: { id: true, fullName: true } },
  voidedBy: { select: { id: true, fullName: true } },
} satisfies Prisma.ThirdPartyBillInclude;

export const createThirdPartyBill = (data: CreateThirdPartyBillInput & { billNo: string; cashierId: string }) =>
  prisma.thirdPartyBill.create({
    data: {
      billNo: data.billNo,
      provider: data.provider,
      accountName: data.accountName,
      accountRef: data.accountRef,
      referenceNo: data.referenceNo,
      customerName: data.customerName,
      customerPhone: data.customerPhone,
      billAmount: data.billAmount,
      feeAmount: data.feeAmount,
      totalAmount: data.billAmount + data.feeAmount,
      method: data.method,
      note: data.note,
      outletId: data.outletId,
      cashierId: data.cashierId,
    },
    include: INCLUDE,
  });

export const findThirdPartyBillById = (id: string) =>
  prisma.thirdPartyBill.findUnique({ where: { id }, include: INCLUDE });

export const listThirdPartyBills = async (input: ListThirdPartyBillsInput) => {
  const skip = (input.page - 1) * input.limit;
  const where: Prisma.ThirdPartyBillWhereInput = {
    ...(input.outletId && { outletId: input.outletId }),
    ...(input.provider && { provider: { contains: input.provider } }),
    ...(input.status && { status: input.status }),
    ...((input.search || input.fromDate || input.toDate) && {
      AND: [
        ...(input.search ? [{ OR: [
          { billNo: { contains: input.search } },
          { cashier: { is: { fullName: { contains: input.search } } } },
          { provider: { contains: input.search } },
          { accountName: { contains: input.search } },
          { accountRef: { contains: input.search } },
          { referenceNo: { contains: input.search } },
          { customerName: { contains: input.search } },
          { customerPhone: { contains: input.search } },
        ] }] : []),
        ...(input.fromDate || input.toDate ? [{ createdAt: {
          ...(input.fromDate && { gte: new Date(input.fromDate) }),
          ...(input.toDate && { lte: new Date(input.toDate) }),
        } }] : []),
      ],
    }),
  };

  return prisma.$transaction([
    prisma.thirdPartyBill.findMany({ where, skip, take: input.limit, include: INCLUDE, orderBy: { createdAt: 'desc' } }),
    prisma.thirdPartyBill.count({ where }),
  ]);
};

export const voidThirdPartyBill = (id: string, voidedById: string, reason: string) =>
  prisma.thirdPartyBill.update({
    where: { id },
    data: { status: 'VOIDED', voidedAt: new Date(), voidReason: reason, voidedById },
    include: INCLUDE,
  });
