import { createPurchaseOrder, } from "../services/purchase-order.service.js";
import {
  getSupplierCatalog,
  getPurchaseOrderOverview,
} from "../services/purchase-order.service.js";

export async function getSuppliers(req, res, next) {
  try {
    const result = await getSupplierCatalog();

    return res.status(200).json(result);
  } catch (error) {
    next(error);
  }
}

export async function getPurchaseOrders(req, res, next) {
  try {
    const branchCode =
      req.query.branchCode ?? "CENTRAL_WAREHOUSE";

    if (
      typeof branchCode !== "string" ||
      !/^[A-Z0-9_]{1,80}$/.test(branchCode)
    ) {
      return res.status(400).json({
        error: "Invalid branchCode",
      });
    }

    const result = await getPurchaseOrderOverview(
      branchCode
    );

    return res.status(200).json(result);
  } catch (error) {
    next(error);
  }
}

export async function postPurchaseOrder(req, res, next) {
  try {
    // Populated only by trusted authentication middleware.
    const userId = req.auth?.userId;
    const role = req.auth?.role;

    if (!userId) {
      return res.status(401).json({
        error: "Authentication required",
      });
    }

    if (role !== "OWNER") {
      return res.status(403).json({
        error: "Owner access required",
      });
    }

    const result = await createPurchaseOrder(
      req.body,
      userId
    );

    return res.status(201).json(result);
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({
        error: error.message,
      });
    }

    next(error);
  }
}
