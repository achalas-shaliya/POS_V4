import { z } from 'zod';
import { paginationSchema } from '../../shared/utils/pagination';

export const createThirdPartyBillSchema = z.object({
  outletId: z.string().uuid(),
  provider: z.string().trim().min(1).max(100),
  accountName: z.string().trim().max(100).optional(),
  accountRef: z.string().trim().max(100).optional(),
  referenceNo: z.string().trim().max(100).optional(),
  billAmount: z.number().positive(),
  feeAmount: z.number().nonnegative().default(0),
  method: z.enum(['CASH', 'CARD']),
  note: z.string().trim().max(500).optional(),
  customerName: z.string().trim().max(100).optional(),
  customerPhone: z.string().trim().max(20).optional(),
}).refine((data) => data.feeAmount <= data.billAmount, {
  message: 'Service fee cannot exceed bill amount. Check that the amounts were not entered in reverse.',
  path: ['feeAmount'],
});

export const listThirdPartyBillsSchema = paginationSchema.extend({
  outletId: z.string().uuid().optional(),
  provider: z.string().trim().optional(),
  status: z.enum(['COMPLETED', 'VOIDED']).optional(),
  search: z.string().trim().optional(),
  fromDate: z.string().optional(),
  toDate: z.string().optional(),
});

export const thirdPartyBillIdSchema = z.object({ id: z.string().uuid() });

export const voidThirdPartyBillSchema = z.object({
  reason: z.string().trim().min(1).max(255),
});

export type CreateThirdPartyBillInput = z.infer<typeof createThirdPartyBillSchema>;
export type ListThirdPartyBillsInput = z.infer<typeof listThirdPartyBillsSchema>;
export type VoidThirdPartyBillInput = z.infer<typeof voidThirdPartyBillSchema>;
