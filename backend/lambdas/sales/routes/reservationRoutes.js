import { Router } from 'express';
import { requirePermission } from '../../../shared/auth/authenticate.js';

export function reservationRoutes(controller) {
  const router = Router();
  router.use(requirePermission('SALE_CHECKOUT'));
  router.post('/', controller.create);
  router.delete('/:id', controller.release);
  return router;
}
