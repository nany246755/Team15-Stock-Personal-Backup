// SQL only. Costs are read to be saved with the sale. They are never part of what a cashier receives.

const SALE = `s.id, s.request_id AS "requestId", s.reservation_id AS "reservationId", s.cashier_id AS "cashierId",
  s.branch_id AS "shopId", s.payment_method AS "paymentMethod",
  s.external_payment_reference AS "externalPaymentReference", s.completed_at AS "completedAt"`;

const NAMED_SALE = `${SALE}, b.name AS "shopName", u.display_name AS "cashierName"`;
const NAMES = 'JOIN branches b ON b.id = s.branch_id JOIN app_users u ON u.id = s.cashier_id';

// $1 shop, $2 from, $3 to, $4 search. Payment is applied later, because the totals need both kinds.
const MATCHING = `
  SELECT s.* FROM sales s
   WHERE s.status = 'COMPLETED'
     AND ($1::uuid IS NULL OR s.branch_id = $1)
     AND ($2::timestamptz IS NULL OR s.completed_at >= $2)
     AND ($3::timestamptz IS NULL OR s.completed_at < $3)
     AND ($4 = '' OR starts_with(s.id::text, $4)
          OR strpos(lower(s.external_payment_reference), $4) > 0
          OR EXISTS (SELECT 1 FROM sale_items i JOIN products p ON p.id = i.product_id
                      WHERE i.sale_id = s.id AND (strpos(lower(p.name), $4) > 0 OR strpos(lower(p.sku), $4) > 0)))`;

export async function findByRequestId(client, requestId) {
  const { rows } = await client.query(`SELECT ${NAMED_SALE} FROM sales s ${NAMES} WHERE s.request_id = $1`, [requestId]);
  return rows[0];
}

// Today's name, price and cost of each product. Read after the stock rows are locked.
export async function findSaleLines(client, items) {
  const { rows } = await client.query(
    `SELECT i.product_id AS "productId", i.quantity, p.name, p.sku, p.category, p.active,
            p.selling_price AS "unitPrice", b.moving_average_cost AS "unitCost"
       FROM unnest($1::uuid[], $2::int[]) AS i(product_id, quantity)
       JOIN products p ON p.id = i.product_id
       JOIN stock_balances b ON b.product_id = i.product_id
      ORDER BY p.name, p.id`,
    [items.map((item) => item.productId), items.map((item) => item.quantity)],
  );
  return rows;
}

// Returns undefined when this request ID was already used.
export async function insertSale(client, { requestId, cashierId, reservationId, shopId, paymentMethod, externalPaymentReference }) {
  const { rows } = await client.query(
    `INSERT INTO sales AS s (request_id, cashier_id, reservation_id, branch_id, status, payment_method,
                        payment_status, external_payment_reference, completed_at)
     VALUES ($1, $2, $3, $4, 'COMPLETED', $5, 'CONFIRMED', $6, NOW())
     ON CONFLICT (request_id) DO NOTHING RETURNING ${SALE}`,
    [requestId, cashierId, reservationId, shopId, paymentMethod, externalPaymentReference],
  );
  return rows[0];
}

export async function insertSaleItems(client, saleId, lines) {
  await client.query(
    `INSERT INTO sale_items (sale_id, product_id, quantity, unit_sale_price, unit_cost_at_sale)
     SELECT $1, product_id, quantity, price, cost
       FROM unnest($2::uuid[], $3::int[], $4::numeric[], $5::numeric[]) AS line(product_id, quantity, price, cost)`,
    [saleId, lines.map((line) => line.productId), lines.map((line) => line.quantity), lines.map((line) => line.unitPrice), lines.map((line) => line.unitCost)],
  );
}

export async function findById(client, id, shopId) {
  const { rows } = await client.query(
    `SELECT ${NAMED_SALE} FROM sales s ${NAMES}
      WHERE s.id = $1 AND s.status = 'COMPLETED' AND ($2::uuid IS NULL OR s.branch_id = $2)`,
    [id, shopId],
  );
  return rows[0];
}

// Newest first. Reads one more than the limit, to know whether another page exists.
export async function findPage(client, { shopId, from, to, search, paymentMethod, cursorTime, cursorId, limit }) {
  const { rows } = await client.query(
    `SELECT ${NAMED_SALE}, s.completed_at::text AS "cursorTime" FROM (${MATCHING}) s ${NAMES}
      WHERE ($5::text IS NULL OR s.payment_method = $5)
        AND ($6::timestamptz IS NULL OR (s.completed_at, s.id) < ($6, $7::uuid))
      ORDER BY s.completed_at DESC, s.id DESC LIMIT $8`,
    [shopId, from, to, search, paymentMethod, cursorTime, cursorId, limit + 1],
  );
  return rows;
}

// Count, units and amount follow the payment filter. Cash and card always cover both kinds.
export async function findSummary(client, { shopId, from, to, search, paymentMethod }) {
  const { rows } = await client.query(
    `SELECT COUNT(DISTINCT s.id) FILTER (WHERE chosen)::int AS count,
            COALESCE(SUM(i.quantity) FILTER (WHERE chosen), 0)::int AS units,
            COALESCE(SUM(i.quantity * i.unit_sale_price) FILTER (WHERE chosen), 0.00)::text AS amount,
            COALESCE(SUM(i.quantity * i.unit_sale_price) FILTER (WHERE s.payment_method = 'CASH'), 0.00)::text AS cash,
            COALESCE(SUM(i.quantity * i.unit_sale_price) FILTER (WHERE s.payment_method = 'CARD_MACHINE'), 0.00)::text AS card
       FROM (${MATCHING}) s JOIN sale_items i ON i.sale_id = s.id
       CROSS JOIN LATERAL (SELECT $5::text IS NULL OR s.payment_method = $5 AS chosen) c`,
    [shopId, from, to, search, paymentMethod],
  );
  return rows[0];
}

// Saved prices, and how many units were returned or are waiting for the Owner.
export async function findLines(client, saleIds) {
  const { rows } = await client.query(
    `SELECT i.sale_id AS "saleId", i.id AS "saleItemId", i.product_id AS "productId", p.name, p.sku, p.category,
            i.quantity, i.unit_sale_price AS "unitPrice",
            COALESCE(r.returned, 0)::int AS "returnedQuantity", COALESCE(r.pending, 0)::int AS "pendingQuantity"
       FROM sale_items i
       JOIN products p ON p.id = i.product_id
       LEFT JOIN LATERAL (
         SELECT SUM(ri.quantity) FILTER (WHERE sr.status = 'PROCESSED') AS returned,
                SUM(ri.quantity) FILTER (WHERE sr.status IN ('PENDING', 'APPROVED')) AS pending
           FROM return_items ri JOIN sale_returns sr ON sr.id = ri.sale_return_id
          WHERE ri.sale_item_id = i.id) r ON TRUE
      WHERE i.sale_id = ANY($1::uuid[])
      ORDER BY p.name, p.id`,
    [saleIds],
  );
  return rows;
}
