import { z } from 'zod';

export const createProviderSchema = z.object({
  name: z.string().trim().min(1).max(100),
  referenceLabel: z.string().trim().min(1).max(100).default('Account / meter / customer number'),
  defaultFee: z.number().nonnegative().default(0),
  sortOrder: z.number().int().nonnegative().default(0),
  isActive: z.boolean().default(true),
});

export const updateProviderSchema = createProviderSchema.partial();

export type CreateProviderInput = z.infer<typeof createProviderSchema>;
export type UpdateProviderInput = z.infer<typeof updateProviderSchema>;
