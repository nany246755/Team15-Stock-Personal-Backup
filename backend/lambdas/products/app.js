import express from "express";
import productRoutes from "./routes/productRoutes.js";
import {
  pricingRulesRoutes, productPricingRoutes, repricingRoutes
} from "./pricing/pricingRoutes.js";
import { productDashboardRoutes } from "./routes/productDashboardRoutes.js";
import { ownerAdminRoutes } from "../../shared/owner/ownerAdminRoutes.js";
import { ownerApprovalRoutes } from "./pricing/ownerApprovalRoutes.js";

const app = express();

app.use(express.json());

app.get("/health", (req, res) => {
  res.status(200).json({
    service: "products",
    status: "ok",
    message: "Team 15 Products backend is running"
  });
});

app.use("/api/products", productRoutes);
app.use("/api/products", productPricingRoutes);
app.use("/api/pricing", pricingRulesRoutes);
app.use("/api/repricing", repricingRoutes);
app.use("/api/dashboard/products", productDashboardRoutes);
app.use("/api/owner/approvals", ownerApprovalRoutes);
app.use("/api/owner", ownerAdminRoutes);

export default app;
