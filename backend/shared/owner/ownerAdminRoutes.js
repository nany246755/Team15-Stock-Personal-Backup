import { Router } from "express";
import { requirePricingActor } from "../auth/requirePricingActor.js";
import { pool } from "../database/database.js";
import {
  OwnerAdminError, listOwnerShops, listOwnerUsers, readOwnerSettings,
  saveOwnerBusinessName, updateExistingStaff
} from "./ownerAdminService.js";

// Shared cross-team administrative boundary. Hosted by Products locally to
// preserve the team's three-Lambda deployment; it can be moved independently.
export const ownerAdminRoutes = Router();

ownerAdminRoutes.use(requirePricingActor);
ownerAdminRoutes.use((_req, res, next) => {
  if (res.locals.pricingActor?.role !== "OWNER") {
    return res.status(403).json({ code: "OWNER_REQUIRED", message: "Owner access required." });
  }
  return next();
});

function ownerEndpoint(action) {
  return async (req, res) => {
    try {
      return res.json(await action(req, res.locals.pricingActor));
    } catch (error) {
      if (error instanceof OwnerAdminError) {
        return res.status(error.status).json({ code: error.code, message: error.message });
      }
      if (error.code === "23505") {
        return res.status(409).json({ code: "ACCESS_CONFLICT", message: "The staff assignment conflicts with an existing record." });
      }
      if (error.code === "23514" || error.code === "23503") {
        return res.status(409).json({ code: "INTEGRITY_CONFLICT", message: "The proposed access change violates a database rule." });
      }
      console.error("Owner administration request failed:", error);
      return res.status(503).json({ code: "OWNER_ADMIN_UNAVAILABLE", message: "Owner administration is temporarily unavailable." });
    }
  };
}

ownerAdminRoutes.get("/users", ownerEndpoint(() => listOwnerUsers(pool.query.bind(pool))));
ownerAdminRoutes.get("/shops", ownerEndpoint(() => listOwnerShops(pool.query.bind(pool))));
ownerAdminRoutes.get("/settings", ownerEndpoint(() => readOwnerSettings(pool.query.bind(pool))));
ownerAdminRoutes.patch("/users/:id", ownerEndpoint((req, actor) =>
  updateExistingStaff(pool, actor, req.params.id, req.body)));
ownerAdminRoutes.put("/settings/business-name", ownerEndpoint((req, actor) =>
  saveOwnerBusinessName(pool, actor, req.body)));

// User creation requires verified Cognito AdminCreateUser/invitation with a
// matching subject and a recovery strategy. Never create orphaned app_users.
ownerAdminRoutes.post("/users", (_req, res) => res.status(501).json({
  code: "COGNITO_PROVISIONING_PENDING",
  message: "Staff invitation requires the shared Cognito provisioning integration. No account was created."
}));
