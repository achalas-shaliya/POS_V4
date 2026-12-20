import { Router } from 'express';
import { authenticate } from '../../shared/middleware/authenticate';
import { authorize } from '../../shared/middleware/authorize';
import { validateRequest } from '../../shared/middleware/validateRequest';
import {
  createThirdPartyBillSchema,
  listThirdPartyBillsSchema,
  thirdPartyBillIdSchema,
  voidThirdPartyBillSchema,
} from './third-party-bills.schema';
import * as ctrl from './third-party-bills.controller';
import { createProviderSchema, updateProviderSchema } from './third-party-bill-provider.schema';
import * as providerCtrl from './third-party-bill-provider.controller';

const router = Router();
router.use(authenticate);

router.get('/providers', authorize('sales:read'), providerCtrl.listProviders);
router.post('/providers', authorize('sales:manage'), validateRequest({ body: createProviderSchema }), providerCtrl.createProvider);
router.patch('/providers/:id', authorize('sales:manage'), validateRequest({ body: updateProviderSchema }), providerCtrl.updateProvider);
router.post('/', authorize('sales:create'), validateRequest({ body: createThirdPartyBillSchema }), ctrl.createThirdPartyBill);
router.get('/', authorize('sales:read'), validateRequest({ query: listThirdPartyBillsSchema }), ctrl.listThirdPartyBills);
router.get('/:id', authorize('sales:read'), validateRequest({ params: thirdPartyBillIdSchema }), ctrl.getThirdPartyBill);
router.post('/:id/void', authorize('sales:manage'), validateRequest({ params: thirdPartyBillIdSchema, body: voidThirdPartyBillSchema }), ctrl.voidThirdPartyBill);

export default router;
