
import {
  findActiveShop,
} from "../repositories/shop.repository.js";

import {
  findShopRequests,
  insertStockRequest,
} from "../repositories/stock-request.repository.js";

function httpError(message, statusCode) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

export async function getShopRequestHistory(shopCode) {
  const shop = await findActiveShop(shopCode);

  if (!shop) {
    throw httpError("Shop not found or inactive", 404);
  }

  const rows = await findShopRequests(shop.id);
  const requests = new Map();

  for (const row of rows) {
    if (!requests.has(row.id)) {
      requests.set(row.id, {
        id: row.id,
        requestId: row.requestId,
        status: row.status,
        reason: row.reason,
        createdAt: row.createdAt,
        items: [],
      });
    }

    requests.get(row.id).items.push({
      productId: row.productId,
      sku: row.sku,
      name: row.productName,
      requestedQty: row.requestedQty,
      approvedQty: row.approvedQty,
    });
  }

  return {
    shopCode,
    requests: [...requests.values()],
  };
}

export async function submitShopRequest(input, requesterId) {
  if (!input || typeof input !== "object" ||
      Array.isArray(input)) {
    throw httpError("Invalid request body", 400);
  }

  const { requestId, shopCode, reason, items } = input;

  if (
    typeof requestId !== "string" ||
    !/^[a-zA-Z0-9_-]{1,100}$/.test(requestId)
  ) {
    throw httpError("Invalid request ID", 400);
  }

  if (typeof shopCode !== "string" ||
      !/^[A-Z0-9_]{1,80}$/.test(shopCode)) {
    throw httpError("Invalid shop code", 400);
  }

  if (reason != null &&
      (typeof reason !== "string" ||
       reason.length > 500)) {
    throw httpError("Invalid request reason", 400);
  }

  if (!Array.isArray(items) ||
      items.length === 0 ||
      items.length > 100) {
    throw httpError("Provide 1 to 100 products", 400);
  }

  const uuidPattern =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  const seen = new Set();

  for (const item of items) {
    if (!item ||
        typeof item !== "object" ||
        !uuidPattern.test(item.productId ?? "") ||
        !Number.isSafeInteger(item.quantity) ||
        item.quantity <= 0 ||
        item.quantity > 100000) {
      throw httpError("Invalid product or quantity", 400);
    }

    const id = item.productId.toLowerCase();

    if (seen.has(id)) {
      throw httpError("Duplicate products are not allowed", 400);
    }

    seen.add(id);
  }

  const shop = await findActiveShop(shopCode);

  if (!shop) {
    throw httpError("Shop not found or inactive", 404);
  }

  const result = await insertStockRequest({
    requestId,
    shopId: shop.id,
    requesterId,
    reason: reason?.trim() || null,
    items,
  });

  return {
    id: result.id,
    requestId: result.request_id,
    status: result.status,
    createdAt: result.created_at,
  };
}
