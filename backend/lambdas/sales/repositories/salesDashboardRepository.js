// SQL only, for the cashier's dashboard. Read-only: nothing here changes stock or sales.
// Selling prices only. Product cost and profit are never read here.

// Today's start and end in the shop's timezone. $1 now, $2 timezone.
export async function findDay(client, { now, timezone }) {
  const { rows } = await client.query(
    `WITH day AS (SELECT date_trunc('day', $1::timestamptz AT TIME ZONE $2) AS start)
     SELECT start::date::text AS date, start AT TIME ZONE $2 AS "from", (start + INTERVAL '1 day') AT TIME ZONE $2 AS "to" FROM day`,
    [now, timezone],
  );
  return rows[0];
}

export async function findShop(client, shopId) {
  const { rows } = await client.query('SELECT id, name FROM branches WHERE id = $1', [shopId]);
  return rows[0];
}

// This cashier's own numbers today, in this shop. Sales are counted before any refund.
export async function findToday(client, { cashierId, shopId, from, to }) {
  const { rows } = await client.query(
    `SELECT
       (SELECT COALESCE(SUM(i.quantity * i.unit_sale_price), 0.00)::text
          FROM sales s JOIN sale_items i ON i.sale_id = s.id
         WHERE s.cashier_id = $1 AND s.branch_id = $2 AND s.status = 'COMPLETED'
           AND s.completed_at >= $3 AND s.completed_at < $4) AS "salesAmount",
       (SELECT COUNT(*)::int FROM sales s
         WHERE s.cashier_id = $1 AND s.branch_id = $2 AND s.status = 'COMPLETED'
           AND s.completed_at >= $3 AND s.completed_at < $4) AS transactions,
       (SELECT COUNT(*)::int FROM sale_returns r JOIN sales s ON s.id = r.sale_id
         WHERE r.requested_by = $1 AND s.branch_id = $2 AND r.status <> 'REJECTED'
           AND r.created_at >= $3 AND r.created_at < $4) AS returns`,
    [cashierId, shopId, from, to],
  );
  return rows[0];
}

// Holds that are still running. An overdue hold is never shown, even before it is released.
export async function findActiveReservations(client, { cashierId, shopId }) {
  const { rows } = await client.query(
    `SELECT r.id, r.created_at AS "createdAt", r.expires_at AS "expiresAt",
            (SELECT COALESCE(SUM(i.quantity), 0)::int FROM reservation_items i WHERE i.reservation_id = r.id) AS "itemCount"
       FROM stock_reservations r
      WHERE r.cashier_id = $1 AND r.branch_id = $2 AND r.status = 'ACTIVE' AND r.expires_at > clock_timestamp()
      ORDER BY r.expires_at, r.id`,
    [cashierId, shopId],
  );
  return rows;
}

// The newest completed sales of the shop, the same ones Sales History shows.
export async function findRecentSales(client, { shopId, limit }) {
  const { rows } = await client.query(
    `SELECT s.id, s.completed_at AS "completedAt", u.display_name AS "cashierName",
            SUM(i.quantity)::int AS "itemCount",
            SUM(i.quantity * i.unit_sale_price)::numeric(12, 2)::text AS total,
            CASE WHEN COALESCE(SUM(r.returned), 0) = 0 THEN 'COMPLETED'
                 WHEN SUM(r.returned) >= SUM(i.quantity) THEN 'REFUNDED'
                 ELSE 'PARTIALLY_RETURNED' END AS status
       FROM (SELECT * FROM sales WHERE branch_id = $1 AND status = 'COMPLETED'
              ORDER BY completed_at DESC, id DESC LIMIT $2) s
       JOIN app_users u ON u.id = s.cashier_id
       JOIN sale_items i ON i.sale_id = s.id
       LEFT JOIN LATERAL (
         SELECT SUM(ri.quantity) AS returned FROM return_items ri JOIN sale_returns sr ON sr.id = ri.sale_return_id
          WHERE ri.sale_item_id = i.id AND sr.status = 'PROCESSED') r ON TRUE
      GROUP BY s.id, s.completed_at, u.display_name
      ORDER BY s.completed_at DESC, s.id DESC`,
    [shopId, limit],
  );
  return rows;
}

// Products that are out of stock or at their reorder point in this shop.
// Reorder point: the shop's own policy first, else the product's (Zeinab's rule, also used by v_replenishment_suggestions).
const ALERTS = `
  SELECT p.id AS "productId", p.name, p.sku,
         COALESCE(b.on_hand - b.reserved, 0)::int AS available,
         COALESCE(pol.reorder_point, p.reorder_point) AS "reorderPoint"
    FROM products p
    LEFT JOIN branch_stock_balances b ON b.branch_id = $1 AND b.product_id = p.id
    LEFT JOIN inventory_policies pol ON pol.branch_id = $1 AND pol.product_id = p.id
   WHERE p.active AND COALESCE(b.on_hand - b.reserved, 0) <= COALESCE(pol.reorder_point, p.reorder_point, 0)`;

export async function findStockAlerts(client, { shopId, limit }) {
  const { rows } = await client.query(
    `SELECT a.*, CASE WHEN a.available <= 0 THEN 'OUT_OF_STOCK' ELSE 'LOW_STOCK' END AS status, COUNT(*) OVER ()::int AS "totalCount"
       FROM (${ALERTS}) a ORDER BY a.available, a.name, a."productId" LIMIT $2`,
    [shopId, limit],
  );
  return rows;
}
