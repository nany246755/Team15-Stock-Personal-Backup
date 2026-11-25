
import {
  updateOrderWorkflow,
  receiveOrderWorkflow,
} from "../services/purchase-order-workflow.service.js";

function checkOwner(req, res) {
  // Only trusted authentication middleware may set req.auth.
  if (!req.auth?.userId) {
    res.status(401).json({
      error: "Authentication required",
    });
    return false;
  }

  if (req.auth.role !== "OWNER") {
    res.status(403).json({
      error: "Owner access required",
    });
    return false;
  }

  return true;
}

function handleError(error, res, next) {
  if (error.statusCode) {
    return res.status(error.statusCode).json({
      error: error.message,
    });
  }

  return next(error);
}

export async function patchPurchaseOrder(
  req,
  res,
  next
) {
  if (!checkOwner(req, res)) return;

  try {
    const result = await updateOrderWorkflow(
      req.params.orderId,
      req.body,
      req.auth.userId
    );

    return res.status(200).json(result);
  } catch (error) {
    return handleError(error, res, next);
  }
}

export async function postPurchaseOrderReceiving(
  req,
  res,
  next
) {
  if (!checkOwner(req, res)) return;

  try {
    const result = await receiveOrderWorkflow(
      req.params.orderId,
      req.body,
      req.auth.userId
    );

    return res.status(200).json(result);
  } catch (error) {
    return handleError(error, res, next);
  }
}
