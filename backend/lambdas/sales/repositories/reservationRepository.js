// SQL only. Every function runs inside the caller's transaction.
// Locking order everywhere: reservations, then global stock, then shop stock, each by product id.

const FIELDS = `id, request_id AS "requestId", status, branch_id AS "shopId", cashier_id AS "cashierId",
  expires_at AS "expiresAt", (status = 'ACTIVE' AND expires_at > clock_timestamp()) AS "isLive"`;

// Returns undefined when this request ID was already used.
export async function insertReservation(client, { requestId, shopId, cashierId }) {
  const { rows } = await client.query(
    `INSERT INTO stock_reservations (request_id, branch_id, cashier_id)
     VALUES ($1, $2, $3) ON CONFLICT (request_id) DO NOTHING RETURNING ${FIELDS}`,
    [requestId, shopId, cashierId],
  );
  return rows[0];
}

export async function insertItems(client, reservationId, items) {
  await client.query(
    `INSERT INTO reservation_items (reservation_id, product_id, quantity)
     SELECT $1, product_id, quantity FROM unnest($2::uuid[], $3::int[]) AS item(product_id, quantity)`,
    [reservationId, items.map((item) => item.productId), items.map((item) => item.quantity)],
  );
}

export async function findByRequestId(client, requestId) {
  const { rows } = await client.query(`SELECT ${FIELDS} FROM stock_reservations WHERE request_id = $1`, [requestId]);
  return rows[0];
}

export async function lockById(client, id) {
  const { rows } = await client.query(`SELECT ${FIELDS} FROM stock_reservations WHERE id = $1 FOR UPDATE`, [id]);
  return rows[0];
}

// Overdue holds in this shop that still block one of these products.
// A hold that another transaction is using right now is left to that transaction.
export async function lockOverdue(client, shopId, productIds) {
  const { rows } = await client.query(
    `SELECT r.id FROM stock_reservations r
      WHERE r.branch_id = $1 AND r.status = 'ACTIVE' AND r.expires_at <= clock_timestamp()
        AND EXISTS (SELECT 1 FROM reservation_items i WHERE i.reservation_id = r.id AND i.product_id = ANY($2::uuid[]))
      ORDER BY r.id FOR UPDATE OF r SKIP LOCKED`,
    [shopId, productIds],
  );
  return rows.map((row) => row.id);
}

export async function sumItems(client, reservationIds) {
  const { rows } = await client.query(
    `SELECT product_id AS "productId", SUM(quantity)::int AS quantity FROM reservation_items
      WHERE reservation_id = ANY($1::uuid[]) GROUP BY product_id ORDER BY product_id`,
    [reservationIds],
  );
  return rows;
}

export async function setStatus(client, reservationIds, status) {
  await client.query('UPDATE stock_reservations SET status = $2 WHERE id = ANY($1::uuid[])', [reservationIds, status]);
}

export async function findProducts(client, productIds) {
  const { rows } = await client.query('SELECT id, name, active FROM products WHERE id = ANY($1::uuid[])', [productIds]);
  return new Map(rows.map((row) => [row.id, row]));
}
