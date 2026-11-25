
import "dotenv/config";
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

// The test must use a separate Neon database branch.
const developmentUrl = process.env.DATABASE_URL;
const testUrl = process.env.SCREEN6_TEST_DATABASE_URL;

if (!testUrl) {
  throw new Error(
    "SCREEN6_TEST_DATABASE_URL is required"
  );
}

if (testUrl === developmentUrl) {
  throw new Error(
    "Refusing to test against the development database"
  );
}

// Set the test connection BEFORE importing database.js.
process.env.DATABASE_URL = testUrl;

const { pool } = await import("../config/database.js");

const {
  receivePurchaseOrder,
} = await import(
  "../repositories/purchase-order-workflow.repository.js"
);

async function getStock(branchId, productId) {
  const globalResult = await pool.query(
    `SELECT on_hand, moving_average_cost
     FROM stock_balances
     WHERE product_id = $1`,
    [productId]
  );

  const branchResult = await pool.query(
    `SELECT on_hand
     FROM branch_stock_balances
     WHERE branch_id = $1
       AND product_id = $2`,
    [branchId, productId]
  );

  return {
    global: Number(globalResult.rows[0]?.on_hand ?? 0),
    warehouse: Number(branchResult.rows[0]?.on_hand ?? 0),
    averageCost: Number(
      globalResult.rows[0]?.moving_average_cost ?? 0
    ),
  };
}

test(
  "Purchase-order receiving updates stock exactly once",
  async () => {
    try {
      // Find an existing warehouse.
      const branchResult = await pool.query(`
        SELECT id
        FROM branches
        WHERE location_type = 'WAREHOUSE'
          AND active = TRUE
        ORDER BY code
        LIMIT 1
      `);

      assert.equal(
        branchResult.rowCount,
        1,
        "A warehouse is required in the test branch"
      );

      const branchId = branchResult.rows[0].id;

      // Find an active supplier-product relationship.
      const catalogResult = await pool.query(`
        SELECT sp.supplier_id, sp.product_id
        FROM supplier_products sp
        JOIN products p ON p.id = sp.product_id
        WHERE sp.active = TRUE
          AND p.active = TRUE
        ORDER BY sp.supplier_id, sp.product_id
        LIMIT 1
      `);

      assert.equal(
        catalogResult.rowCount,
        1,
        "An active supplier product is required"
      );

      const { supplier_id, product_id } =
        catalogResult.rows[0];

      // Create a test OWNER, only on this isolated branch.
      const testUser = await pool.query(
        `
        INSERT INTO app_users (
          id, cognito_sub, display_name,
          role, is_active, created_at
        )
        VALUES ($1, $2, $3, 'OWNER', TRUE, NOW())
        RETURNING id
        `,
        [
          randomUUID(),
          `screen6-test-${randomUUID()}`,
          "Screen 6 Receiving Test",
        ]
      );

      const userId = testUser.rows[0].id;

      // Create a placed purchase order for 20 units.
      const poResult = await pool.query(
        `
        INSERT INTO purchase_orders (
          supplier_id, branch_id,
          created_by, status
        )
        VALUES ($1, $2, $3, 'PLACED')
        RETURNING id
        `,
        [supplier_id, branchId, userId]
      );

      const orderId = poResult.rows[0].id;

      await pool.query(
        `
        INSERT INTO purchase_order_items (
          purchase_order_id, product_id,
          ordered_qty, received_qty,
          purchase_unit_cost
        )
        VALUES ($1, $2, 20, 0, 25.50)
        `,
        [orderId, product_id]
      );

      const before = await getStock(
        branchId,
        product_id
      );

      // First delivery: 8 units.
      const first = await receivePurchaseOrder({
        orderId,
        userId,
        items: [{
          productId: product_id,
          totalReceivedQty: 8,
        }],
      });

      assert.equal(first.status, "PARTIAL");
      assert.equal(first.receivedNow, 8);
      assert.equal(first.alreadyProcessed, false);

      const afterFirst = await getStock(
        branchId,
        product_id
      );

      assert.equal(
        afterFirst.warehouse,
        before.warehouse + 8
      );

      assert.equal(
        afterFirst.global,
        before.global + 8
      );

      // Repeat the exact same confirmation.
      const repeated = await receivePurchaseOrder({
        orderId,
        userId,
        items: [{
          productId: product_id,
          totalReceivedQty: 8,
        }],
      });

      assert.equal(repeated.receivedNow, 0);
      assert.equal(repeated.alreadyProcessed, true);

      const afterRepeated = await getStock(
        branchId,
        product_id
      );

      assert.deepEqual(afterRepeated, afterFirst);

      // Finish the delivery: total received becomes 20.
      const final = await receivePurchaseOrder({
        orderId,
        userId,
        items: [{
          productId: product_id,
          totalReceivedQty: 20,
        }],
      });

      assert.equal(final.status, "RECEIVED");
      assert.equal(final.receivedNow, 12);

      const afterFinal = await getStock(
        branchId,
        product_id
      );

      assert.equal(
        afterFinal.warehouse,
        before.warehouse + 20
      );

      assert.equal(
        afterFinal.global,
        before.global + 20
      );

      // Check moving-average cost.
      const expectedAverage =
        (
          before.global * before.averageCost +
          20 * 25.5
        ) / (before.global + 20);

      assert.ok(
        Math.abs(
          afterFinal.averageCost - expectedAverage
        ) < 0.0001,
        "Moving-average cost is incorrect"
      );

      // Check receipt audit records.
      const movements = await pool.query(
        `
        SELECT
          COUNT(*)::int AS movement_count,
          SUM(quantity_delta)::int AS total_received
        FROM stock_movements
        WHERE reference_id = $1
          AND movement_type = 'RECEIPT'
        `,
        [orderId]
      );

      assert.equal(
        movements.rows[0].movement_count,
        2
      );

      assert.equal(
        movements.rows[0].total_received,
        20
      );

      // Confirm the database order quantities.
      const savedOrder = await pool.query(
        `
        SELECT po.status, poi.received_qty
        FROM purchase_orders po
        JOIN purchase_order_items poi
          ON poi.purchase_order_id = po.id
        WHERE po.id = $1
        `,
        [orderId]
      );

      assert.equal(
        savedOrder.rows[0].status,
        "RECEIVED"
      );

      assert.equal(
        savedOrder.rows[0].received_qty,
        20
      );

      // An excessive quantity must be rejected.
      await assert.rejects(
        receivePurchaseOrder({
          orderId,
          userId,
          items: [{
            productId: product_id,
            totalReceivedQty: 21,
          }],
        }),
        /exceeds ordered quantity/
      );

      const afterRejected = await getStock(
        branchId,
        product_id
      );

      assert.deepEqual(afterRejected, afterFinal);
    } finally {
      await pool.end();
    }
  }
);
