
import {
  insertStockCount,
  reviewStockCount,
} from "../repositories/stock-count-workflow.repository.js";

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function badRequest(message) {
  const error = new Error(message);
  error.statusCode = 400;
  throw error;
}

export function validateStockCountInput(input) {
  if (
    !input ||
    typeof input !== "object" ||
    Array.isArray(input)
  ) {
    badRequest("Invalid stock count body");
  }

  const {
    branchCode,
    productId,
    countedQty,
    reason,
  } = input;

  if (
    typeof branchCode !== "string" ||
    !/^[A-Z0-9_-]{1,80}$/.test(branchCode)
  ) {
    badRequest("Invalid branch code");
  }

  if (
    typeof productId !== "string" ||
    !UUID.test(productId)
  ) {
    badRequest("Invalid product ID");
  }

  if (
    !Number.isSafeInteger(countedQty) ||
    countedQty < 0 ||
    countedQty > 1000000
  ) {
    badRequest("Invalid counted quantity");
  }

  if (
    reason !== undefined &&
    reason !== null &&
    (
      typeof reason !== "string" ||
      reason.length > 500
    )
  ) {
    badRequest("Invalid count reason");
  }

  return {
    branchCode,
    productId: productId.toLowerCase(),
    countedQty,
    reason:
      typeof reason === "string"
        ? reason.trim()
        : "",
  };
}

export function validateStockCountReview(
  countId,
  input
) {
  if (
    typeof countId !== "string" ||
    !UUID.test(countId)
  ) {
    badRequest("Invalid stock count ID");
  }

  if (
    !input ||
    typeof input !== "object" ||
    Array.isArray(input) ||
    !["approve", "reject"].includes(input.action)
  ) {
    badRequest("Invalid review action");
  }

  if (
    input.reviewNote !== undefined &&
    (
      typeof input.reviewNote !== "string" ||
      input.reviewNote.length > 500
    )
  ) {
    badRequest("Invalid review note");
  }

  return {
    countId: countId.toLowerCase(),
    action: input.action,
    reviewNote:
      typeof input.reviewNote === "string"
        ? input.reviewNote.trim()
        : "",
  };
}

export async function createStockCountWorkflow(
  input,
  userId
) {
  return insertStockCount({
    ...validateStockCountInput(input),
    userId,
  });
}

export async function reviewStockCountWorkflow(
  countId,
  input,
  userId
) {
  return reviewStockCount({
    ...validateStockCountReview(countId, input),
    userId,
  });
}
