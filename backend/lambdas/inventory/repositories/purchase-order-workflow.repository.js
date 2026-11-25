
import { pool } from "../config/database.js";

function fail(message, statusCode = 400) {
  const error = new Error(message);
  error.statusCode = statusCode;
  throw error;
}

async function runTransaction(userId, operation) {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const user = await client.query(
      `SELECT id FROM app_users
       WHERE id = $1 AND role = 'OWNER'
         AND is_active = TRUE`,
      [userId]
    );

    if (user.rowCount !== 1) {
      fail("Active OWNER access required", 403);
    }

    const result = await operation(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function lockOrder(client, orderId) {
  const result = await client.query(
    `
    SELECT po.id, po.status, po.branch_id,
           b.code AS branch_code
    FROM purchase_orders po
    JOIN branches b ON b.id = po.branch_id
    WHERE po.id = $1
      AND b.location_type = 'WAREHOUSE'
    FOR UPDATE OF po
    `,
    [orderId]
  );

  if (result.rowCount !== 1) {
    fail("Purchase order not found", 404);
  }

  return result.rows[0];
}

export async function changePurchaseOrderStatus({
  orderId,
  userId,
  action,
  reason,
}) {
  return runTransaction(userId, async (client) => {
    const order = await lockOrder(client, orderId);

    const transitions = {
      submit: {
        from: "DRAFT",
        to: "SUBMITTED",
      },
      approve: {
        from: "SUBMITTED",
        to: "APPROVED",
      },
      reject: {
        from: "SUBMITTED",
        to: "REJECTED",
      },
      place: {
        from: "APPROVED",
        to: "PLACED",
      },
    };

    const transition = transitions[action];

    if (!transition) {
      fail("Unknown purchase-order action");
    }

    if (order.status !== transition.from) {
      fail(
        `Cannot ${action} an order in ${order.status} status`,
        409
      );
    }

    const isReview =
      action === "approve" || action === "reject";

    const result = await client.query(
      `
      UPDATE purchase_orders
      SET status = $2,
          reviewed_by = CASE
            WHEN $3 THEN $4::uuid
            ELSE reviewed_by
          END,
          reviewed_at = CASE
            WHEN $3 THEN NOW()
            ELSE reviewed_at
          END,
          decision_reason = CASE
            WHEN $3 THEN $5
            ELSE decision_reason
          END
      WHERE id = $1
      RETURNING id, status, reviewed_at
      `,
      [
        orderId,
        transition.to,
        isReview,
        userId,
        isReview ? reason : null,
      ]
    );

    return result.rows[0];
  });
}

export async function receivePurchaseOrder({
  orderId,
  userId,
  items,
}) {
  return runTransaction(userId, async (client) => {
    const order = await lockOrder(client, orderId);

    if (!["PLACED", "PARTIAL", "RECEIVED"].includes(
      order.status
    )) {
      fail(
        `Cannot receive an order in ${order.status} status`,
        409
      );
    }

    // Lock item quantities while processing this delivery.
    const itemResult = await client.query(
      `
      SELECT id, product_id, ordered_qty,
             received_qty, purchase_unit_cost
      FROM purchase_order_items
      WHERE purchase_order_id = $1
      ORDER BY product_id
      FOR UPDATE
      `,
      [orderId]
    );

    if (itemResult.rows.length === 0) {
      fail("Purchase order has no items", 409);
    }

    const currentItems = new Map(
      itemResult.rows.map((item) => [
        item.product_id.toLowerCase(),
        item,
      ])
    );

    // Validate every supplied target BEFORE updating stock.
    const changes = items.map((input) => {
      const item = currentItems.get(input.productId);
      if (!item) {
        fail("Product is not part of this purchase order");
      }

      const current = Number(item.received_qty);
      const ordered = Number(item.ordered_qty);
      const target = input.totalReceivedQty;

      if (target < current) {
        fail(
          "Received quantity cannot decrease",
          409
        );
      }

      if (target > ordered) {
        fail(
          "Received quantity exceeds ordered quantity",
          409
        );
      }

      return {
        ...item,
        target,
        delta: target - current,
      };
    });

    const hasNewStock = changes.some(
      (item) => item.delta > 0
    );

    // A repeated confirmation has no additional effect.
    if (!hasNewStock) {
      return {
        id: orderId,
        status: order.status,
        receivedNow: 0,
        alreadyProcessed: true,
      };
    }

    if (order.status === "RECEIVED") {
      fail("Purchase order is already fully received", 409);
    }

    let receivedNow = 0;

    for (const item of changes) {
      if (item.delta === 0) continue;

      const quantity = item.delta;
      receivedNow += quantity;

      await client.query(
        `
        UPDATE purchase_order_items
        SET received_qty = $2
        WHERE id = $1
        `,
        [item.id, item.target]
      );

      // Warehouse stock.
      await client.query(
        `
        INSERT INTO branch_stock_balances
          (branch_id, product_id, on_hand, reserved, version)
        VALUES ($1, $2, $3, 0, 1)
        ON CONFLICT (branch_id, product_id)
        DO UPDATE SET
          on_hand =
            branch_stock_balances.on_hand + EXCLUDED.on_hand,
          version = branch_stock_balances.version + 1
        `,
        [order.branch_id, item.product_id, quantity]
      );

      // Overall stock and weighted moving-average cost.
      await client.query(
        `
        INSERT INTO stock_balances
          (
            product_id, on_hand, reserved,
            moving_average_cost, version
          )
        VALUES ($1, $2, 0, $3, 1)
        ON CONFLICT (product_id)
        DO UPDATE SET
          moving_average_cost = (
            stock_balances.on_hand::numeric *
              stock_balances.moving_average_cost
            +
            EXCLUDED.on_hand::numeric *
              EXCLUDED.moving_average_cost
          ) / (
            stock_balances.on_hand +
            EXCLUDED.on_hand
          ),
          on_hand =
            stock_balances.on_hand + EXCLUDED.on_hand,
          version = stock_balances.version + 1
        `,
        [
          item.product_id,
          quantity,
          item.purchase_unit_cost,
        ]
      );

      // Audit trail.
      await client.query(
        `
        INSERT INTO stock_movements
          (
            product_id, movement_type, quantity_delta,
            reason, reference_id, actor_id, branch_id
          )
        VALUES ($1, 'RECEIPT', $2, $3, $4, $5, $6)
        `,
        [
          item.product_id,
          quantity,
          "Purchase order receiving",
          orderId,
          userId,
          order.branch_id,
        ]
      );
    }

    const remaining = await client.query(
      `
      SELECT COUNT(*)::int AS unfinished
      FROM purchase_order_items
      WHERE purchase_order_id = $1
        AND received_qty < ordered_qty
      `,
      [orderId]
    );

    const nextStatus =
      remaining.rows[0].unfinished === 0
        ? "RECEIVED"
        : "PARTIAL";

    await client.query(
      `
      UPDATE purchase_orders
      SET status = $2
      WHERE id = $1
      `,
      [orderId, nextStatus]
    );

    return {
      id: orderId,
      status: nextStatus,
      receivedNow,
      alreadyProcessed: false,
    };
  });
}
