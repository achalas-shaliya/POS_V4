import { strict as assert } from 'node:assert';
import { after, test } from 'node:test';
import express from 'express';
import jwt from 'jsonwebtoken';
import { prisma } from '../src/config/database';
import { env } from '../src/config/env';
import { authenticate } from '../src/shared/middleware/authenticate';
import { authorize } from '../src/shared/middleware/authorize';
import { errorHandler } from '../src/shared/middleware/errorHandler';
import authRouter from '../src/modules/auth/auth.routes';

const cashierId = 'c03ae76b-ec8b-4717-9e9c-0092b5b0381c';
const developerId = 'c03ae76b-ec8b-4717-9e9c-0092b5b0381d';
let active = true;
let accountRole = 'DEVELOPER';

const originalUserFind = prisma.user.findUnique;
const originalPermissionList = prisma.permission.findMany;
const originalRoleList = prisma.role.findMany;
const originalRoleFind = prisma.role.findUnique;
Object.assign(prisma.user, { findUnique: async () => ({ isActive: active, role: { name: accountRole } }) });
Object.assign(prisma.permission, { findMany: async () => [{ name: 'sales:read' }, { name: 'users:update' }] });
Object.assign(prisma.role, { findMany: async () => [
  { id: developerId, name: 'DEVELOPER' },
  { id: cashierId, name: 'CASHIER' },
] });
Object.assign(prisma.role, { findUnique: async (args: { where: { id?: string; name?: string } }) => {
  if ('id' in args.where && args.where.id === cashierId) {
    return { id: cashierId, name: 'CASHIER', permissions: [{ permission: { name: 'sales:read' } }] };
  }
  if ('name' in args.where && args.where.name === 'DEVELOPER') {
    return { id: developerId, name: 'DEVELOPER' };
  }
  return null;
} });

after(async () => {
  Object.assign(prisma.user, { findUnique: originalUserFind });
  Object.assign(prisma.permission, { findMany: originalPermissionList });
  Object.assign(prisma.role, { findMany: originalRoleList, findUnique: originalRoleFind });
  await prisma.$disconnect();
});

test('Developer switching enforces the active role without changing identity', async () => {
  const app = express();
  app.use(express.json());
  app.use('/auth', authRouter);
  app.get('/write', authenticate, authorize('users:update'), (req, res) => res.json(req.user));
  app.get('/read', authenticate, authorize('sales:read'), (req, res) => res.json(req.user));
  app.use(errorHandler);
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const base = `http://127.0.0.1:${address.port}`;
  const token = (role: string) => jwt.sign({ sub: 'developer-user', email: 'dev@example.invalid', role, permissions: ['sales:read'] }, env.JWT_SECRET!);
  const headers = (role: string, activeRole?: string) => ({
    Authorization: `Bearer ${token(role)}`,
    ...(activeRole ? { 'x-active-role': activeRole } : {}),
  });

  try {
    assert.equal((await fetch(`${base}/write`, { headers: headers('DEVELOPER') })).status, 200);
    assert.equal((await fetch(`${base}/write`, { headers: headers('DEVELOPER', cashierId) })).status, 403);
    const read = await fetch(`${base}/read`, { headers: headers('DEVELOPER', cashierId) });
    assert.equal(read.status, 200);
    assert.deepEqual(await read.json(), {
      id: 'developer-user', email: 'dev@example.invalid', role: 'CASHIER',
      accountRole: 'DEVELOPER', permissions: ['sales:read'],
    });
    assert.equal((await fetch(`${base}/read`, { headers: headers('CASHIER', cashierId) })).status, 403);
    assert.equal((await fetch(`${base}/read`, { headers: headers('DEVELOPER', 'missing') })).status, 404);
    assert.equal((await fetch(`${base}/auth/me/role-options`, { headers: headers('DEVELOPER', cashierId) })).status, 200);
    assert.equal((await fetch(`${base}/auth/me/role-options`, { headers: headers('CASHIER') })).status, 403);

    const switchBack = await fetch(`${base}/auth/me/active-role`, {
      method: 'POST',
      headers: { ...headers('DEVELOPER', cashierId), 'Content-Type': 'application/json' },
      body: JSON.stringify({ roleId: null }),
    });
    assert.equal(switchBack.status, 200);
    assert.deepEqual((await switchBack.json()).data, { role: 'DEVELOPER', permissions: ['sales:read', 'users:update'] });

    active = false;
    assert.equal((await fetch(`${base}/write`, { headers: headers('DEVELOPER') })).status, 403);
    active = true;
    accountRole = 'CASHIER';
    assert.equal((await fetch(`${base}/write`, { headers: headers('DEVELOPER') })).status, 403);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
