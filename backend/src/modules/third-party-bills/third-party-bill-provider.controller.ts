import { Request, Response, NextFunction } from 'express';
import type { AuthenticatedRequest } from '../../shared/types';
import { sendSuccess, sendCreated } from '../../shared/utils/response';
import { createProviderSchema, updateProviderSchema, type CreateProviderInput, type UpdateProviderInput } from './third-party-bill-provider.schema';
import * as svc from './third-party-bill-provider.service';

export const listProviders = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const includeInactive = req.query.includeInactive === 'true';
    sendSuccess(res, await svc.listProviders(includeInactive), 'Third-party bill providers retrieved');
  } catch (err) { next(err); }
};

export const createProvider = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const input = createProviderSchema.parse(req.body);
    sendCreated(res, await svc.createProvider(input as CreateProviderInput), 'Third-party bill provider created');
  } catch (err) { next(err); }
};

export const updateProvider = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const input = updateProviderSchema.parse(req.body);
    sendSuccess(res, await svc.updateProvider(req.params.id as string, input as UpdateProviderInput), 'Third-party bill provider updated');
  } catch (err) { next(err); }
};
