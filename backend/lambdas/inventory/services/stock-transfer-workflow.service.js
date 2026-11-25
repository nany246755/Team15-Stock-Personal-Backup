import {
  insertStockTransfer,
  reviewStockTransfer,
  dispatchStockTransfer,
  receiveStockTransfer,
  completeStockTransfer,
} from "../repositories/stock-transfer-workflow.repository.js";


const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function badRequest(message) {
  const error = new Error(message);
  error.statusCode = 400;
  throw error;
}

export function validateTransferInput(input) {
  if (
    !input ||
    typeof input !== "object" ||
    Array.isArray(input)
  ) {
    badRequest("Invalid request body");
  }

  const {
    requestId,
    transferKind,
    fromCode,
    toCode,
    items,
  } = input;

  if (
    typeof requestId !== "string" ||
    !/^[a-zA-Z0-9_-]{1,100}$/.test(requestId)
  ) {
    badRequest("Invalid transfer request ID");
  }

  if (
    !["REPLENISHMENT", "DAMAGED_RETURN"].includes(
      transferKind
    )
  ) {
    badRequest("Invalid transfer kind");
  }

  for (const code of [fromCode, toCode]) {
    if (
      typeof code !== "string" ||
      !/^[A-Z0-9_]{1,80}$/.test(code)
    ) {
      badRequest("Invalid branch code");
    }
  }

  if (fromCode === toCode) {
    badRequest("Source and destination must differ");
  }

  if (
    !Array.isArray(items) ||
    items.length < 1 ||
    items.length > 100
  ) {
    badRequest("Provide between 1 and 100 items");
  }

  const seen = new Set();

  const validatedItems = items.map((item) => {
    if (
      !item ||
      typeof item !== "object" ||
      typeof item.productId !== "string" ||
      !UUID.test(item.productId)
    ) {
      badRequest("Invalid product ID");
    }

    if (
      !Number.isSafeInteger(item.quantity) ||
      item.quantity <= 0 ||
      item.quantity > 100000
    ) {
      badRequest("Invalid transfer quantity");
    }

    const productId = item.productId.toLowerCase();

    if (seen.has(productId)) {
      badRequest("Duplicate products are not allowed");
    }

    seen.add(productId);

    return {
      productId,
      quantity: item.quantity,
    };
  });

  return {
    requestId,
    transferKind,
    fromCode,
    toCode,
    items: validatedItems,
  };
}

export function validateTransferReview(
  transferId,
  input
) {
  if (
    typeof transferId !== "string" ||
    !UUID.test(transferId)
  ) {
    badRequest("Invalid transfer ID");
  }

  if (
    !input ||
    typeof input !== "object" ||
    !["approve", "reject"].includes(input.action)
  ) {
    badRequest("Invalid review action");
  }

  return {
    transferId: transferId.toLowerCase(),
    action: input.action,
  };
}

export async function createTransferWorkflow(
  input,
  userId
) {
  return insertStockTransfer({
    ...validateTransferInput(input),
    userId,
  });
}

export async function reviewTransferWorkflow(
  transferId,
  input,
  userId
) {
  return reviewStockTransfer({
    ...validateTransferReview(transferId, input),
    userId,
  });
}


export function validateTransferId(transferId) {
  if (
    typeof transferId !== "string" ||
    !UUID.test(transferId)
  ) {
    badRequest("Invalid transfer ID");
  }

  return transferId.toLowerCase();
}

export function validateTransferReceipt(input) {
  if (
    !input ||
    typeof input !== "object" ||
    Array.isArray(input) ||
    !Array.isArray(input.items) ||
    input.items.length === 0 ||
    input.items.length > 100
  ) {
    badRequest("Provide between 1 and 100 receipt items");
  }

  const seen = new Set();

  const items = input.items.map((item) => {
    if (
      !item ||
      typeof item !== "object" ||
      typeof item.productId !== "string" ||
      !UUID.test(item.productId)
    ) {
      badRequest("Invalid receipt product ID");
    }

    for (const field of [
      "totalReceivedQty",
      "totalLostQty",
    ]) {
      if (
        !Number.isSafeInteger(item[field]) ||
        item[field] < 0 ||
        item[field] > 100000
      ) {
        badRequest(`Invalid ${field}`);
      }
    }

    const productId = item.productId.toLowerCase();

    if (seen.has(productId)) {
      badRequest("Duplicate receipt products");
    }

    seen.add(productId);

    return {
      productId,
      totalReceivedQty: item.totalReceivedQty,
      totalLostQty: item.totalLostQty,
    };
  });

  return { items };
}

export async function dispatchTransferWorkflow(
  transferId,
  userId
) {
  return dispatchStockTransfer({
    transferId: validateTransferId(transferId),
    userId,
  });
}

export async function receiveTransferWorkflow(
  transferId,
  input,
  userId
) {
  return receiveStockTransfer({
    transferId: validateTransferId(transferId),
    userId,
    ...validateTransferReceipt(input),
  });
}

export async function completeTransferWorkflow(
  transferId,
  userId
) {
  return completeStockTransfer({
    transferId: validateTransferId(transferId),
    userId,
  });
}
