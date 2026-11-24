import { Router } from 'express';
import { requirePermission } from '../../../shared/auth/authenticate.js';

// shortcut: cashiers have no own permission for history, so it follows SALE_CHECKOUT until the team adds one.
export function salesHistoryRoutes(controller) {
  const router = Router();
  router.get('/', requirePermission('SALE_CHECKOUT'), controller.list);
  router.get('/:id', requirePermission('SALE_CHECKOUT'), controller.get);
  return router;
}
