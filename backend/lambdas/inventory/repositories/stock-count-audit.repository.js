
import { query } from "../config/database.js";

// Summary of physical stock counts.
export async function findStockCountSummary(branchCode) {
  const result = await query(
    `
    SELECT
      COUNT(*)::int AS "totalCounts",

      COUNT(*) FILTER (
        WHERE sc.status = 'PENDING'
      )::int AS "pending",

      COUNT(*) FILTER (
        WHERE sc.status = 'APPROVED'
      )::int AS "approved",

      COUNT(*) FILTER (
        WHERE sc.status = 'REJECTED'
      )::int AS "rejected",

      COUNT(*) FILTER (
        WHERE sc.counted_qty <> sc.expected_qty
      )::int AS "discrepancies"

    FROM stock_counts sc
    JOIN branches b
      ON b.id = sc.branch_id

    WHERE (
      $1::text IS NULL
      OR b.code = $1
    )
    `,
    [branchCode]
  );

  return result.rows[0];
}

// Recent physical stock counts.
export async function findStockCounts(branchCode) {
  const result = await query(
    `
    SELECT
      sc.id,
      sc.product_id AS "productId",
      p.sku,
      p.name AS "productName",

      b.code AS "branchCode",
      b.name AS "branchName",

      sc.expected_qty AS "expectedQty",
      sc.counted_qty AS "countedQty",

      (
        sc.counted_qty - sc.expected_qty
      ) AS variance,

      sc.status,
      sc.reason,

      requester.display_name AS "requestedBy",
      reviewer.display_name AS "reviewedBy",

      sc.created_at AS "createdAt",
      sc.reviewed_at AS "reviewedAt"

    FROM stock_counts sc

    JOIN products p
      ON p.id = sc.product_id

    JOIN branches b
      ON b.id = sc.branch_id

    LEFT JOIN app_users requester
      ON requester.id = sc.requested_by

    LEFT JOIN app_users reviewer
      ON reviewer.id = sc.reviewed_by

    WHERE (
      $1::text IS NULL
      OR b.code = $1
    )

    ORDER BY sc.created_at DESC, sc.id DESC
    LIMIT 100
    `,
    [branchCode]
  );

  return result.rows;
}

// Audit trail for inventory operations.
export async function findInventoryAuditEvents(branchCode) {
  const result = await query(
    `
    SELECT
      a.id,
      a.operation,
      a.entity_type AS "entityType",
      a.entity_id AS "entityId",

      b.code AS "branchCode",
      b.name AS "branchName",

      u.display_name AS "actorName",

      a.created_at AS "createdAt"

    FROM audit_log a

    LEFT JOIN branches b
      ON b.id = a.branch_id

    LEFT JOIN app_users u
      ON u.id = a.actor_id

    WHERE (
      $1::text IS NULL
      OR b.code = $1
    )

    ORDER BY a.created_at DESC, a.id DESC
    LIMIT 50
    `,
    [branchCode]
  );

  return result.rows;
}

// Normal inventory movement history.
export async function findInventoryMovements(branchCode) {
  const result = await query(
    `
    SELECT
      m.id,
      m.product_id AS "productId",

      p.sku,
      p.name AS "productName",

      b.code AS "branchCode",
      b.name AS "branchName",

      m.movement_type AS "movementType",
      m.quantity_delta AS "quantityDelta",
      m.reason,
      m.reference_id AS "referenceId",

      u.display_name AS "actorName",
      m.created_at AS "createdAt"

    FROM stock_movements m

    JOIN products p
      ON p.id = m.product_id

    JOIN branches b
      ON b.id = m.branch_id

    LEFT JOIN app_users u
      ON u.id = m.actor_id

    WHERE (
      $1::text IS NULL
      OR b.code = $1
    )

    ORDER BY m.created_at DESC, m.id DESC
    LIMIT 50
    `,
    [branchCode]
  );

  return result.rows;
}

// Damaged stock movement history.
export async function findDamagedStockMovements(branchCode) {
  const result = await query(
    `
    SELECT
      m.id,
      m.product_id AS "productId",

      p.sku,
      p.name AS "productName",

      b.code AS "branchCode",
      b.name AS "branchName",

      m.movement_kind AS "movementKind",
      m.quantity_delta AS "quantityDelta",
      m.reference_id AS "referenceId",

      u.display_name AS "actorName",
      m.created_at AS "createdAt"

    FROM damaged_stock_movements m

    JOIN products p
      ON p.id = m.product_id

    JOIN branches b
      ON b.id = m.location_id

    LEFT JOIN app_users u
      ON u.id = m.actor_id

    WHERE (
      $1::text IS NULL
      OR b.code = $1
    )

    ORDER BY m.created_at DESC, m.id DESC
    LIMIT 50
    `,
    [branchCode]
  );

  return result.rows;
}

// Available warehouse and shop locations.
export async function findAuditLocations() {
  const result = await query(
    `
    SELECT
      id,
      code,
      name,
      location_type AS "locationType"

    FROM branches

    WHERE active = TRUE
      AND location_type IN ('WAREHOUSE', 'SHOP')

    ORDER BY location_type, name
    `
  );

  return result.rows;
}
