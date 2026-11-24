import { Router } from "express";
import { requirePricingActor, requirePricingRole } from "../../../shared/auth/requirePricingActor.js";
import { respondDashboardRead } from "../../../shared/dashboard/dashboardHttp.js";
import { parseOwnerApprovalFilters, readOwnerApprovals } from "./ownerApprovalRead.js";

export const ownerApprovalRoutes = Router();
ownerApprovalRoutes.use(requirePricingActor, requirePricingRole("OWNER"));

ownerApprovalRoutes.get("/", (req, res) => {
  let filters;
  try {
    filters = parseOwnerApprovalFilters(req.query);
  } catch (error) {
    return res.status(400).json({ code: "INVALID_APPROVAL_FILTER", message: error.message });
  }
  return respondDashboardRead(res, (query) => readOwnerApprovals(query, filters));
});

// Reuse existing, fully validated pricing routes for details and decisions:
// GET   /api/repricing/batches/:id
// PATCH /api/repricing/batches/:id/approve
// PATCH /api/repricing/batches/:id/reject
// PATCH /api/repricing/batches/:id/apply
