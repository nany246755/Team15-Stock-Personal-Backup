import { query } from "../config/database.js";

export async function findWarehouseProducts(locationCode) {
  const sql = `
    SELECT
      p.id,
      p.sku,
      p.name,
      p.category,
      COALESCE(bs.on_hand, 0) AS "onHand",
      COALESCE(bs.reserved, 0) AS "reserved",
      p.reorder_point AS "reorderPoint"
    FROM products AS p
    CROSS JOIN branches AS b
    LEFT JOIN branch_stock_balances AS bs
      ON bs.product_id = p.id
      AND bs.branch_id = b.id
    WHERE b.code = $1
      AND b.location_type = 'WAREHOUSE'
      AND b.active = TRUE
      AND p.active = TRUE
    ORDER BY p.name ASC
  `;

  const result = await query(sql, [locationCode]);

  return result.rows;
}

export async function findReplenishmentInputs(productIds) {
  if (productIds.length === 0) {
    return [];
  }

  const sql = `
    SELECT
      p.id AS "productId",

      COALESCE(d.units_sold, 0)::integer
        AS "unitsSold30Days",

      COALESCE(d.completed_sales, 0)::integer
        AS "completedSales30Days",

      sp.lead_time_days AS "productLeadTimeDays",
      s.lead_time_days AS "supplierLeadTimeDays",
      sp.min_order_qty AS "minimumOrderQty"

    FROM products p

    LEFT JOIN LATERAL (
      SELECT
        SUM(si.quantity) AS units_sold,
        COUNT(DISTINCT sale.id) AS completed_sales
      FROM sale_items si
      JOIN sales sale
        ON sale.id = si.sale_id
      WHERE si.product_id = p.id
        AND sale.completed_at IS NOT NULL
        AND sale.completed_at >=
            CURRENT_TIMESTAMP - INTERVAL '30 days'
        AND sale.completed_at <= CURRENT_TIMESTAMP
    ) d ON TRUE

    LEFT JOIN LATERAL (
      SELECT
        supplier_products.lead_time_days,
        supplier_products.min_order_qty,
        supplier_products.supplier_id
      FROM supplier_products
      WHERE supplier_products.product_id = p.id
        AND supplier_products.active = TRUE
      ORDER BY
        supplier_products.lead_time_days
          ASC NULLS LAST,
        supplier_products.supplier_id
      LIMIT 1
    ) sp ON TRUE

    LEFT JOIN suppliers s
      ON s.id = sp.supplier_id

    WHERE p.id = ANY($1::uuid[])
  `;

  const result = await query(sql, [productIds]);

  return result.rows;
}
