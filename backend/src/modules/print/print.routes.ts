import { Router } from 'express';
import { authenticate } from '../../shared/middleware/authenticate';
import { authorize } from '../../shared/middleware/authorize';
import * as ctrl from './print.controller';

const router = Router();
router.use(authenticate);
router.get('/', authorize('sales:read'), ctrl.listPrintJobs);
router.post('/:id/printed', authorize('sales:read'), ctrl.markPrinted);
router.post('/:id/cancel', authorize('sales:manage'), ctrl.cancelPrintJob);

export default router;
