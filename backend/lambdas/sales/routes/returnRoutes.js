import { Router } from 'express';
import { requireOwner, requirePermission } from '../../../shared/auth/authenticate.js';

export function returnRoutes(controller) {
  const router = Router();
  router.use(requirePermission('RETURN_REQUEST'));
  router.post('/', controller.request);
  router.get('/', controller.list);
  router.get('/:id', controller.get);
  // Only the Owner decides. A cashier can never approve a refund.
  router.post('/:id/approve', requireOwner, controller.approve);
  router.post('/:id/reject', requireOwner, controller.reject);
  return router;
}
