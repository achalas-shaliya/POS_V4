import { Router } from 'express';
import { authenticate } from '../../shared/middleware/authenticate';
import { authorize } from '../../shared/middleware/authorize';
import { validateRequest } from '../../shared/middleware/validateRequest';
import {
  loginSchema,
  refreshTokenSchema,
  activeRoleSchema,
  createUserSchema,
  updateUserSchema,
  changePasswordSchema,
  createRoleSchema,
  assignPermissionsSchema,
  createDeviceSchema,
  updateDeviceSchema,
  verifyTotpSchema,
} from './auth.schema';
import * as ctrl from './auth.controller';

const router = Router();

// ---------------------------------------------------------------------------
// Public auth endpoints
// ---------------------------------------------------------------------------
router.post('/login', validateRequest({ body: loginSchema }), ctrl.login);
router.post('/refresh', validateRequest({ body: refreshTokenSchema }), ctrl.refresh);

// ---------------------------------------------------------------------------
// Protected — current user
// ---------------------------------------------------------------------------
router.post('/logout', authenticate, ctrl.logout);
router.get('/me', authenticate, ctrl.getMe);
router.get('/me/role-options', authenticate, ctrl.getRoleOptions);
router.post('/me/active-role', authenticate, validateRequest({ body: activeRoleSchema }), ctrl.setActiveRole);
router.get('/me/totp', authenticate, ctrl.getTotpStatus);
router.post('/me/totp/setup', authenticate, ctrl.setupTotp);
router.post('/me/totp/confirm', authenticate, validateRequest({ body: verifyTotpSchema }), ctrl.confirmTotp);
router.post('/me/totp/approve-discount', authenticate, validateRequest({ body: verifyTotpSchema }), ctrl.approveDiscount);
router.patch(
  '/me/password',
  authenticate,
  validateRequest({ body: changePasswordSchema }),
  ctrl.changePassword,
);

// ---------------------------------------------------------------------------
// Admin — user management
// ---------------------------------------------------------------------------
router.post(
  '/users',
  authenticate,
  authorize('users:create'),
  validateRequest({ body: createUserSchema }),
  ctrl.createUser,
);
router.get('/users', authenticate, authorize('users:read'), ctrl.listUsers);
router.post('/users/:id/totp/reset', authenticate, ctrl.resetUserTotp);
router.put(
  '/users/:id',
  authenticate,
  authorize('users:update'),
  validateRequest({ body: updateUserSchema }),
  ctrl.updateUser,
);

// ---------------------------------------------------------------------------
// Admin — role & permission management
// ---------------------------------------------------------------------------
router.get('/roles', authenticate, authorize('roles:read'), ctrl.listRoles);
router.post(
  '/roles',
  authenticate,
  authorize('roles:create'),
  validateRequest({ body: createRoleSchema }),
  ctrl.createRole,
);
router.put(
  '/roles/:id/permissions',
  authenticate,
  authorize('roles:update'),
  validateRequest({ body: assignPermissionsSchema }),
  ctrl.assignPermissions,
);
router.get(
  '/permissions',
  authenticate,
  authorize('roles:read'),
  ctrl.listPermissions,
);

// ---------------------------------------------------------------------------
// Admin — device management
// ---------------------------------------------------------------------------
router.get('/devices', authenticate, authorize('users:read'), ctrl.listDevices);
router.post(
  '/devices',
  authenticate,
  authorize('users:update'),
  validateRequest({ body: createDeviceSchema }),
  ctrl.createDevice,
);
router.patch(
  '/devices/:id',
  authenticate,
  authorize('users:update'),
  validateRequest({ body: updateDeviceSchema }),
  ctrl.updateDevice,
);

export default router;
