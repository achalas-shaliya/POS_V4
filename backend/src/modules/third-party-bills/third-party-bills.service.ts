import { notFound } from '../../shared/middleware/errorHandler';
import * as repo from './third-party-bills.repository';
import type { CreateThirdPartyBillInput, ListThirdPartyBillsInput, VoidThirdPartyBillInput } from './third-party-bills.schema';
import { enqueuePrintJob } from '../print/print.service';

const createBillNo = () => {
  const now = new Date();
  const date = `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, '0')}${String(now.getUTCDate()).padStart(2, '0')}`;
  const suffix = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `TPB-${date}-${suffix}`;
};

export const createThirdPartyBill = async (cashierId: string, input: CreateThirdPartyBillInput) => {
  const bill = await repo.createThirdPartyBill({ ...input, billNo: createBillNo(), cashierId });
  await enqueuePrintJob({ billType: 'THIRD_PARTY', entityId: bill.id, billNo: bill.billNo, outletId: bill.outletId, requestedById: cashierId });
  return bill;
};

export const listThirdPartyBills = async (input: ListThirdPartyBillsInput) => {
  const [data, total] = await repo.listThirdPartyBills(input);
  return { data, total, page: input.page, limit: input.limit };
};

export const getThirdPartyBill = async (id: string) => {
  const bill = await repo.findThirdPartyBillById(id);
  if (!bill) throw notFound('Third-party bill');
  return bill;
};

export const voidThirdPartyBill = async (id: string, voidedById: string, input: VoidThirdPartyBillInput) => {
  const bill = await repo.findThirdPartyBillById(id);
  if (!bill) throw notFound('Third-party bill');
  if (bill.status === 'VOIDED') return bill;
  return repo.voidThirdPartyBill(id, voidedById, input.reason);
};
