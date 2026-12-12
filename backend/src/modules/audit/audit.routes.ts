import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/database';
import { authenticate } from '../../shared/middleware/authenticate';
import { authorize } from '../../shared/middleware/authorize';
import { validateRequest } from '../../shared/middleware/validateRequest';

const router = Router();

const listAuditSchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(50),
  search: z.string().optional(),
  action: z.string().optional(),
  entityType: z.string().optional(),
  userId: z.string().uuid().optional(),
});

router.use(authenticate);

router.get('/', authorize('users:read'), validateRequest({ query: listAuditSchema }), async (req, res, next) => {
  try {
    const input = listAuditSchema.parse(req.query);
    const skip = (input.page - 1) * input.limit;
    const term = input.search?.trim();
    const where = {
      ...(input.action && { action: { contains: input.action } }),
      ...(input.entityType && { entityType: input.entityType }),
      ...(input.userId && { userId: input.userId }),
      ...(term && {
        OR: [
          { action: { contains: term } },
          { entityType: { contains: term } },
          { path: { contains: term } },
          { user: { OR: [{ fullName: { contains: term } }, { email: { contains: term } }] } },
        ],
      }),
    };
    const [data, total] = await prisma.$transaction([
      prisma.auditLog.findMany({
        where,
        skip,
        take: input.limit,
        include: { user: { select: { id: true, fullName: true, email: true, role: { select: { name: true } } } } },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.auditLog.count({ where }),
    ]);
    res.json({ success: true, message: 'Audit logs', data, meta: { total, page: input.page, limit: input.limit, totalPages: Math.ceil(total / input.limit) } });
  } catch (error) {
    next(error);
  }
});

export default router;
