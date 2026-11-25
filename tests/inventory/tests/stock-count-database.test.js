import "dotenv/config";
import test from "node:test";
import assert from "node:assert/strict";

// SAFETY: Never run this against the shared development DB.
const developmentUrl = process.env.DATABASE_URL;
const isolatedUrl = process.env.SCREEN8_TEST_DATABASE_URL;

if (!isolatedUrl) {
  throw new Error(
    "SCREEN8_TEST_DATABASE_URL is required. " +
    "Use the screen8-count-tests Neon branch."
  );
}

let testHost;

try {
  testHost = new URL(isolatedUrl).host;
} catch {
  throw new Error("Invalid Screen 8 test database URL");
}

if (developmentUrl) {
  if (isolatedUrl === developmentUrl) {
    throw new Error(
      "Refusing to use the normal development database"
    );
  }

  if (new URL(developmentUrl).host === testHost) {
    throw new Error(
      "Test and development database hosts match. " +
      "Check your Neon branch connection string."
    );
  }
}

// Set this BEFORE importing the database connection.
process.env.DATABASE_URL = isolatedUrl;

const { pool } = await import("../../../backend/lambdas/inventory/config/database.js");

const {
  insertStockCount,
  reviewStockCount,
} = await import(
  "../../../backend/lambdas/inventory/repositories/stock-count-workflow.repository.js"
);

async function readBalance(productId, branchId) {
  const result = await pool.query(
    `
    SELECT
      b.on_hand AS branch_stock,
      b.reserved AS branch_reserved,
      g.on_hand AS global_stock,
      g.reserved AS global_reserved,
      r.is_consistent
    FROM branch_stock_balances b
    JOIN stock_balances g
      ON g.product_id = b.product_id
    JOIN v_branch_stock_reconciliation r
      ON r.product_id = b.product_id
    WHERE b.branch_id = $1
      AND b.product_id = $2
    `,
    [branchId, productId]
  );

  assert.equal(
    result.rowCount,
    1,
    "Required stock balance must exist"
  );

  const row = result.rows[0];

  return {
    branch: Number(row.branch_stock),
    reserved: Number(row.branch_reserved),
    global: Number(row.global_stock),
    globalReserved: Number(row.global_reserved),
    consistent: row.is_consistent,
  };
}

async function readCount(countId) {
  const result = await pool.query(
    `
    SELECT
      status,
      expected_qty,
      counted_qty,
      reviewed_by,
      reviewed_at
    FROM stock_counts
    WHERE id = $1
    `,
    [countId]
  );

  assert.equal(result.rowCount, 1);
  return result.rows[0];
}

async function readMovements(countId) {
  const result = await pool.query(
    `
    SELECT movement_type, quantity_delta
    FROM stock_movements
    WHERE reference_id = $1
    ORDER BY created_at, id
    `,
    [countId]
  );

  return result.rows;
}

async function readAudit(countId) {
  const result = await pool.query(
    `
    SELECT operation
    FROM audit_log
    WHERE entity_type = 'STOCK_COUNT'
      AND entity_id = $1
    ORDER BY created_at, id
    `,
    [countId]
  );

  return result.rows.map((row) => row.operation);
}

// Simulate an intervening stock movement.
// This function is used ONLY on the isolated test branch.
async function simulateExternalSale({
  productId,
  branchId,
  ownerId,
}) {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const branch = await client.query(
      `
      UPDATE branch_stock_balances
      SET on_hand = on_hand - 1,
          version = version + 1
      WHERE branch_id = $1
        AND product_id = $2
        AND on_hand - reserved >= 1
      RETURNING on_hand
      `,
      [branchId, productId]
    );

    assert.equal(branch.rowCount, 1);

    const global = await client.query(
      `
      UPDATE stock_balances
      SET on_hand = on_hand - 1,
          version = version + 1
      WHERE product_id = $1
        AND on_hand - reserved >= 1
      RETURNING on_hand
      `,
      [productId]
    );

    assert.equal(global.rowCount, 1);

    await client.query(
      `
      INSERT INTO stock_movements (
        product_id,
        movement_type,
        quantity_delta,
        reason,
        actor_id,
        branch_id
      )
      VALUES (
        $1,
        'SALE',
        -1,
        'Screen 8 isolated test: simulated intervening sale',
        $2,
        $3
      )
      `,
      [productId, ownerId, branchId]
    );

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

test("Real Screen 8 stock count and audit workflow", async () => {
  try {
    // Find the active test OWNER and warehouse Shampoo.
    const fixture = await pool.query(
      `
      SELECT
        p.id AS product_id,
        b.id AS branch_id,
        u.id AS owner_id
      FROM products p
      JOIN branches b
        ON b.code = 'CENTRAL_WAREHOUSE'
      JOIN app_users u
        ON u.cognito_sub = 'screen8-count-tests-owner'
       AND u.role = 'OWNER'
       AND u.is_active = TRUE
      WHERE p.sku = 'HOU-001'
        AND p.active = TRUE
        AND b.active = TRUE
      `
    );

    assert.equal(
      fixture.rowCount,
      1,
      "Screen 8 test fixtures must exist"
    );

    const {
      product_id: productId,
      branch_id: branchId,
      owner_id: ownerId,
    } = fixture.rows[0];

    const before = await readBalance(
      productId,
      branchId
    );

    assert.equal(
      before.consistent,
      true,
      "Inventory must be reconciled before testing"
    );

    assert.ok(
      before.branch - before.reserved >= 10,
      "At least 10 available Shampoo units required"
    );

    // Ensure a previously interrupted test did not
    // leave a pending count for this same product.
    const pending = await pool.query(
      `
      SELECT COUNT(*)::int AS total
      FROM stock_counts
      WHERE branch_id = $1
        AND product_id = $2
        AND status = 'PENDING'
      `,
      [branchId, productId]
    );

    assert.equal(
      pending.rows[0].total,
      0,
      "An existing pending count must be reviewed first"
    );

    // ========================================
    // 1. Submit a shortage of three units.
    // ========================================
    const shortage = await insertStockCount({
      branchCode: "CENTRAL_WAREHOUSE",
      productId,
      countedQty: before.branch - 3,
      reason: "Screen 8 test: three units missing",
      userId: ownerId,
    });

    assert.equal(shortage.status, "PENDING");
    assert.equal(shortage.expectedQty, before.branch);
    assert.equal(shortage.variance, -3);

    // Submission must not change inventory.
    assert.deepEqual(
      await readBalance(productId, branchId),
      before
    );

    assert.equal(
      (await readMovements(shortage.id)).length,
      0
    );

    console.log("PASS: Count submitted without stock changes");

    // ========================================
    // 2. Approve shortage.
    // ========================================
    const approvedShortage = await reviewStockCount({
      countId: shortage.id,
      action: "approve",
      reviewNote: "Verified physical shortage",
      userId: ownerId,
    });

    assert.equal(approvedShortage.status, "APPROVED");
    assert.equal(approvedShortage.adjustedNow, -3);

    const afterShortage = await readBalance(
      productId,
      branchId
    );

    assert.equal(
      afterShortage.branch,
      before.branch - 3
    );

    assert.equal(
      afterShortage.global,
      before.global - 3
    );

    assert.equal(afterShortage.consistent, true);

    const shortageMovements = await readMovements(
      shortage.id
    );

    assert.equal(shortageMovements.length, 1);
    assert.equal(
      shortageMovements[0].movement_type,
      "CORRECTION"
    );
    assert.equal(
      Number(shortageMovements[0].quantity_delta),
      -3
    );

    assert.deepEqual(
      await readAudit(shortage.id),
      [
        "STOCK_COUNT_SUBMITTED",
        "STOCK_COUNT_APPROVED",
      ]
    );

    console.log("PASS: Shortage deducted and audited");

    // ========================================
    // 3. Prevent duplicate approval.
    // ========================================
    await assert.rejects(
      () =>
        reviewStockCount({
          countId: shortage.id,
          action: "approve",
          userId: ownerId,
        }),
      /Only PENDING stock counts can be reviewed/
    );

    assert.deepEqual(
      await readBalance(productId, branchId),
      afterShortage
    );

    assert.equal(
      (await readMovements(shortage.id)).length,
      1
    );

    console.log("PASS: Duplicate approval rejected");

    // ========================================
    // 4. Submit and approve an overage of five.
    // ========================================
    const overage = await insertStockCount({
      branchCode: "CENTRAL_WAREHOUSE",
      productId,
      countedQty: afterShortage.branch + 5,
      reason: "Screen 8 test: five extra units",
      userId: ownerId,
    });

    const approvedOverage = await reviewStockCount({
      countId: overage.id,
      action: "approve",
      reviewNote: "Verified extra stock",
      userId: ownerId,
    });

    assert.equal(approvedOverage.status, "APPROVED");
    assert.equal(approvedOverage.adjustedNow, 5);

    const afterOverage = await readBalance(
      productId,
      branchId
    );

    assert.equal(
      afterOverage.branch,
      afterShortage.branch + 5
    );

    assert.equal(
      afterOverage.global,
      afterShortage.global + 5
    );

    assert.equal(afterOverage.consistent, true);

    const overageMovements = await readMovements(
      overage.id
    );

    assert.equal(overageMovements.length, 1);
    assert.equal(
      overageMovements[0].movement_type,
      "CORRECTION"
    );
    assert.equal(
      Number(overageMovements[0].quantity_delta),
      5
    );

    console.log("PASS: Overage added and audited");

    // ========================================
    // 5. Reject a stock count.
    // ========================================
    const rejectedCount = await insertStockCount({
      branchCode: "CENTRAL_WAREHOUSE",
      productId,
      countedQty: afterOverage.branch - 1,
      reason: "Screen 8 test: disputed shortage",
      userId: ownerId,
    });

    const rejected = await reviewStockCount({
      countId: rejectedCount.id,
      action: "reject",
      reviewNote: "Count was inaccurate",
      userId: ownerId,
    });

    assert.equal(rejected.status, "REJECTED");
    assert.equal(rejected.adjustedNow, 0);

    assert.deepEqual(
      await readBalance(productId, branchId),
      afterOverage
    );

    assert.equal(
      (await readMovements(rejectedCount.id)).length,
      0
    );

    assert.deepEqual(
      await readAudit(rejectedCount.id),
      [
        "STOCK_COUNT_SUBMITTED",
        "STOCK_COUNT_REJECTED",
      ]
    );

    console.log("PASS: Rejection preserved inventory");

    // ========================================
    // 6. Detect stock changed since counting.
    // ========================================
    const staleCount = await insertStockCount({
      branchCode: "CENTRAL_WAREHOUSE",
      productId,
      countedQty: afterOverage.branch - 2,
      reason: "Screen 8 test: stale count",
      userId: ownerId,
    });

    // Simulate another legitimate stock change.
    await simulateExternalSale({
      productId,
      branchId,
      ownerId,
    });

    const afterSale = await readBalance(
      productId,
      branchId
    );

    assert.equal(
      afterSale.branch,
      afterOverage.branch - 1
    );

    assert.equal(
      afterSale.global,
      afterOverage.global - 1
    );

    assert.equal(afterSale.consistent, true);

    await assert.rejects(
      () =>
        reviewStockCount({
          countId: staleCount.id,
          action: "approve",
          userId: ownerId,
        }),
      /Stock changed since the count was submitted/
    );

    // The failed approval must not cause another
    // inventory adjustment or CORRECTION movement.
    assert.deepEqual(
      await readBalance(productId, branchId),
      afterSale
    );

    assert.equal(
      (await readMovements(staleCount.id)).length,
      0
    );

    assert.equal(
      (await readCount(staleCount.id)).status,
      "PENDING"
    );

    // Close the stale count without changing stock.
    await reviewStockCount({
      countId: staleCount.id,
      action: "reject",
      reviewNote: "Superseded by newer stock activity",
      userId: ownerId,
    });

    console.log("PASS: Stale approval safely rolled back");

    // ========================================
    // 7. Prevent reducing below reserved stock.
    // ========================================
    const reservedCount = await insertStockCount({
      branchCode: "CENTRAL_WAREHOUSE",
      productId,
      countedQty: afterSale.reserved - 1,
      reason: "Screen 8 test: reservation protection",
      userId: ownerId,
    });

    await assert.rejects(
      () =>
        reviewStockCount({
          countId: reservedCount.id,
          action: "approve",
          userId: ownerId,
        }),
      /Counted stock cannot be below reserved stock/
    );

    assert.deepEqual(
      await readBalance(productId, branchId),
      afterSale
    );

    assert.equal(
      (await readMovements(reservedCount.id)).length,
      0
    );

    // Close this rejected test attempt as well.
    await reviewStockCount({
      countId: reservedCount.id,
      action: "reject",
      reviewNote: "Would violate reserved inventory",
      userId: ownerId,
    });

    console.log("PASS: Reserved stock protected");
    console.log("PASS: Screen 8 inventory reconciliation");
  } finally {
    await pool.end();
  }
});
