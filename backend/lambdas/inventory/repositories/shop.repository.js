
import { query } from "../config/database.js";

export async function findActiveShop(shopCode) {
  const result = await query(
    `
    SELECT id, code, name
    FROM branches
    WHERE code = $1
      AND location_type = 'SHOP'
      AND active = TRUE
    LIMIT 1
    `,
    [shopCode]
  );

  return result.rows[0] ?? null;
}

export async function findShopProducts(shopId) {
  const result = await query(
    `
    SELECT
      p.id,
      p.sku,
      p.name,
      p.category,
      COALESCE(bs.on_hand, 0) AS "onHand",
      COALESCE(bs.reserved, 0) AS "reserved",
      p.reorder_point AS "reorderPoint"
    FROM products p
    LEFT JOIN branch_stock_balances bs
      ON bs.product_id = p.id
      AND bs.branch_id = $1
    WHERE p.active = TRUE
    ORDER BY p.name
    `,
    [shopId]
  );

  return result.rows;
}
