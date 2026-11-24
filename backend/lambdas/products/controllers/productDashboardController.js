import { respondDashboardRead } from "../../../shared/dashboard/dashboardHttp.js";
import { productDashboardSnapshot } from "../services/productDashboardService.js";

export function getProductDashboard(_req, res) {
  return respondDashboardRead(res, (query) => productDashboardSnapshot(query, res.locals.pricingActor));
}
