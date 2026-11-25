import { randomUUID } from "node:crypto";
import { pool, query } from "../config/database.js";

// Read request history for one shop.
export async function findShopRequests(shopId) {
  const result = await query(
    `
    SELECT
      sr.id,
      sr.request_id AS "requestId",
      sr.status,
      sr.reason,
      sr.created_at AS "createdAt",
      sri.product_id AS "productId",
      p.sku,
      p.name AS "productName",
      sri.requested_qty AS "requestedQty",
      sri.approved_qty AS "approvedQty"
    FROM stock_requests sr
    JOIN stock_request_items sri
      ON sri.stock_request_id = sr.id
    JOIN products p
      ON p.id = sri.product_id
    WHERE sr.shop_id = $1
    ORDER BY sr.created_at DESC, sr.id, p.name
    `,
    [shopId]
  );

  return result.rows;
}

// Create request and items atomically.
export async function insertStockRequest({
  requestId,
  shopId,
  requesterId,
  reason,
  items,
}) {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const productIds = items.map((item) => item.productId);

    const products = await client.query(
      `
      SELECT id
      FROM products
      WHERE id = ANY($1::uuid[])
        AND active = TRUE
      `,
      [productIds]
    );

    if (products.rowCount !== items.length) {
      const error = new Error(
        "One or more products are invalid or inactive"
      );
      error.statusCode = 400;
      throw error;
    }

    // Confirm the requester exists and is active.
    const user = await client.query(
      `
      SELECT id
      FROM app_users
      WHERE id = $1
        AND is_active = TRUE
      `,
      [requesterId]
    );

    if (user.rowCount !== 1) {
      const error = new Error("Requester is not active");
      error.statusCode = 403;
      throw error;
    }

    const id = randomUUID();

    const header = await client.query(
      `
      INSERT INTO stock_requests (
        id, request_id, shop_id,
        requested_by, status, reason
      )
      VALUES ($1, $2, $3, $4, 'SUBMITTED', $5)
      ON CONFLICT (request_id) DO NOTHING
      RETURNING id, request_id, status, created_at
      `,
      [id, requestId, shopId, requesterId, reason]
    );

    if (header.rowCount === 0) {
      const error = new Error("Request ID already exists");
      error.statusCode = 409;
      throw error;
    }

    for (const item of items) {
      await client.query(
        `
        INSERT INTO stock_request_items (
          stock_request_id,
          product_id,
          requested_qty
        )
        VALUES ($1, $2, $3)
        `,
        [id, item.productId, item.quantity]
      );
    }

    await client.query("COMMIT");

    return header.rows[0];
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
