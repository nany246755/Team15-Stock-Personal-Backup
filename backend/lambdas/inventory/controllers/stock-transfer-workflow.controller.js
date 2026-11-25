import { createTransferWorkflow, reviewTransferWorkflow, dispatchTransferWorkflow, receiveTransferWorkflow, completeTransferWorkflow, } from "../services/stock-transfer-workflow.service.js";

function authorizeOwner(req, res) {
  // req.auth must come from trusted Cognito middleware.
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

function respondWithError(error, res, next) {
  if (error.statusCode) {
    return res.status(error.statusCode).json({
      error: error.message,
    });
  }

  return next(error);
}

export async function postStockTransfer(
  req,
  res,
  next
) {
  if (!authorizeOwner(req, res)) return;

  try {
    const result = await createTransferWorkflow(
      req.body,
      req.auth.userId
    );

    return res.status(201).json(result);
  } catch (error) {
    return respondWithError(error, res, next);
  }
}

export async function patchStockTransferReview(
  req,
  res,
  next
) {
  if (!authorizeOwner(req, res)) return;

  try {
    const result = await reviewTransferWorkflow(
      req.params.transferId,
      req.body,
      req.auth.userId
    );

    return res.status(200).json(result);
  } catch (error) {
    return respondWithError(error, res, next);
  }
}

export async function postTransferDispatch(
  req,
  res,
  next
) {
  if (!authorizeOwner(req, res)) return;

  try {
    const result = await dispatchTransferWorkflow(
      req.params.transferId,
      req.auth.userId
    );

    return res.status(200).json(result);
  } catch (error) {
    return respondWithError(error, res, next);
  }
}

export async function postTransferReceipt(
  req,
  res,
  next
) {
  if (!authorizeOwner(req, res)) return;

  try {
    const result = await receiveTransferWorkflow(
      req.params.transferId,
      req.body,
      req.auth.userId
    );

    return res.status(200).json(result);
  } catch (error) {
    return respondWithError(error, res, next);
  }
}

export async function postTransferCompletion(
  req,
  res,
  next
) {
  if (!authorizeOwner(req, res)) return;

  try {
    const result = await completeTransferWorkflow(
      req.params.transferId,
      req.auth.userId
    );

    return res.status(200).json(result);
  } catch (error) {
    return respondWithError(error, res, next);
  }
}
