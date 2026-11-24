import { Router } from 'express';
import { requirePermission } from '../../../shared/auth/authenticate.js';

export function checkoutRoutes(controller) {
  const router = Router();
  router.post('/', requirePermission('SALE_CHECKOUT'), controller.checkout);
  return router;
}
