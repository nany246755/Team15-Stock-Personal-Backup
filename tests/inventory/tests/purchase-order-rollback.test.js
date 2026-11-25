
import test from "node:test";
import assert from "node:assert/strict";

import { pool } from "../../../backend/lambdas/inventory/config/database.js";

import {
  receivePurchaseOrder,
} from "../../../backend/lambdas/inventory/repositories/purchase-order-workflow.repository.js";

const orderId = "00000000-0000-4000-8000-000000000001";
const userId = "00000000-0000-4000-8000-000000000002";
const productId = "00000000-0000-4000-8000-000000000003";
const branchId = "00000000-0000-4000-8000-000000000004";
const itemId = "00000000-0000-4000-8000-000000000005";

test("Receiving rolls back when audit insertion fails", async () => {
  const originalConnect = pool.connect;
  const executed = [];
  let released = false;

  const fakeClient = {
    async query(sql) {
      const statement = sql.trim().replace(/\s+/g, " ");
      executed.push(statement);

      if (statement === "BEGIN" ||
          statement === "ROLLBACK" ||
          statement === "COMMIT") {
        return { rows: [], rowCount: 0 };
      }

      if (statement.includes("FROM app_users")) {
        return {
          rows: [{ id: userId }],
          rowCount: 1,
        };
      }

      if (statement.includes("FROM purchase_orders po")) {
        return {
          rows: [{
            id: orderId,
            status: "PLACED",
            branch_id: branchId,
            branch_code: "CENTRAL_WAREHOUSE",
          }],
          rowCount: 1,
        };
      }

      if (statement.includes("FROM purchase_order_items")) {
        return {
          rows: [{
            id: itemId,
            product_id: productId,
            ordered_qty: 20,
            received_qty: 0,
            purchase_unit_cost: "25.50",
          }],
          rowCount: 1,
        };
      }

      if (statement.includes("INSERT INTO stock_movements")) {
        throw new Error("Simulated audit insertion failure");
      }

      return { rows: [], rowCount: 1 };
    },

    release() {
      released = true;
    },
  };

  try {
    // Replace the connection only for this isolated test.
    pool.connect = async () => fakeClient;

    await assert.rejects(
      receivePurchaseOrder({
        orderId,
        userId,
        items: [{
          productId,
          totalReceivedQty: 8,
        }],
      }),
      /Simulated audit insertion failure/
    );

    assert.ok(
      executed.some((sql) =>
        sql.includes("UPDATE purchase_order_items")
      ),
      "Receiving should begin updating the order"
    );

    assert.ok(
      executed.some((sql) =>
        sql.includes("INSERT INTO branch_stock_balances")
      ),
      "Receiving should attempt a warehouse stock update"
    );

    assert.ok(
      executed.some((sql) =>
        sql.includes("INSERT INTO stock_balances")
      ),
      "Receiving should attempt an overall stock update"
    );

    assert.ok(
      executed.includes("ROLLBACK"),
      "Transaction must roll back"
    );

    assert.ok(
      !executed.includes("COMMIT"),
      "Transaction must not commit"
    );

    assert.equal(released, true);
  } finally {
    pool.connect = originalConnect;
  }
});
