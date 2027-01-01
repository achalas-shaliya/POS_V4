import type { Server as HttpServer } from 'http';
import { Server as SocketIOServer } from 'socket.io';
import jwt from 'jsonwebtoken';
import { env } from '../../config/env';
import { prisma } from '../../config/database';
import type { JwtPayload } from '../types';

let io: SocketIOServer | null = null;

const normalizeOrigin = (value: string) => value.trim().toLowerCase().replace(/\/$/, '');
const isLocalDevOrigin = (origin: string) => {
  try {
    const url = new URL(origin);
    return url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  } catch {
    return false;
  }
};

export const initRealtime = (server: HttpServer, allowedOrigins: string[]) => {
  if (io) return;

  const allowed = new Set(allowedOrigins.map((origin) => normalizeOrigin(origin)));

  io = new SocketIOServer(server, {
    path: '/api/v1/socket.io',
    cors: {
      origin: (origin, callback) => {
        if (
          !origin ||
          allowed.has(normalizeOrigin(origin)) ||
          (env.NODE_ENV === 'development' && isLocalDevOrigin(origin))
        ) {
          callback(null, true);
          return;
        }

        callback(new Error(`CORS origin not allowed: ${origin}`));
      },
      credentials: true,
    },
  });

  io.use(async (socket, next) => {
    const token = socket.handshake.auth?.token;
    if (typeof token !== 'string' || !token) {
      next(new Error('Authentication required'));
      return;
    }

    try {
      const decoded = jwt.verify(token, env.JWT_SECRET!) as JwtPayload;
      const user = await prisma.user.findUnique({
        where: { id: decoded.sub },
        select: { isActive: true },
      });
      if (!user?.isActive) {
        next(new Error('Authentication required'));
        return;
      }
      socket.data.userId = decoded.sub;
      next();
    } catch {
      next(new Error('Authentication required'));
    }
  });

  io.on('connection', (socket) => {
    socket.emit('realtime:connected', { ok: true });
  });
};

export const notifyDataChanged = (payload: {
  module: string;
  action: string;
  changedAt: string;
}) => {
  io?.emit('data:changed', payload);
};

export const notifyRepairJobCreated = (payload: {
  repairId: string;
  jobNo: string;
  outletId: string;
}) => {
  if (!io) return;

  io.emit('repair:job-created', payload);
};

export const notifyRepairJobChanged = (payload: {
  repairId: string;
  jobNo: string;
  outletId: string;
  action:
    | 'UPDATED'
    | 'STATUS_CHANGED'
    | 'PART_ADDED'
    | 'PART_REMOVED'
    | 'PAYMENT_ADDED'
    | 'PAYMENT_VOIDED'
    | 'SETTLED';
}) => {
  if (!io) return;

  io.emit('repair:job-changed', payload);
};

export const shutdownRealtime = async () => {
  if (!io) return;

  await new Promise<void>((resolve) => {
    io!.close(() => resolve());
  });

  io = null;
};
