import { Router } from 'express';
import { requirePermission } from '../../../shared/auth/authenticate.js';

export function returnRoutes(controller) {
  const router = Router();
  router.use(requirePermission('RETURN_REQUEST'));
  router.post('/', controller.request);
  router.get('/', controller.list);
  router.get('/:id', controller.get);
  return router;
}
