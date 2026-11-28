// SQL only. Values come from the saved sale prices. Costs are never read here.

const RETURN = `r.id, r.request_id AS "requestId", r.sale_id AS "saleId", r.branch_id AS "shopId", b.name AS "shopName",
  r.status, r.reason, r.requested_by AS "requestedById", u.display_name AS "requestedBy", r.created_at AS "requestedAt",
  o.display_name AS "reviewedBy", r.reviewed_at AS "reviewedAt", r.decision_reason AS "decisionReason", r.processed_at AS "processedAt"`;
const NAMES = `JOIN branches b ON b.id = r.branch_id JOIN app_users u ON u.id = r.requested_by
  LEFT JOIN app_users o ON o.id = r.approved_by`;

// Locking the sale makes returns of the same sale wait for each other.
export async function lockSale(client, saleId, shopId) {
  const { rows } = await client.query(
    "SELECT id FROM sales WHERE id = $1 AND branch_id = $2 AND status = 'COMPLETED' FOR UPDATE", [saleId, shopId],
  );
  return rows[0];
}

export async function findByRequestId(client, requestId) {
  const { rows } = await client.query(`SELECT ${RETURN} FROM sale_returns r ${NAMES} WHERE r.request_id = $1`, [requestId]);
  return rows[0];
}

export async function findById(client, id, shopId) {
  const { rows } = await client.query(
    `SELECT ${RETURN} FROM sale_returns r ${NAMES} WHERE r.id = $1 AND ($2::uuid IS NULL OR r.branch_id = $2)`, [id, shopId],
  );
  return rows[0];
}

// Returns undefined when this request ID was already used.
export async function insertReturn(client, { saleId, requestId, requestedById, shopId, reason }) {
  const { rows } = await client.query(
    `INSERT INTO sale_returns (sale_id, request_id, requested_by, branch_id, status, reason)
     VALUES ($1, $2, $3, $4, 'PENDING', $5) ON CONFLICT (request_id) DO NOTHING RETURNING id`,
    [saleId, requestId, requestedById, shopId, reason],
  );
  return rows[0]?.id;
}

// Nothing is restocked yet: that happens only when the Owner approves.
export async function insertItems(client, returnId, items) {
  await client.query(
    `INSERT INTO return_items (sale_return_id, sale_item_id, quantity, condition)
     SELECT $1, sale_item_id, quantity, condition
       FROM unnest($2::uuid[], $3::int[], $4::text[]) AS item(sale_item_id, quantity, condition)`,
    [returnId, items.map((item) => item.saleItemId), items.map((item) => item.quantity), items.map((item) => item.condition)],
  );
}

export async function findPage(client, { shopId, status, cursorTime, cursorId, limit }) {
  const { rows } = await client.query(
    `SELECT ${RETURN}, r.created_at::text AS "cursorTime" FROM sale_returns r ${NAMES}
      WHERE ($1::uuid IS NULL OR r.branch_id = $1) AND ($2::text IS NULL OR r.status = $2)
        AND ($3::timestamptz IS NULL OR (r.created_at, r.id) < ($3, $4::uuid))
      ORDER BY r.created_at DESC, r.id DESC LIMIT $5`,
    [shopId, status, cursorTime, cursorId, limit + 1],
  );
  return rows;
}

export async function countByStatus(client, shopId) {
  const { rows } = await client.query(
    'SELECT status, COUNT(*)::int AS count FROM sale_returns WHERE ($1::uuid IS NULL OR branch_id = $1) GROUP BY status', [shopId],
  );
  return { PENDING: 0, APPROVED: 0, REJECTED: 0, PROCESSED: 0, ...Object.fromEntries(rows.map((row) => [row.status, row.count])) };
}

export async function findLines(client, returnIds) {
  const { rows } = await client.query(
    `SELECT ri.sale_return_id AS "returnId", ri.sale_item_id AS "saleItemId", i.product_id AS "productId",
            p.name, p.sku, p.category, ri.quantity, ri.condition, i.unit_sale_price AS "unitPrice"
       FROM return_items ri JOIN sale_items i ON i.id = ri.sale_item_id JOIN products p ON p.id = i.product_id
      WHERE ri.sale_return_id = ANY($1::uuid[]) ORDER BY p.name, p.id`,
    [returnIds],
  );
  return rows;
}

// The Owner's decision locks the request, so two decisions on the same return wait for each other.
export async function lockForDecision(client, id) {
  const { rows } = await client.query('SELECT id, status, branch_id AS "shopId", sale_id AS "saleId" FROM sale_returns WHERE id = $1 FOR UPDATE', [id]);
  return rows[0];
}

// What comes back, with the cost saved at the sale, so restocked units keep their real cost.
export async function findItemsToProcess(client, returnId) {
  const { rows } = await client.query(
    `SELECT ri.sale_item_id AS "saleItemId", i.product_id AS "productId", ri.quantity, ri.condition,
            i.unit_cost_at_sale AS "unitCost"
       FROM return_items ri JOIN sale_items i ON i.id = ri.sale_item_id
      WHERE ri.sale_return_id = $1 ORDER BY i.product_id, ri.sale_item_id`,
    [returnId],
  );
  return rows;
}

export async function markRestocked(client, returnId, shopId, saleItemIds) {
  if (saleItemIds.length === 0) return;
  await client.query(
    `UPDATE return_items SET restock_quantity = quantity, restock_branch_id = $2
      WHERE sale_return_id = $1 AND sale_item_id = ANY($3::uuid[])`,
    [returnId, shopId, saleItemIds],
  );
}

export async function setDecision(client, { id, status, ownerId, decisionReason }) {
  await client.query(
    `UPDATE sale_returns SET status = $2, approved_by = $3, reviewed_at = NOW(), decision_reason = $4,
            processed_at = CASE WHEN $2 = 'PROCESSED' THEN NOW() ELSE processed_at END
      WHERE id = $1`,
    [id, status, ownerId, decisionReason],
  );
}
