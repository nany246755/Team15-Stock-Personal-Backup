import { readProductDashboard } from "../repositories/productDashboardRepository.js";

// Service boundary for expanding product-specific dashboard policies.
export function productDashboardSnapshot(query, actor) {
  return readProductDashboard(query, actor);
}
