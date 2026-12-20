import { prisma } from '../../config/database';
import type { CreateProviderInput, UpdateProviderInput } from './third-party-bill-provider.schema';

export const listProviders = (includeInactive = false) =>
  prisma.thirdPartyBillProvider.findMany({
    where: includeInactive ? undefined : { isActive: true },
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
  });

export const findProviderById = (id: string) =>
  prisma.thirdPartyBillProvider.findUnique({ where: { id } });

export const findProviderByName = (name: string) =>
  prisma.thirdPartyBillProvider.findUnique({ where: { name } });

export const createProvider = (data: CreateProviderInput) =>
  prisma.thirdPartyBillProvider.create({ data });

export const updateProvider = (id: string, data: UpdateProviderInput) =>
  prisma.thirdPartyBillProvider.update({ where: { id }, data });
