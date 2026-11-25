
import { query } from "../config/database.js";

export async function findStockTransfers() {
  const result = await query(`
    SELECT
      st.id,
      st.request_id AS "requestId",
      st.status,
      st.transfer_kind AS "transferKind",
      st.created_at AS "createdAt",
      st.dispatched_at AS "dispatchedAt",
      st.received_at AS "receivedAt",
      st.completed_at AS "completedAt",
      st.discrepancy_reason AS "discrepancyReason",

      fb.code AS "fromCode",
      fb.name AS "fromName",
      tb.code AS "toCode",
      tb.name AS "toName",

      sti.product_id AS "productId",
      p.sku,
      p.name AS "productName",
      sti.quantity AS "requestedQty",
      sti.dispatched_qty AS "dispatchedQty",
      sti.received_qty AS "receivedQty",
      sti.lost_qty AS "lostQty"

    FROM stock_transfers st

    JOIN branches fb
      ON fb.id = st.from_branch_id

    JOIN branches tb
      ON tb.id = st.to_branch_id

    LEFT JOIN stock_transfer_items sti
      ON sti.transfer_id = st.id

    LEFT JOIN products p
      ON p.id = sti.product_id

    ORDER BY st.created_at DESC, st.id, p.name
  `);

  return result.rows;
}

export async function findActiveTransferLocations() {
  const result = await query(`
    SELECT
      id,
      code,
      name,
      location_type AS "locationType"
    FROM branches
    WHERE active = TRUE
      AND location_type IN ('WAREHOUSE', 'SHOP')
    ORDER BY location_type, name
  `);

  return result.rows;
}
