import { Request, Response, NextFunction } from 'express';
import type { AuthenticatedRequest } from '../../shared/types';
import { sendSuccess } from '../../shared/utils/response';
import * as service from './print.service';

export const listPrintJobs = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const status = req.query.status;
    sendSuccess(res, await service.listPrintJobs(status === 'PRINTED' || status === 'CANCELLED' ? status : 'PENDING'), 'Print jobs retrieved');
  } catch (err) { next(err); }
};

export const markPrinted = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    sendSuccess(res, await service.markPrintJobPrinted(req.params.id as string, req.user!.id), 'Print job marked printed');
  } catch (err) { next(err); }
};

export const cancelPrintJob = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    sendSuccess(res, await service.cancelPrintJob(req.params.id as string), 'Print job cancelled');
  } catch (err) { next(err); }
};
