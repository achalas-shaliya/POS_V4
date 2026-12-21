import { Request, Response, NextFunction } from 'express';
import { NotificationType } from '../../generated/prisma/client';
import { sendSuccess } from '../../shared/utils/response';
import * as svc from './notifications.service';

export const getConfig = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    sendSuccess(res, await svc.getNotificationConfig(), 'WhatsApp configuration retrieved');
  } catch (err) { next(err); }
};

export const updateConfig = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    sendSuccess(res, await svc.updateNotificationConfig(req.body), 'WhatsApp configuration updated');
  } catch (err) { next(err); }
};

export const getStats = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const stats = await svc.getNotificationStats(
      typeof req.query.fromDate === 'string' ? req.query.fromDate : undefined,
      typeof req.query.toDate === 'string' ? req.query.toDate : undefined,
    );
    sendSuccess(res, stats, 'Notification statistics retrieved');
  } catch (err) { next(err); }
};

export const send = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const body = req.body as {
      recipientPhone: string;
      message: string;
      type?: string;
      referenceType?: string;
      referenceId?: string;
      templateName?: string;
      templateParameters?: string[];
    };
    const type = body.type && body.type in NotificationType
      ? body.type as NotificationType
      : NotificationType.TEST;
    sendSuccess(res, await svc.sendWhatsAppNotification({
      recipientPhone: body.recipientPhone,
      message: body.message,
      type,
      referenceType: body.referenceType,
      referenceId: body.referenceId,
      templateName: body.templateName,
      templateParameters: body.templateParameters,
    }), 'Notification sent');
  } catch (err) { next(err); }
};
