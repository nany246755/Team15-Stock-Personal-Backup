// SQL only. Global stock and shop stock always change together, in this order.

// Locks the stock rows, then reads what is really available.
export async function lockStock(client, shopId, productIds) {
  await client.query(
    'SELECT 1 FROM stock_balances WHERE product_id = ANY($1::uuid[]) ORDER BY product_id FOR UPDATE',
    [productIds],
  );
  const { rows: stock } = await client.query(
    `SELECT product_id AS "productId", on_hand - reserved AS available FROM branch_stock_balances
      WHERE branch_id = $1 AND product_id = ANY($2::uuid[]) ORDER BY product_id FOR UPDATE`,
    [shopId, productIds],
  );
  return new Map(stock.map((row) => [row.productId, row.available]));
}

async function change(client, shopId, items, set) {
  if (items.length === 0) return;
  const ids = items.map((item) => item.productId);
  const quantities = items.map((item) => item.quantity);
  const global = await client.query(
    `UPDATE stock_balances s SET ${set}, version = s.version + 1
       FROM unnest($1::uuid[], $2::int[]) AS c(product_id, quantity) WHERE s.product_id = c.product_id`,
    [ids, quantities],
  );
  const shop = await client.query(
    `UPDATE branch_stock_balances s SET ${set}, version = s.version + 1
       FROM unnest($2::uuid[], $3::int[]) AS c(product_id, quantity)
      WHERE s.branch_id = $1 AND s.product_id = c.product_id`,
    [shopId, ids, quantities],
  );
  if (global.rowCount !== ids.length || shop.rowCount !== ids.length) {
    throw new Error(`Stock rows are missing for shop ${shopId}: ${ids.join(', ')}`);
  }
}

// A negative quantity gives stock back.
export const changeReserved = (client, shopId, items) =>
  change(client, shopId, items, 'reserved = s.reserved + c.quantity');

// Sold units leave the shop and stop being reserved at the same time.
export const sellReserved = (client, shopId, items) =>
  change(client, shopId, items, 'on_hand = s.on_hand - c.quantity, reserved = s.reserved - c.quantity');

export async function insertSaleMovements(client, { shopId, saleId, actorId, items }) {
  await client.query(
    `INSERT INTO stock_movements (product_id, branch_id, movement_type, quantity_delta, reference_id, actor_id)
     SELECT product_id, $1, 'SALE', -quantity, $2, $3 FROM unnest($4::uuid[], $5::int[]) AS item(product_id, quantity)`,
    [shopId, saleId, actorId, items.map((item) => item.productId), items.map((item) => item.quantity)],
  );
}
