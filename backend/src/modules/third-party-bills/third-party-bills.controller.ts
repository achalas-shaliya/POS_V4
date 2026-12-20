import { Request, Response, NextFunction } from 'express';
import type { AuthenticatedRequest } from '../../shared/types';
import { sendSuccess, sendCreated, sendPaginated } from '../../shared/utils/response';
import {
  createThirdPartyBillSchema,
  listThirdPartyBillsSchema,
  voidThirdPartyBillSchema,
  type CreateThirdPartyBillInput,
  type VoidThirdPartyBillInput,
} from './third-party-bills.schema';
import * as svc from './third-party-bills.service';

export const createThirdPartyBill = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const input = createThirdPartyBillSchema.parse(req.body);
    const bill = await svc.createThirdPartyBill(req.user!.id, input as CreateThirdPartyBillInput);
    sendCreated(res, bill, 'Third-party bill payment recorded');
  } catch (err) { next(err); }
};

export const listThirdPartyBills = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const input = listThirdPartyBillsSchema.parse(req.query);
    const result = await svc.listThirdPartyBills(input);
    sendPaginated(res, result.data, { total: result.total, page: result.page, limit: result.limit }, 'Third-party bills retrieved');
  } catch (err) { next(err); }
};

export const getThirdPartyBill = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const bill = await svc.getThirdPartyBill(req.params.id as string);
    sendSuccess(res, bill, 'Third-party bill retrieved');
  } catch (err) { next(err); }
};

export const voidThirdPartyBill = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const input = voidThirdPartyBillSchema.parse(req.body);
    const bill = await svc.voidThirdPartyBill(req.params.id as string, req.user!.id, input as VoidThirdPartyBillInput);
    sendSuccess(res, bill, 'Third-party bill voided');
  } catch (err) { next(err); }
};
