// SQL only. What a cashier may see of a product: selling price and the stock in their shop, never the cost.
//
// "available" is the shop's stock minus what live holds keep aside. A hold that ran out but was not
// released yet does not count: it is released as soon as someone holds those products.
const PRODUCT = `
  SELECT p.id, p.barcode, p.sku, p.name, p.category, p.selling_price::text AS "sellingPrice",
         COALESCE(pol.reorder_point, p.reorder_point) AS "reorderPoint",
         GREATEST(COALESCE(b.on_hand - b.reserved, 0) + COALESCE(overdue.quantity, 0), 0)::int AS available
    FROM products p
    LEFT JOIN branch_stock_balances b ON b.branch_id = $1 AND b.product_id = p.id
    LEFT JOIN inventory_policies pol ON pol.branch_id = $1 AND pol.product_id = p.id
    LEFT JOIN LATERAL (
      SELECT SUM(i.quantity) AS quantity
        FROM reservation_items i JOIN stock_reservations r ON r.id = i.reservation_id
       WHERE i.product_id = p.id AND r.branch_id = $1 AND r.status = 'ACTIVE' AND r.expires_at <= clock_timestamp()
    ) overdue ON TRUE
   WHERE p.active`;

// Name or SKU containing the text, or the exact barcode. Empty text lists every product.
export async function findProducts(client, { shopId, search, limit }) {
  const { rows } = await client.query(
    `${PRODUCT}
       AND ($2 = '' OR strpos(lower(p.name), $2) > 0 OR strpos(lower(p.sku), $2) > 0 OR lower(p.barcode) = $2)
     ORDER BY p.name, p.id LIMIT $3`,
    [shopId, search, limit],
  );
  return rows;
}

export async function findByBarcode(client, { shopId, barcode }) {
  const { rows } = await client.query(`${PRODUCT} AND p.barcode = $2`, [shopId, barcode]);
  return rows[0];
}
