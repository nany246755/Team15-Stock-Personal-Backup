import { pool } from "../../../shared/database/database.js";

const PRODUCT_PRICING_COLUMNS = `
  p.id, p.sku, p.barcode, p.name, p.category, p.active,
  p.selling_price, p.price_version, p.reorder_point,
  sb.on_hand, sb.reserved, sb.moving_average_cost, sb.version AS stock_version,
  (
    EXISTS (
      SELECT 1 FROM public.stock_movements sm
      WHERE sm.product_id = p.id AND sm.movement_type = 'RECEIPT'
    )
    OR EXISTS (
      SELECT 1 FROM public.goods_receipt_items gri
      JOIN public.purchase_order_items poi ON poi.id = gri.purchase_order_item_id
      WHERE poi.product_id = p.id
    )
  ) AS has_receipt
`;

export async function inPricingTransaction(operation) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await operation(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try { await client.query("ROLLBACK"); } catch (rollbackError) {
      console.error("Failed to roll back pricing transaction:", rollbackError);
    }
    throw error;
  } finally {
    client.release();
  }
}

export async function findPricingProducts(db, ids, lock = false) {
  const result = await db.query(
    `SELECT ${PRODUCT_PRICING_COLUMNS}
       FROM public.products p
       JOIN public.stock_balances sb ON sb.product_id = p.id
      WHERE p.id = ANY($1::uuid[])
      ORDER BY p.id
      ${lock ? "FOR UPDATE OF p, sb" : ""}`,
    [ids]
  );
  return result.rows;
}

export async function findPricingRules(db, categories, lock = false) {
  if (lock && categories.length) {
    // Prevent an Owner from disabling a category while a proposal is being
    // validated and applied in this transaction.
    await db.query(
      `SELECT name FROM public.product_categories
        WHERE name = ANY($1::text[]) AND active = TRUE
        ORDER BY name FOR SHARE`,
      [categories]
    );
  }
  const result = await db.query(
    `SELECT id, category, scope, minimum_margin_percent,
            target_margin_percent, active, updated_at
       FROM public.pricing_rules
      WHERE scope = 'CATEGORY' AND active = TRUE
        AND category = ANY($1::text[])
        AND EXISTS (
          SELECT 1 FROM public.product_categories pc
          WHERE pc.name = pricing_rules.category AND pc.active = TRUE
        )
      ORDER BY category
      ${lock ? "FOR SHARE" : ""}`,
    [categories]
  );
  return result.rows;
}

export async function listActivePricingRules() {
  const result = await pool.query(
    `SELECT id, scope, category, minimum_margin_percent,
            target_margin_percent, active, updated_at
       FROM public.pricing_rules WHERE active = TRUE
      ORDER BY scope, category NULLS FIRST`
  );
  return result.rows;
}

export async function listPriceHistory(productId, limit) {
  const result = await pool.query(
    `SELECT ph.id, ph.product_id, ph.old_price, ph.new_price,
            ph.actor_id, u.display_name AS actor_name,
            ph.reason, ph.repricing_batch_id, ph.changed_at
       FROM public.price_history ph
       JOIN public.app_users u ON u.id = ph.actor_id
      WHERE ph.product_id = $1
      ORDER BY ph.changed_at DESC, ph.id DESC
      LIMIT $2`,
    [productId, limit]
  );
  return result.rows;
}

export async function insertBatch(db, { requestId, reason, actorId }) {
  const result = await db.query(
    `INSERT INTO public.repricing_batches
       (request_id, reason, requested_by)
     VALUES ($1, $2, $3)
     RETURNING id`,
    [requestId, reason, actorId]
  );
  return result.rows[0].id;
}

export async function insertBatchItem(db, batchId, entry) {
  await db.query(
    `INSERT INTO public.repricing_batch_items
       (batch_id, product_id, old_price, proposed_price,
        cost_snapshot, target_margin_percent, price_version_snapshot,
        stock_version_snapshot, category_snapshot)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      batchId, entry.product_id, entry.old_price, entry.proposed_price,
      entry.cost_snapshot, entry.target_margin_percent,
      entry.price_version_snapshot, entry.stock_version_snapshot,
      entry.category_snapshot
    ]
  );
}

export async function findBatch(db, id, lock = false) {
  const result = await db.query(
    `SELECT b.*, requested.display_name AS requested_by_name,
            approved.display_name AS approved_by_name
       FROM public.repricing_batches b
       JOIN public.app_users requested ON requested.id = b.requested_by
       LEFT JOIN public.app_users approved ON approved.id = b.approved_by
      WHERE b.id = $1
      ${lock ? "FOR UPDATE OF b" : ""}`,
    [id]
  );
  return result.rows[0] ?? null;
}

export async function findBatchItems(db, id) {
  const result = await db.query(
    `SELECT i.id, i.product_id, p.name, p.sku, i.old_price,
            i.proposed_price, i.cost_snapshot,
            i.target_margin_percent, i.price_version_snapshot,
            i.stock_version_snapshot, i.category_snapshot
       FROM public.repricing_batch_items i
       JOIN public.products p ON p.id = i.product_id
      WHERE i.batch_id = $1
      ORDER BY i.product_id`,
    [id]
  );
  return result.rows;
}

export async function listBatchesForActor(actorId, isOwner, limit) {
  const result = await pool.query(
    `SELECT b.id, b.request_id, b.status, b.reason, b.requested_by,
            b.approved_by, b.reviewed_by, b.review_reason,
            b.created_at, b.approved_at, b.reviewed_at, b.applied_at,
            u.display_name AS requested_by_name,
            COUNT(i.id)::integer AS item_count
       FROM public.repricing_batches b
       JOIN public.app_users u ON u.id = b.requested_by
       LEFT JOIN public.repricing_batch_items i ON i.batch_id = b.id
      WHERE ($1::boolean OR b.requested_by = $2)
      GROUP BY b.id, u.display_name
      ORDER BY b.created_at DESC, b.id DESC
      LIMIT $3`,
    [isOwner, actorId, limit]
  );
  return result.rows;
}

export async function auditPricing(db, actorId, operation, entityType, entityId, metadata = {}) {
  await db.query(
    `INSERT INTO public.audit_log
       (actor_id, operation, entity_type, entity_id, metadata)
     VALUES ($1, $2, $3, $4, $5::jsonb)`,
    [actorId, operation, entityType, entityId, JSON.stringify(metadata)]
  );
}

export async function outboxPricing(db, type, id, payload) {
  await db.query(
    `INSERT INTO public.outbox_events (event_type, aggregate_id, payload)
     VALUES ($1, $2, $3::jsonb)`,
    [type, id, JSON.stringify(payload)]
  );
}

export { pool };
