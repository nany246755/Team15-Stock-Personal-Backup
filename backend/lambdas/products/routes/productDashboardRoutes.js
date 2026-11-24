import { Router } from "express";
import { requirePricingActor, requirePricingRole } from "../../../shared/auth/requirePricingActor.js";
import { getProductDashboard } from "../controllers/productDashboardController.js";

export const productDashboardRoutes = Router();
productDashboardRoutes.use(requirePricingActor, requirePricingRole("OWNER", "PRODUCT_MANAGER"));

productDashboardRoutes.get("/summary", getProductDashboard);
