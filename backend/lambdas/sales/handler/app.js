import express from 'express';
import { createAuthenticate } from '../../../shared/auth/authenticate.js';
import { withTransaction } from '../../../shared/database/transaction.js';
import { errorHandler, notFound } from '../../../shared/middleware/errorHandler.js';
import { requestId } from '../../../shared/middleware/requestId.js';
import { createCheckoutController } from '../controllers/checkoutController.js';
import { createReportController } from '../controllers/reportController.js';
import { createReservationController } from '../controllers/reservationController.js';
import { createReturnController } from '../controllers/returnController.js';
import { createSalesDashboardController } from '../controllers/salesDashboardController.js';
import { createSalesHistoryController } from '../controllers/salesHistoryController.js';
import * as reportRepository from '../repositories/reportRepository.js';
import * as reservationRepository from '../repositories/reservationRepository.js';
import * as returnRepository from '../repositories/returnRepository.js';
import * as saleRepository from '../repositories/saleRepository.js';
import * as salesDashboardRepository from '../repositories/salesDashboardRepository.js';
import * as stockRepository from '../repositories/stockRepository.js';
import { checkoutRoutes } from '../routes/checkoutRoutes.js';
import { reportRoutes } from '../routes/reportRoutes.js';
import { reservationRoutes } from '../routes/reservationRoutes.js';
import { returnRoutes } from '../routes/returnRoutes.js';
import { salesDashboardRoutes } from '../routes/salesDashboardRoutes.js';
import { salesHistoryRoutes } from '../routes/salesHistoryRoutes.js';
import { createCheckoutService } from '../services/checkoutService.js';
import { createReportService } from '../services/reportService.js';
import { createReservationService } from '../services/reservationService.js';
import { createReturnService } from '../services/returnService.js';
import { createSalesDashboardService } from '../services/salesDashboardService.js';
import { createSalesHistoryService } from '../services/salesHistoryService.js';

export function createSalesApp({ pool, verifyToken, timezone = 'Africa/Cairo', clock = () => new Date() }) {
  const transaction = (work) => withTransaction(pool, work);
  const reservations = createReservationService({ transaction, reservations: reservationRepository, stock: stockRepository });
  const checkout = createCheckoutService({ transaction, reservations: reservationRepository, stock: stockRepository, sales: saleRepository });
  const returns = createReturnService({ pool, transaction, returns: returnRepository, sales: saleRepository });
  const reports = createReportService({ pool, reports: reportRepository, timezone, clock });
  const history = createSalesHistoryService({ pool, sales: saleRepository });
  const dashboard = createSalesDashboardService({ pool, dashboard: salesDashboardRepository, timezone, clock });

  const app = express();
  app.disable('x-powered-by');
  app.use(requestId);
  app.use(createAuthenticate({ pool, verifyToken }));
  app.use(express.json());
  app.use('/api/sales/reservations', reservationRoutes(createReservationController(reservations)));
  app.use('/api/sales/checkout', checkoutRoutes(createCheckoutController(checkout)));
  app.use('/api/sales/returns', returnRoutes(createReturnController(returns)));
  app.use('/api/sales/reports', reportRoutes(createReportController(reports)));
  app.use('/api/dashboard', salesDashboardRoutes(createSalesDashboardController(dashboard)));
  // Last, because /:id would also match the addresses above.
  app.use('/api/sales', salesHistoryRoutes(createSalesHistoryController(history)));
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
