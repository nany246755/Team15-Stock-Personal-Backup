import { Router } from 'express';
import { requirePermission } from '../../../shared/auth/authenticate.js';

// Read only. A cashier sees product names, barcodes, selling prices and their shop's stock.
export function productListRoutes(controller) {
  const router = Router();
  router.get('/', requirePermission('SALE_CHECKOUT'), controller.list);
  router.get('/barcode/:barcode', requirePermission('SALE_CHECKOUT'), controller.byBarcode);
  return router;
}
