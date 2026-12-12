import { Router } from 'express';
import { authenticate } from '../../shared/middleware/authenticate';
import { authorize } from '../../shared/middleware/authorize';
import * as ctrl from './notifications.controller';

const router = Router();

router.use(authenticate);
router.get('/config', authorize('inventory:manage'), ctrl.getConfig);
router.put('/config', authorize('inventory:manage'), ctrl.updateConfig);
router.get('/stats', authorize('reports:read'), ctrl.getStats);
router.post('/send', authorize('inventory:manage'), ctrl.send);

export default router;
