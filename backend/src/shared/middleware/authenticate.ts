import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../../config/env';
import { unauthorized, forbidden, notFound } from './errorHandler';
import { prisma } from '../../config/database';
import type { AuthenticatedRequest, JwtPayload } from '../types';

/**
 * Authenticate middleware — validates Bearer JWT and attaches decoded payload to req.user.
 */
export const authenticate = async (
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> => {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    return next(unauthorized('No token provided'));
  }

  const token = header.slice(7);

  let decoded: JwtPayload;
  try {
    decoded = jwt.verify(token, env.JWT_SECRET!) as JwtPayload;
  } catch {
    return next(unauthorized('Invalid or expired access token'));
  }

  try {
    const activeRoleId = req.header('x-active-role');
    let role = decoded.role;
    let permissions = decoded.permissions;
    if (decoded.role === 'DEVELOPER' || activeRoleId) {
      const account = await prisma.user.findUnique({
        where: { id: decoded.sub },
        select: { isActive: true, role: { select: { name: true } } },
      });
      if (!account?.isActive || account.role.name !== 'DEVELOPER' || decoded.role !== 'DEVELOPER') {
        return next(forbidden('Only active Developer accounts can switch roles'));
      }
      if (activeRoleId) {
        const selected = await prisma.role.findUnique({
          where: { id: activeRoleId },
          include: { permissions: { include: { permission: true } } },
        });
        if (!selected) return next(notFound('Role'));
        role = selected.name;
        if (role !== 'DEVELOPER') {
          permissions = selected.permissions.map((item) => item.permission.name);
        }
      }
      if (role === 'DEVELOPER') {
        permissions = (await prisma.permission.findMany({ select: { name: true } })).map((item) => item.name);
      }
    }
    (req as AuthenticatedRequest).user = {
      id: decoded.sub,
      email: decoded.email,
      role,
      accountRole: decoded.role,
      permissions,
    };
    next();
  } catch (error) {
    next(error);
  }
};
