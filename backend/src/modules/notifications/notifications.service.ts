import { NotificationStatus, NotificationType, Prisma } from '../../generated/prisma/client';
import { prisma } from '../../config/database';
import { AppError } from '../../shared/middleware/errorHandler';

export type NotificationConfigInput = {
  isEnabled: boolean;
  provider: string;
  phoneNumberId?: string;
  businessAccountId?: string;
  accessToken?: string;
  templateLanguage?: string;
};

const normalizePhone = (phone: string) => phone.replace(/[^0-9+]/g, '').replace('+', '');

export const getNotificationConfig = async () => {
  const setting = await prisma.notificationSetting.findUnique({ where: { id: 'whatsapp' } });
  if (!setting) {
    return {
      isEnabled: false,
      provider: 'META_CLOUD',
      phoneNumberId: null,
      businessAccountId: null,
      accessTokenConfigured: false,
      templateLanguage: 'en',
    };
  }
  return {
    isEnabled: setting.isEnabled,
    provider: setting.provider,
    phoneNumberId: setting.phoneNumberId,
    businessAccountId: setting.businessAccountId,
    accessTokenConfigured: !!setting.accessToken,
    templateLanguage: setting.templateLanguage,
  };
};

export const updateNotificationConfig = async (input: NotificationConfigInput) => {
  const setting = await prisma.notificationSetting.upsert({
    where: { id: 'whatsapp' },
    create: {
      id: 'whatsapp',
      isEnabled: input.isEnabled,
      provider: input.provider || 'META_CLOUD',
      phoneNumberId: input.phoneNumberId?.trim() || null,
      businessAccountId: input.businessAccountId?.trim() || null,
      accessToken: input.accessToken?.trim() || null,
      templateLanguage: input.templateLanguage?.trim() || 'en',
    },
    update: {
      isEnabled: input.isEnabled,
      provider: input.provider || 'META_CLOUD',
      phoneNumberId: input.phoneNumberId?.trim() || null,
      businessAccountId: input.businessAccountId?.trim() || null,
      ...(input.accessToken?.trim() ? { accessToken: input.accessToken.trim() } : {}),
      templateLanguage: input.templateLanguage?.trim() || 'en',
    },
  });
  return {
    isEnabled: setting.isEnabled,
    provider: setting.provider,
    phoneNumberId: setting.phoneNumberId,
    businessAccountId: setting.businessAccountId,
    accessTokenConfigured: !!setting.accessToken,
    templateLanguage: setting.templateLanguage,
  };
};

export const getNotificationStats = async (fromDate?: string, toDate?: string) => {
  const where: Prisma.NotificationLogWhereInput = {};
  if (fromDate || toDate) {
    where.createdAt = {
      ...(fromDate ? { gte: new Date(fromDate) } : {}),
      ...(toDate ? { lte: new Date(toDate) } : {}),
    };
  }

  const [total, sent, failed, byType] = await Promise.all([
    prisma.notificationLog.count({ where }),
    prisma.notificationLog.count({ where: { ...where, status: NotificationStatus.SENT } }),
    prisma.notificationLog.count({ where: { ...where, status: NotificationStatus.FAILED } }),
    prisma.notificationLog.groupBy({
      by: ['type'],
      where,
      _count: { _all: true },
    }),
  ]);

  return {
    total,
    sent,
    failed,
    byType: byType.map((row) => ({ type: row.type, count: row._count._all })),
  };
};

export const sendWhatsAppNotification = async (input: {
  recipientPhone: string;
  message: string;
  type: NotificationType;
  referenceType?: string;
  referenceId?: string;
  templateName?: string;
  templateParameters?: string[];
}) => {
  const setting = await prisma.notificationSetting.findUnique({ where: { id: 'whatsapp' } });
  if (!setting?.isEnabled) throw new AppError('WhatsApp notifications are disabled', 400);
  if (!setting.phoneNumberId || !setting.accessToken) {
    throw new AppError('WhatsApp provider credentials are not configured', 400);
  }

  const recipientPhone = normalizePhone(input.recipientPhone);
  if (!recipientPhone) throw new AppError('A valid recipient phone number is required', 400);

  const log = await prisma.notificationLog.create({
    data: {
      type: input.type,
      status: NotificationStatus.QUEUE,
      recipientPhone,
      message: input.message,
      referenceType: input.referenceType,
      referenceId: input.referenceId,
    },
  });

  try {
    const templateName = input.templateName?.trim();
    const templateParameters = input.templateParameters?.filter((parameter) => parameter.trim().length > 0) ?? [];
    const payloadBody = templateName
      ? {
          messaging_product: 'whatsapp',
          to: recipientPhone,
          type: 'template',
          template: {
            name: templateName,
            language: { code: setting.templateLanguage || 'en' },
            components: templateParameters.length
              ? [{
                  type: 'body',
                  parameters: templateParameters.map((parameter) => ({
                    type: 'text',
                    text: parameter,
                  })),
                }]
              : undefined,
          },
        }
      : {
          messaging_product: 'whatsapp',
          to: recipientPhone,
          type: 'text',
          text: { body: input.message },
        };

    const response = await fetch(`https://graph.facebook.com/v21.0/${setting.phoneNumberId}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${setting.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payloadBody),
    });

    const payload = await response.json() as {
      messages?: { id?: string }[];
      error?: { message?: string; code?: number; error_subcode?: number };
    };
    if (!response.ok) {
      const providerCode = payload.error?.code ? ` (Meta code ${payload.error.code}${payload.error.error_subcode ? `, subcode ${payload.error.error_subcode}` : ''})` : '';
      throw new Error(`${payload.error?.message || `WhatsApp API returned ${response.status}`}${providerCode}`);
    }

    const providerMessageId = payload.messages?.[0]?.id ?? null;
    return prisma.notificationLog.update({
      where: { id: log.id },
      data: { status: NotificationStatus.SENT, providerMessageId, sentAt: new Date(), error: null },
    });
  } catch (err) {
    const error = err instanceof Error ? err.message : 'WhatsApp send failed';
    await prisma.notificationLog.update({
      where: { id: log.id },
      data: { status: NotificationStatus.FAILED, error },
    });
    throw new AppError(error, 502);
  }
};
