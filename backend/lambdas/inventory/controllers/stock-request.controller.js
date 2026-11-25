
import {
  getShopRequestHistory,
  submitShopRequest,
} from "../services/stock-request.service.js";

export async function getStockRequests(req, res, next) {
  try {
    // Requires verified authentication middleware.
    const requesterId = req.auth?.userId;

    if (!requesterId) {
      return res.status(401).json({
        error: "Authentication required",
      });
    }

    const shopCode = req.query.shopCode;

    if (typeof shopCode !== "string") {
      return res.status(400).json({
        error: "shopCode is required",
      });
    }

    const result = await getShopRequestHistory(shopCode);
    return res.status(200).json(result);
  } catch (error) {
    next(error);
  }
}

export async function createStockRequest(req, res, next) {
  try {
    // Must be populated by trusted authentication middleware,
    // not supplied directly by the frontend.
    const requesterId = req.auth?.userId;

    if (!requesterId) {
      return res.status(401).json({
        error: "Authentication required",
      });
    }

    const result = await submitShopRequest(
      req.body,
      requesterId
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
