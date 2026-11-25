import { Router } from 'express';
import { requirePermission } from '../../../shared/auth/authenticate.js';

// Only a cashier with an open shop gets an answer: the service checks the shop.
export function salesDashboardRoutes(controller) {
  const router = Router();
  router.get('/cashier', requirePermission('SALE_CHECKOUT'), controller.cashier);
  return router;
}
