
import "dotenv/config";
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

// Safety: this test must NEVER use the normal development DB.
const normalDatabaseUrl = process.env.DATABASE_URL;
const testDatabaseUrl = process.env.SCREEN7_TEST_DATABASE_URL;

if (!testDatabaseUrl) {
  throw new Error(
    "SCREEN7_TEST_DATABASE_URL is required. " +
    "Use the isolated screen7-transfer-tests Neon branch."
  );
}

if (testDatabaseUrl === normalDatabaseUrl) {
  throw new Error(
    "Refusing to run: test database matches DATABASE_URL."
  );
}

// Set the isolated connection BEFORE loading database modules.
process.env.DATABASE_URL = testDatabaseUrl;

const { pool } = await import("../config/database.js");

const {
  insertStockTransfer,
  reviewStockTransfer,
  dispatchStockTransfer,
  receiveStockTransfer,
  completeStockTransfer,
} = await import(
  "../repositories/stock-transfer-workflow.repository.js"
);

async function readStock(productId) {
  const result = await pool.query(
    `
    SELECT
      (
        SELECT b.on_hand
        FROM branch_stock_balances b
        JOIN branches br ON br.id = b.branch_id
        WHERE br.code = 'CENTRAL_WAREHOUSE'
          AND b.product_id = $1
      ) AS warehouse,
      COALESCE((
        SELECT b.on_hand
        FROM branch_stock_balances b
        JOIN branches br ON br.id = b.branch_id
        WHERE br.code = 'MAIN'
          AND b.product_id = $1
      ), 0) AS shop,
      (
        SELECT s.on_hand
        FROM stock_balances s
        WHERE s.product_id = $1
      ) AS global_stock,
      (
        SELECT is_consistent
        FROM v_branch_stock_reconciliation
        WHERE product_id = $1
      ) AS consistent
    `,
    [productId]
  );

  const row = result.rows[0];

  return {
    warehouse: Number(row.warehouse),
    shop: Number(row.shop),
    global: Number(row.global_stock),
    consistent: row.consistent,
  };
}

test("Real Screen 7 stock transfer workflow", async () => {
  try {
    // Verify that our isolated test OWNER exists.
    const fixture = await pool.query(
      `
      SELECT
        p.id AS product_id,
        u.id AS owner_id,
        w.on_hand AS warehouse_on_hand,
        w.reserved AS warehouse_reserved,
        r.is_consistent
      FROM products p
      JOIN branches br
        ON br.code = 'CENTRAL_WAREHOUSE'
      JOIN branch_stock_balances w
        ON w.branch_id = br.id
        AND w.product_id = p.id
      JOIN stock_balances s
        ON s.product_id = p.id
      JOIN v_branch_stock_reconciliation r
        ON r.product_id = p.id
      JOIN app_users u
        ON u.cognito_sub = 'screen7-transfer-tests-owner'
        AND u.role = 'OWNER'
        AND u.is_active = TRUE
      WHERE p.sku = 'HOU-001'
        AND p.active = TRUE
      `
    );

    assert.equal(
      fixture.rowCount,
      1,
      "Isolated OWNER and Shampoo balance must exist"
    );

    const {
      product_id: productId,
      owner_id: ownerId,
      warehouse_on_hand: warehouseOnHand,
      warehouse_reserved: warehouseReserved,
      is_consistent: isConsistent,
    } = fixture.rows[0];

    assert.equal(
      isConsistent,
      true,
      "Stock must be reconciled before testing"
    );

    assert.ok(
      Number(warehouseOnHand) -
        Number(warehouseReserved) >= 10,
      "At least 10 unreserved warehouse units required"
    );

    const before = await readStock(productId);

    // 1. CREATE DRAFT
    const transfer = await insertStockTransfer({
      requestId: `TR-S7-${randomUUID()}`,
      transferKind: "REPLENISHMENT",
      fromCode: "CENTRAL_WAREHOUSE",
      toCode: "MAIN",
      items: [
        {
          productId,
          quantity: 10,
        },
      ],
      userId: ownerId,
    });

    assert.equal(transfer.status, "DRAFT");
    console.log("PASS: Transfer created as DRAFT");

    // 2. APPROVE
    const approved = await reviewStockTransfer({
      transferId: transfer.id,
      action: "approve",
      userId: ownerId,
    });

    assert.equal(approved.status, "APPROVED");
    console.log("PASS: OWNER approved transfer");

    // 3. DISPATCH TEN UNITS
    const dispatched = await dispatchStockTransfer({
      transferId: transfer.id,
      userId: ownerId,
    });

    assert.equal(dispatched.status, "DISPATCHED");
    assert.equal(dispatched.dispatchedNow, 10);

    const afterDispatch = await readStock(productId);

    assert.equal(
      afterDispatch.warehouse,
      before.warehouse - 10
    );

    assert.equal(afterDispatch.shop, before.shop);

    assert.equal(
      afterDispatch.global,
      before.global - 10
    );

    assert.equal(afterDispatch.consistent, true);
    console.log("PASS: Dispatch deducted stock once");

    // 4. RECEIVE EIGHT UNITS
    const partial = await receiveStockTransfer({
      transferId: transfer.id,
      userId: ownerId,
      items: [
        {
          productId,
          totalReceivedQty: 8,
          totalLostQty: 0,
        },
      ],
    });

    assert.equal(partial.status, "PARTIAL");
    assert.equal(partial.receivedNow, 8);

    const afterPartial = await readStock(productId);

    assert.equal(
      afterPartial.shop,
      before.shop + 8
    );

    assert.equal(
      afterPartial.global,
      before.global - 2
    );

    assert.equal(afterPartial.consistent, true);
    console.log("PASS: Partial receipt credited eight");

    // 5. REJECT AN OVERSIZED RECEIPT
    await assert.rejects(
      () =>
        receiveStockTransfer({
          transferId: transfer.id,
          userId: ownerId,
          items: [
            {
              productId,
              totalReceivedQty: 11,
              totalLostQty: 0,
            },
          ],
        }),
      /exceed dispatched stock/
    );

    assert.deepEqual(
      await readStock(productId),
      afterPartial
    );

    console.log("PASS: Over-receiving rejected");

    // 6. REPEAT THE SAME CUMULATIVE RECEIPT
    const repeated = await receiveStockTransfer({
      transferId: transfer.id,
      userId: ownerId,
      items: [
        {
          productId,
          totalReceivedQty: 8,
          totalLostQty: 0,
        },
      ],
    });

    assert.equal(repeated.alreadyProcessed, true);
    assert.equal(repeated.receivedNow, 0);

    assert.deepEqual(
      await readStock(productId),
      afterPartial
    );

    console.log("PASS: Duplicate receipt added nothing");

    // 7. RECEIVE THE FINAL TWO UNITS
    const fullyReceived = await receiveStockTransfer({
      transferId: transfer.id,
      userId: ownerId,
      items: [
        {
          productId,
          totalReceivedQty: 10,
          totalLostQty: 0,
        },
      ],
    });

    assert.equal(fullyReceived.status, "RECEIVED");
    assert.equal(fullyReceived.receivedNow, 2);

    const afterFull = await readStock(productId);

    assert.equal(
      afterFull.warehouse,
      before.warehouse - 10
    );

    assert.equal(
      afterFull.shop,
      before.shop + 10
    );

    assert.equal(afterFull.global, before.global);
    assert.equal(afterFull.consistent, true);

    console.log("PASS: Final receipt reconciled stock");

    // 8. COMPLETE
    const completed = await completeStockTransfer({
      transferId: transfer.id,
      userId: ownerId,
    });

    assert.equal(completed.status, "COMPLETED");
    console.log("PASS: Transfer completed");

    // 9. CHECK THE AUDIT MOVEMENTS
    const movements = await pool.query(
      `
      SELECT movement_type, quantity_delta
      FROM stock_movements
      WHERE reference_id = $1
      ORDER BY created_at, id
      `,
      [transfer.id]
    );

    const outgoing = movements.rows.filter(
      (row) => row.movement_type === "TRANSFER_OUT"
    );

    const incoming = movements.rows.filter(
      (row) => row.movement_type === "TRANSFER_IN"
    );

    assert.equal(movements.rowCount, 3);
    assert.equal(outgoing.length, 1);
    assert.equal(incoming.length, 2);

    assert.equal(
      Number(outgoing[0].quantity_delta),
      -10
    );

    assert.equal(
      incoming.reduce(
        (sum, row) => sum + Number(row.quantity_delta),
        0
      ),
      10
    );

    console.log("PASS: Stock movements audited correctly");

    // 10. CHECK TRANSACTION ROLLBACK
    const rollbackTransfer = await insertStockTransfer({
      requestId: `TR-S7-ROLLBACK-${randomUUID()}`,
      transferKind: "REPLENISHMENT",
      fromCode: "CENTRAL_WAREHOUSE",
      toCode: "MAIN",
      items: [
        {
          productId,
          quantity: 10000,
        },
      ],
      userId: ownerId,
    });

    await reviewStockTransfer({
      transferId: rollbackTransfer.id,
      action: "approve",
      userId: ownerId,
    });

    const beforeFailedDispatch = await readStock(
      productId
    );

    await assert.rejects(
      () =>
        dispatchStockTransfer({
          transferId: rollbackTransfer.id,
          userId: ownerId,
        }),
      /Insufficient available source stock/
    );

    assert.deepEqual(
      await readStock(productId),
      beforeFailedDispatch
    );

    const rollbackCheck = await pool.query(
      `
      SELECT
        st.status,
        sti.dispatched_qty,
        (
          SELECT COUNT(*)::int
          FROM stock_movements m
          WHERE m.reference_id = st.id
        ) AS movement_count
      FROM stock_transfers st
      JOIN stock_transfer_items sti
        ON sti.transfer_id = st.id
      WHERE st.id = $1
      `,
      [rollbackTransfer.id]
    );

    assert.equal(
      rollbackCheck.rows[0].status,
      "APPROVED"
    );

    assert.equal(
      Number(rollbackCheck.rows[0].dispatched_qty),
      0
    );

    assert.equal(
      Number(rollbackCheck.rows[0].movement_count),
      0
    );

    console.log("PASS: Failed dispatch rolled back");
  } finally {
    await pool.end();
  }
});
