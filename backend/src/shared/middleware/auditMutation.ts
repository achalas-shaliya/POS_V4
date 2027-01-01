import type { NextFunction, Request, Response } from 'express';
import { prisma } from '../../config/database';
import type { AuthenticatedRequest } from '../types';
import { notifyDataChanged } from '../realtime/realtime';

const MUTATION_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const SENSITIVE_KEYS = /password|token|secret|authorization|accessToken|refresh/i;

const redact = (value: unknown, depth = 0): unknown => {
  if (depth > 3 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.slice(0, 20).map((item) => redact(item, depth + 1));
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .filter(([key]) => !SENSITIVE_KEYS.test(key))
      .slice(0, 30)
      .map(([key, item]) => [key, redact(item, depth + 1)]),
  );
};

const actionFor = (method: string, path: string): { action: string; entityType: string } => {
  const parts = path.split('/').filter(Boolean);
  const apiIndex = parts.indexOf('api');
  const entityType = (parts[apiIndex + 2] || 'unknown').replace(/-/g, '_').toUpperCase();
  const verbs: Record<string, string> = { POST: 'CREATE', PUT: 'UPDATE', PATCH: 'UPDATE', DELETE: 'REMOVE' };
  return { action: `${verbs[method] || method}_${entityType}`, entityType };
};

export const auditMutation = (req: Request, res: Response, next: NextFunction): void => {
  if (!MUTATION_METHODS.has(req.method)) return next();

  res.on('finish', () => {
    const user = (req as AuthenticatedRequest).user;
    if (!user?.id || res.statusCode < 200 || res.statusCode >= 300) return;

    const { action, entityType } = actionFor(req.method, req.originalUrl);
    notifyDataChanged({
      module: entityType.toLowerCase(),
      action,
      changedAt: new Date().toISOString(),
    });
    const params = req.params as Record<string, string>;
    const entityId = Object.values(params).find((value) => typeof value === 'string' && value.length > 0);
    const forwarded = req.headers['x-forwarded-for'];

    void prisma.auditLog.create({
      data: {
        userId: user.id,
        action,
        entityType,
        entityId,
        method: req.method,
        path: req.originalUrl.slice(0, 255),
        statusCode: res.statusCode,
        ipAddress: typeof forwarded === 'string' ? forwarded.split(',')[0].trim().slice(0, 45) : req.ip?.slice(0, 45),
        userAgent: req.headers['user-agent']?.slice(0, 255),
        metadata: JSON.parse(JSON.stringify({
          query: redact(req.query),
          body: redact(req.body),
          activeRole: user.role,
        })),
      },
    }).catch((error) => {
      console.error('[audit] Failed to write mutation log:', error);
    });
  });

  next();
};
