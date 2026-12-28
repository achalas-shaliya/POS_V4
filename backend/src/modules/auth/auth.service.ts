import bcrypt from "bcryptjs";
import jwt, { SignOptions } from "jsonwebtoken";
import { env } from "../../config/env";
import { prisma } from "../../config/database";
import {
  AppError,
  notFound,
  conflict,
  unauthorized,
} from "../../shared/middleware/errorHandler";
import { StatusCodes } from "http-status-codes";
import * as repo from "./auth.repository";
import * as OTPAuth from "otpauth";
import QRCode from "qrcode";
import crypto from "crypto";
import type {
  LoginInput,
  CreateUserInput,
  UpdateUserInput,
  ChangePasswordInput,
  VerifyTotpInput,
  CreateRoleInput,
  AssignPermissionsInput,
  CreateDeviceInput,
  UpdateDeviceInput,
} from "./auth.schema";

// ---------------------------------------------------------------------------
// JWT helpers
// ---------------------------------------------------------------------------
const SALT_ROUNDS = 12;

export interface JwtPayload {
  sub: string; // userId
  email: string;
  role: string;
  permissions: string[];
  iat?: number;
  exp?: number;
}

const signAccess = (payload: Omit<JwtPayload, "iat" | "exp">): string =>
  jwt.sign(payload, env.JWT_SECRET!, {
    expiresIn: env.JWT_EXPIRES_IN,
  } as SignOptions);

const signRefresh = (userId: string): string =>
  jwt.sign({ sub: userId }, env.JWT_REFRESH_SECRET!, {
    expiresIn: env.JWT_REFRESH_EXPIRES_IN,
  } as SignOptions);

const parseRefreshExpiry = (): Date => {
  const raw = env.JWT_REFRESH_EXPIRES_IN ?? "30d";
  const unit = raw.slice(-1);
  const value = parseInt(raw.slice(0, -1), 10);
  const ms: Record<string, number> = {
    s: 1000,
    m: 60_000,
    h: 3_600_000,
    d: 86_400_000,
  };
  return new Date(Date.now() + value * (ms[unit] ?? 86_400_000));
};

const extractPermissions = (
  user: NonNullable<Awaited<ReturnType<typeof repo.findUserWithPermissions>>>,
): string[] => user.role.permissions.map((rp) => rp.permission.name);

// ---------------------------------------------------------------------------
// Auth service
// ---------------------------------------------------------------------------

export const login = async (input: LoginInput) => {
  const user = await repo.findUserWithPermissions(input.email);

  if (!user || !user.isActive) {
    throw new AppError("Invalid email or password", StatusCodes.UNAUTHORIZED);
  }

  const valid = await bcrypt.compare(input.password, user.passwordHash);
  if (!valid) {
    throw new AppError("Invalid email or password", StatusCodes.UNAUTHORIZED);
  }

  const permissions = user.role.name === 'DEVELOPER'
    ? (await prisma.permission.findMany({ select: { name: true } })).map((item) => item.name)
    : extractPermissions(user);

  let device: Awaited<ReturnType<typeof repo.findDeviceByPublicId>> | null = null;
  if (input.deviceId) {
    const existingDevice = await repo.findDeviceByPublicId(input.deviceId);
    if (existingDevice) {
      device = await repo.touchDeviceByPublicId(input.deviceId);
    }
  }

  const accessToken = signAccess({
    sub: user.id,
    email: user.email,
    role: user.role.name,
    permissions,
  });
  const refreshToken = signRefresh(user.id);

  if (device) {
    await repo.createRefreshTokenForDevice(user.id, device.id, refreshToken, parseRefreshExpiry());
  } else {
    await repo.createRefreshToken(user.id, refreshToken, parseRefreshExpiry());
  }

  return {
    accessToken,
    refreshToken,
    user: {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role.name,
      accountRole: user.role.name,
      permissions,
      defaultOutletId: device?.defaultOutlet?.id ?? null,
      defaultOutlet: device?.defaultOutlet
        ? { id: device.defaultOutlet.id, name: device.defaultOutlet.name }
        : null,
    },
  };
};

export const refreshTokens = async (token: string) => {
  // Verify the refresh token is structurally valid
  let decoded: { sub: string };
  try {
    decoded = jwt.verify(token, env.JWT_REFRESH_SECRET!) as { sub: string };
  } catch {
    throw unauthorized("Invalid or expired refresh token");
  }

  // Check it exists and hasn't been revoked
  const stored = await repo.findRefreshToken(token);
  if (!stored || stored.revokedAt || stored.expiresAt < new Date()) {
    throw unauthorized("Refresh token has been revoked or expired");
  }

  if (stored.userId !== decoded.sub) {
    throw unauthorized("Token mismatch");
  }

  // Revoke old token (rotation)
  await repo.revokeRefreshToken(token);

  const user = stored.user;
  const permissions = user.role.permissions.map((rp) => rp.permission.name);

  const accessToken = signAccess({
    sub: user.id,
    email: user.email,
    role: user.role.name,
    permissions,
  });
  const newRefreshToken = signRefresh(user.id);
  await repo.createRefreshToken(user.id, newRefreshToken, parseRefreshExpiry());

  return { accessToken, refreshToken: newRefreshToken };
};

export const logout = async (userId: string) => {
  await repo.revokeAllUserRefreshTokens(userId);
};

export const getMe = async (userId: string, active: { role: string; permissions: string[]; accountRole?: string }) => {
  const user = await repo.findUserById(userId);
  if (!user) throw notFound("User");

  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    phone: user.phone,
    role: active.accountRole === 'DEVELOPER' ? active.role : user.role.name,
    accountRole: user.role.name,
    permissions: active.accountRole === 'DEVELOPER' ? active.permissions : extractPermissions(user),
    isActive: user.isActive,
    createdAt: user.createdAt,
  };
};

// ---------------------------------------------------------------------------
// User management service
// ---------------------------------------------------------------------------

export const createUser = async (input: CreateUserInput) => {
  const existing = await repo.findUserByEmail(input.email);
  if (existing) throw conflict("Email already in use");

  const passwordHash = await bcrypt.hash(input.password, SALT_ROUNDS);
  const user = await repo.createUser({ ...input, passwordHash });
  return sanitizeUser(user);
};

export const updateUser = async (id: string, input: UpdateUserInput) => {
  const existing = await repo.findUserById(id);
  if (!existing) throw notFound("User");

  if (input.email && input.email !== existing.email) {
    const emailTaken = await repo.findUserByEmail(input.email);
    if (emailTaken) throw conflict("Email already in use");
  }

  const updated = await repo.updateUser(id, input);
  return sanitizeUser(updated);
};

export const changePassword = async (
  userId: string,
  input: ChangePasswordInput,
) => {
  const user = await repo.findUserById(userId);
  if (!user) throw notFound("User");

  const valid = await bcrypt.compare(input.currentPassword, user.passwordHash);
  if (!valid)
    throw new AppError(
      "Current password is incorrect",
      StatusCodes.BAD_REQUEST,
    );

  const passwordHash = await bcrypt.hash(input.newPassword, SALT_ROUNDS);
  await repo.updateUserPassword(userId, passwordHash);
  // Revoke all refresh tokens to force re-login on all devices
  await repo.revokeAllUserRefreshTokens(userId);
};

const buildTotp = (secret: string, email: string) => new OTPAuth.TOTP({
  issuer: 'POS Console',
  label: email,
  algorithm: 'SHA1',
  digits: 6,
  period: 30,
  secret: OTPAuth.Secret.fromBase32(secret),
});

export const setupTotp = async (userId: string, activeRole: string) => {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, role: { select: { name: true } }, totpEnabled: true },
  });
  if (!user) throw notFound('User');
  if (!['SUPER_ADMIN', 'MANAGER', 'DEVELOPER'].includes(user.role.name) ||
      !['SUPER_ADMIN', 'MANAGER', 'DEVELOPER'].includes(activeRole)) {
    throw new AppError('Only admins, managers and developers can set up discount approval', StatusCodes.FORBIDDEN);
  }

  const secret = new OTPAuth.Secret({ size: 20 }).base32;
  await prisma.user.update({
    where: { id: userId },
    data: { totpSecret: secret, totpEnabled: false, totpEnrolledAt: null },
  });

  const totp = buildTotp(secret, user.email);
  const qrCode = await QRCode.toDataURL(totp.toString());
  return { qrCode, secret, enabled: false };
};

export const confirmTotp = async (userId: string, code: string, activeRole: string) => {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true, totpSecret: true, role: { select: { name: true } } },
  });
  if (!user?.totpSecret) throw new AppError('Authenticator setup is not in progress', StatusCodes.BAD_REQUEST);
  if (!['SUPER_ADMIN', 'MANAGER', 'DEVELOPER'].includes(user.role.name) ||
      !['SUPER_ADMIN', 'MANAGER', 'DEVELOPER'].includes(activeRole)) {
    throw new AppError('Only admins, managers and developers can set up discount approval', StatusCodes.FORBIDDEN);
  }

  const totp = buildTotp(user.totpSecret, user.email);
  const valid = totp.validate({ token: code, window: 1 }) !== null;
  if (!valid) throw new AppError('Invalid authenticator code', StatusCodes.UNAUTHORIZED);

  await prisma.user.update({
    where: { id: userId },
    data: { totpEnabled: true, totpEnrolledAt: new Date() },
  });
  return { enabled: true };
};

export const getTotpStatus = async (userId: string) => {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { totpEnabled: true, totpEnrolledAt: true },
  });
  if (!user) throw notFound('User');
  return { enabled: user.totpEnabled, enrolledAt: user.totpEnrolledAt };
};

export const resetUserTotp = async (userId: string) => {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, role: { select: { name: true } } },
  });
  if (!user) throw notFound('User');
  if (!['SUPER_ADMIN', 'MANAGER', 'DEVELOPER'].includes(user.role.name)) {
    throw new AppError('Authenticator reset is only available for elevated accounts', StatusCodes.FORBIDDEN);
  }

  await prisma.user.update({
    where: { id: userId },
    data: { totpSecret: null, totpEnabled: false, totpEnrolledAt: null },
  });
  return { enabled: false, enrolledAt: null };
};

export const createDiscountApproval = async (userId: string, input: VerifyTotpInput) => {
  const approvers = await prisma.user.findMany({
    where: {
      isActive: true,
      totpEnabled: true,
      totpSecret: { not: null },
      role: { name: { in: ['SUPER_ADMIN', 'MANAGER', 'DEVELOPER'] } },
    },
    select: { id: true, email: true, totpSecret: true },
  });
  if (approvers.length === 0) {
    throw new AppError('No Manager, Admin or Developer has enabled Google Authenticator', StatusCodes.BAD_REQUEST);
  }

  let approver: (typeof approvers)[number] | null = null;
  for (const candidate of approvers) {
    if (!candidate.totpSecret) continue;
    const totp = buildTotp(candidate.totpSecret, candidate.email);
    if (totp.validate({ token: input.code, window: 1 }) !== null) {
      approver = candidate;
      break;
    }
  }
  if (!approver) {
    throw new AppError('Invalid authenticator code', StatusCodes.UNAUTHORIZED);
  }

  const nonce = crypto.randomBytes(16).toString('hex');
  const jwtSecret = env.JWT_SECRET;
  if (!jwtSecret) throw new AppError('JWT secret is not configured', StatusCodes.INTERNAL_SERVER_ERROR);
  const approvalToken = jwt.sign(
    { purpose: input.purpose, approverId: approver.id, nonce },
    jwtSecret,
    { expiresIn: '5m' },
  );
  return { approvalToken, expiresInSeconds: 300 };
};

export const listUsers = async (
  skip: number,
  take: number,
  search?: string,
) => {
  const [users, total] = await repo.listUsers(skip, take, search);
  return { data: users.map(sanitizeUser), total };
};

// ---------------------------------------------------------------------------
// Role management service
// ---------------------------------------------------------------------------

export const listRoles = () => repo.findAllRoles();

export const listRoleOptions = () => prisma.role.findMany({
  select: { id: true, name: true },
  orderBy: { name: 'asc' },
});

export const getActiveRole = async (roleId: string | null) => {
  const role = roleId ? await repo.findRoleById(roleId) : null;
  if (!roleId || role?.name === 'DEVELOPER') {
    const permissions = await prisma.permission.findMany({ select: { name: true } });
    return { role: 'DEVELOPER', permissions: permissions.map((permission) => permission.name) };
  }
  if (!role) throw notFound('Role');
  return { role: role.name, permissions: role.permissions.map((item) => item.permission.name) };
};

export const createRole = async (input: CreateRoleInput) => {
  const existing = await repo.findRoleByName(input.name);
  if (existing) throw conflict(`Role "${input.name}" already exists`);
  return repo.createRole(input);
};

export const assignPermissions = async (
  roleId: string,
  input: AssignPermissionsInput,
) => {
  const role = await repo.findRoleById(roleId);
  if (!role) throw notFound("Role");
  if (role.name === 'DEVELOPER') {
    throw new AppError('Developer always has all permissions', StatusCodes.BAD_REQUEST);
  }

  const found = await repo.findPermissionsByIds(input.permissionIds);
  if (found.length !== input.permissionIds.length) {
    throw new AppError(
      "One or more permission IDs are invalid",
      StatusCodes.BAD_REQUEST,
    );
  }

  await repo.assignPermissionsToRole(roleId, input.permissionIds);
  return repo.findRoleById(roleId);
};

export const listPermissions = () => repo.findAllPermissions();

// ---------------------------------------------------------------------------
// Device management service
// ---------------------------------------------------------------------------

export const listDevices = async (skip: number, take: number, search?: string) => {
  const [data, total] = await repo.listDevices(skip, take, search);
  return { data, total };
};

export const createDevice = async (input: CreateDeviceInput, userId: string) => {
  const existing = await repo.findDeviceByPublicId(input.deviceId);
  if (existing) throw conflict('Device already exists');

  if (input.defaultOutletId) {
    const outlet = await prisma.outlet.findUnique({ where: { id: input.defaultOutletId } });
    if (!outlet) throw notFound('Outlet');
  }

  return repo.createDevice({
    deviceId: input.deviceId,
    label: input.label,
    platform: input.platform,
    defaultOutletId: input.defaultOutletId,
    isAllowed: input.isAllowed,
    isActive: input.isActive,
    createdById: userId,
  });
};

export const updateDevice = async (id: string, input: UpdateDeviceInput) => {
  const existing = await repo.findDeviceById(id);
  if (!existing) throw notFound('Device');

  if (input.defaultOutletId !== undefined && input.defaultOutletId !== null) {
    const outlet = await prisma.outlet.findUnique({ where: { id: input.defaultOutletId } });
    if (!outlet) throw notFound('Outlet');
  }

  const updated = await repo.updateDevice(id, input);

  if (input.isAllowed === false || input.isActive === false) {
    await prisma.refreshToken.updateMany({
      where: { deviceId: id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  return updated;
};

// ---------------------------------------------------------------------------
// Private helper — strip passwordHash from response
// ---------------------------------------------------------------------------
const sanitizeUser = <T extends { passwordHash: string; totpSecret: string | null }>(
  user: T,
): Omit<T, "passwordHash" | "totpSecret"> => {
  const { passwordHash, totpSecret, ...safe } = user;
  return safe;
};
