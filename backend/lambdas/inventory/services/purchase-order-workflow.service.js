
import {
  changePurchaseOrderStatus,
  receivePurchaseOrder,
} from "../repositories/purchase-order-workflow.repository.js";

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function badRequest(message) {
  const error = new Error(message);
  error.statusCode = 400;
  throw error;
}

export function validateOrderAction(orderId, input) {
  if (typeof orderId !== "string" ||
      !UUID.test(orderId)) {
    badRequest("Invalid purchase order ID");
  }

  if (!input || typeof input !== "object" ||
      Array.isArray(input)) {
    badRequest("Invalid request body");
  }

  const allowed = [
    "submit",
    "approve",
    "reject",
    "place",
  ];

  if (!allowed.includes(input.action)) {
    badRequest("Invalid purchase order action");
  }

  if (input.reason != null &&
      (typeof input.reason !== "string" ||
       input.reason.length > 500)) {
    badRequest("Invalid decision reason");
  }

  if (
    input.action === "reject" &&
    !input.reason?.trim()
  ) {
    badRequest("A rejection reason is required");
  }

  return {
    orderId: orderId.toLowerCase(),
    action: input.action,
    reason: input.reason?.trim() || null,
  };
}

export function validateReceivingInput(orderId, input) {
  if (typeof orderId !== "string" ||
      !UUID.test(orderId)) {
    badRequest("Invalid purchase order ID");
  }

  if (!input || typeof input !== "object" ||
      Array.isArray(input) ||
      !Array.isArray(input.items) ||
      input.items.length === 0 ||
      input.items.length > 100) {
    badRequest("Provide 1 to 100 receiving items");
  }

  const seen = new Set();

  const items = input.items.map((item) => {
    if (!item || typeof item !== "object" ||
        typeof item.productId !== "string" ||
        !UUID.test(item.productId)) {
      badRequest("Invalid receiving product ID");
    }

    if (
      !Number.isSafeInteger(item.totalReceivedQty) ||
      item.totalReceivedQty < 0 ||
      item.totalReceivedQty > 100000
    ) {
      badRequest("Invalid total received quantity");
    }

    const productId = item.productId.toLowerCase();

    if (seen.has(productId)) {
      badRequest("Duplicate receiving products");
    }

    seen.add(productId);

    return {
      productId,
      totalReceivedQty: item.totalReceivedQty,
    };
  });

  return {
    orderId: orderId.toLowerCase(),
    items,
  };
}

export async function updateOrderWorkflow(
  orderId,
  input,
  userId
) {
  return changePurchaseOrderStatus({
    ...validateOrderAction(orderId, input),
    userId,
  });
}

export async function receiveOrderWorkflow(
  orderId,
  input,
  userId
) {
  return receivePurchaseOrder({
    ...validateReceivingInput(orderId, input),
    userId,
  });
}
