import { conflict, notFound } from '../../shared/middleware/errorHandler';
import * as repo from './third-party-bill-provider.repository';
import type { CreateProviderInput, UpdateProviderInput } from './third-party-bill-provider.schema';

export const listProviders = (includeInactive = false) => repo.listProviders(includeInactive);

export const createProvider = async (input: CreateProviderInput) => {
  const existing = await repo.findProviderByName(input.name);
  if (existing) throw conflict(`Provider "${input.name}" already exists`);
  return repo.createProvider(input);
};

export const updateProvider = async (id: string, input: UpdateProviderInput) => {
  const provider = await repo.findProviderById(id);
  if (!provider) throw notFound('Third-party bill provider');
  if (input.name && input.name.toLowerCase() !== provider.name.toLowerCase()) {
    const existing = await repo.findProviderByName(input.name);
    if (existing && existing.id !== id) throw conflict(`Provider "${input.name}" already exists`);
  }
  return repo.updateProvider(id, input);
};
