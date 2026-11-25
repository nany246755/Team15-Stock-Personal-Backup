
import { pool } from "../config/database.js";

function httpError(message, statusCode = 400) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

async function withTransaction(operation) {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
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

async function requireActiveOwner(client, userId) {
  const result = await client.query(
    `
    SELECT id
    FROM app_users
    WHERE id = $1
      AND role = 'OWNER'
      AND is_active = TRUE
    `,
    [userId]
  );

  if (result.rowCount !== 1) {
    throw httpError("Active OWNER access required", 403);
  }
}

export async function insertStockTransfer({
  requestId,
  transferKind,
  fromCode,
  toCode,
  items,
  userId,
}) {
  return withTransaction(async (client) => {
    await requireActiveOwner(client, userId);

    const locations = await client.query(
      `
      SELECT id, code, location_type
      FROM branches
      WHERE code = ANY($1::text[])
        AND active = TRUE
      `,
      [[fromCode, toCode]]
    );

    const from = locations.rows.find(
      (location) => location.code === fromCode
    );

    const to = locations.rows.find(
      (location) => location.code === toCode
    );

    if (!from || !to) {
      throw httpError(
        "Source or destination branch not found",
        404
      );
    }

    const validDirection =
      transferKind === "REPLENISHMENT"
        ? from.location_type === "WAREHOUSE" &&
          to.location_type === "SHOP"
        : from.location_type === "SHOP" &&
          to.location_type === "WAREHOUSE";

    if (!validDirection || from.id === to.id) {
      throw httpError("Invalid transfer direction", 400);
    }

    const productIds = items.map(
      (item) => item.productId
    );

    const products = await client.query(
      `
      SELECT id
      FROM products
      WHERE id = ANY($1::uuid[])
        AND active = TRUE
      `,
      [productIds]
    );

    if (products.rowCount !== items.length) {
      throw httpError(
        "One or more products are invalid or inactive",
        400
      );
    }

    const header = await client.query(
      `
      INSERT INTO stock_transfers (
        request_id,
        from_branch_id,
        to_branch_id,
        transfer_kind,
        requested_by,
        status
      )
      VALUES ($1, $2, $3, $4, $5, 'DRAFT')
      ON CONFLICT (request_id) DO NOTHING
      RETURNING id, request_id, status, transfer_kind,
                created_at
      `,
      [
        requestId,
        from.id,
        to.id,
        transferKind,
        userId,
      ]
    );

    if (header.rowCount !== 1) {
      throw httpError(
        "Transfer request ID already exists",
        409
      );
    }

    const transfer = header.rows[0];

    for (const item of items) {
      await client.query(
        `
        INSERT INTO stock_transfer_items (
          transfer_id,
          product_id,
          quantity,
          dispatched_qty,
          received_qty,
          lost_qty
        )
        VALUES ($1, $2, $3, 0, 0, 0)
        `,
        [
          transfer.id,
          item.productId,
          item.quantity,
        ]
      );
    }

    return {
      id: transfer.id,
      requestId: transfer.request_id,
      status: transfer.status,
      transferKind: transfer.transfer_kind,
      createdAt: transfer.created_at,
    };
  });
}

export async function reviewStockTransfer({
  transferId,
  action,
  userId,
}) {
  return withTransaction(async (client) => {
    await requireActiveOwner(client, userId);

    const existing = await client.query(
      `
      SELECT id, status
      FROM stock_transfers
      WHERE id = $1
      FOR UPDATE
      `,
      [transferId]
    );

    if (existing.rowCount !== 1) {
      throw httpError("Transfer not found", 404);
    }

    if (existing.rows[0].status !== "DRAFT") {
      throw httpError(
        "Only DRAFT transfers can be reviewed",
        409
      );
    }

    const items = await client.query(
      `
      SELECT COUNT(*)::int AS item_count
      FROM stock_transfer_items
      WHERE transfer_id = $1
      `,
      [transferId]
    );

    if (items.rows[0].item_count === 0) {
      throw httpError(
        "Cannot review a transfer without items",
        409
      );
    }

    const nextStatus =
      action === "approve" ? "APPROVED" : "REJECTED";

    const result = await client.query(
      `
      UPDATE stock_transfers
      SET status = $2,
          approved_by = CASE
            WHEN $2 = 'APPROVED' THEN $3::uuid
            ELSE NULL
          END
      WHERE id = $1
      RETURNING id, request_id, status, approved_by
      `,
      [transferId, nextStatus, userId]
    );

    return {
      id: result.rows[0].id,
      requestId: result.rows[0].request_id,
      status: result.rows[0].status,
      approvedBy: result.rows[0].approved_by,
    };
  });
}

async function lockTransfer(client, transferId) {
  const result = await client.query(
    `
    SELECT id, status, transfer_kind,
           from_branch_id, to_branch_id
    FROM stock_transfers
    WHERE id = $1
    FOR UPDATE
    `,
    [transferId]
  );

  if (result.rowCount !== 1) {
    throw httpError("Transfer not found", 404);
  }

  return result.rows[0];
}

async function readTransferItems(client, transferId) {
  const result = await client.query(
    `
    SELECT product_id, quantity, dispatched_qty,
           received_qty, lost_qty
    FROM stock_transfer_items
    WHERE transfer_id = $1
    ORDER BY product_id
    FOR UPDATE
    `,
    [transferId]
  );

  if (result.rows.length === 0) {
    throw httpError("Transfer has no items", 409);
  }

  return result.rows;
}

async function recordMovement(
  client,
  transfer,
  productId,
  quantityDelta,
  movementType,
  branchId,
  userId
) {
  await client.query(
    `
    INSERT INTO stock_movements (
      product_id, movement_type, quantity_delta,
      reason, reference_id, actor_id, branch_id
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7)
    `,
    [
      productId,
      movementType,
      quantityDelta,
      "Stock transfer",
      transfer.id,
      userId,
      branchId,
    ]
  );
}

// Dispatch every requested unit in one transaction.
export async function dispatchStockTransfer({
  transferId,
  userId,
}) {
  return withTransaction(async (client) => {
    await requireActiveOwner(client, userId);

    const transfer = await lockTransfer(
      client,
      transferId
    );

    if (transfer.transfer_kind !== "REPLENISHMENT") {
      throw httpError(
        "Damaged returns require a separate stock workflow",
        409
      );
    }

    if (transfer.status !== "APPROVED") {
      throw httpError(
        "Only APPROVED transfers can be dispatched",
        409
      );
    }

    const items = await readTransferItems(
      client,
      transferId
    );

    let totalDispatched = 0;

    for (const item of items) {
      const quantity = Number(item.quantity);

      if (
        Number(item.dispatched_qty) !== 0 ||
        Number(item.received_qty) !== 0 ||
        Number(item.lost_qty) !== 0
      ) {
        throw httpError(
          "Transfer contains previously processed quantities",
          409
        );
      }

      // Deduct from the warehouse, but never use reserved units.
      const source = await client.query(
        `
        UPDATE branch_stock_balances
        SET on_hand = on_hand - $3,
            version = version + 1
        WHERE branch_id = $1
          AND product_id = $2
          AND on_hand - reserved >= $3
        RETURNING on_hand
        `,
        [
          transfer.from_branch_id,
          item.product_id,
          quantity,
        ]
      );

      if (source.rowCount !== 1) {
        throw httpError(
          "Insufficient available source stock",
          409
        );
      }

      // Global on-hand represents stock physically at branches.
      const global = await client.query(
        `
        UPDATE stock_balances
        SET on_hand = on_hand - $2,
            version = version + 1
        WHERE product_id = $1
          AND on_hand - reserved >= $2
        RETURNING on_hand
        `,
        [item.product_id, quantity]
      );

      if (global.rowCount !== 1) {
        throw httpError(
          "Insufficient available global stock",
          409
        );
      }

      await client.query(
        `
        UPDATE stock_transfer_items
        SET dispatched_qty = $3
        WHERE transfer_id = $1
          AND product_id = $2
        `,
        [transferId, item.product_id, quantity]
      );

      await recordMovement(
        client,
        transfer,
        item.product_id,
        -quantity,
        "TRANSFER_OUT",
        transfer.from_branch_id,
        userId
      );

      totalDispatched += quantity;
    }

    await client.query(
      `
      UPDATE stock_transfers
      SET status = 'DISPATCHED',
          dispatched_by = $2,
          dispatched_at = NOW()
      WHERE id = $1
      `,
      [transferId, userId]
    );

    return {
      id: transferId,
      status: "DISPATCHED",
      dispatchedNow: totalDispatched,
    };
  });
}

// Receiving uses cumulative totals to avoid double counting.
export async function receiveStockTransfer({
  transferId,
  userId,
  items,
}) {
  return withTransaction(async (client) => {
    await requireActiveOwner(client, userId);

    const transfer = await lockTransfer(
      client,
      transferId
    );

    if (transfer.transfer_kind !== "REPLENISHMENT") {
      throw httpError(
        "Damaged returns require a separate stock workflow",
        409
      );
    }

    if (
      !["DISPATCHED", "PARTIAL"].includes(transfer.status)
    ) {
      throw httpError(
        "Transfer is not awaiting receipt",
        409
      );
    }

    const currentItems = await readTransferItems(
      client,
      transferId
    );

    const itemMap = new Map(
      currentItems.map((item) => [
        item.product_id.toLowerCase(),
        item,
      ])
    );

    // Validate all quantities before modifying stock.
    const changes = items.map((input) => {
      const current = itemMap.get(input.productId);

      if (!current) {
        throw httpError(
          "Product does not belong to this transfer"
        );
      }

      const dispatched = Number(current.dispatched_qty);
      const oldReceived = Number(current.received_qty);
      const oldLost = Number(current.lost_qty);

      if (
        input.totalReceivedQty < oldReceived ||
        input.totalLostQty < oldLost
      ) {
        throw httpError(
          "Cumulative quantities cannot decrease",
          409
        );
      }

      if (
        input.totalReceivedQty + input.totalLostQty >
        dispatched
      ) {
        throw httpError(
          "Received and lost quantities exceed dispatched stock",
          409
        );
      }

      return {
        productId: input.productId,
        received: input.totalReceivedQty,
        lost: input.totalLostQty,
        receivedDelta:
          input.totalReceivedQty - oldReceived,
        lostDelta: input.totalLostQty - oldLost,
      };
    });

    let receivedNow = 0;
    let lostNow = 0;

    for (const change of changes) {
      if (change.receivedDelta > 0) {
        // Credit only the newly received quantity to the shop.
        await client.query(
          `
          INSERT INTO branch_stock_balances (
            branch_id, product_id,
            on_hand, reserved, version
          )
          VALUES ($1, $2, $3, 0, 1)
          ON CONFLICT (branch_id, product_id)
          DO UPDATE SET
            on_hand =
              branch_stock_balances.on_hand +
              EXCLUDED.on_hand,
            version =
              branch_stock_balances.version + 1
          `,
          [
            transfer.to_branch_id,
            change.productId,
            change.receivedDelta,
          ]
        );

        // Restore the received units to branch-held global stock.
        const global = await client.query(
          `
          UPDATE stock_balances
          SET on_hand = on_hand + $2,
              version = version + 1
          WHERE product_id = $1
          RETURNING on_hand
          `,
          [change.productId, change.receivedDelta]
        );

        if (global.rowCount !== 1) {
          throw httpError(
            "Global stock balance is missing",
            409
          );
        }

        await recordMovement(
          client,
          transfer,
          change.productId,
          change.receivedDelta,
          "TRANSFER_IN",
          transfer.to_branch_id,
          userId
        );
      }

      await client.query(
        `
        UPDATE stock_transfer_items
        SET received_qty = $3,
            lost_qty = $4
        WHERE transfer_id = $1
          AND product_id = $2
        `,
        [
          transferId,
          change.productId,
          change.received,
          change.lost,
        ]
      );

      receivedNow += change.receivedDelta;
      lostNow += change.lostDelta;
    }

    const progress = await client.query(
      `
      SELECT
        COUNT(*) FILTER (
          WHERE received_qty + lost_qty < dispatched_qty
        )::int AS unfinished,
        COALESCE(SUM(lost_qty), 0)::int AS total_lost,
        COALESCE(SUM(received_qty), 0)::int AS total_received
      FROM stock_transfer_items
      WHERE transfer_id = $1
      `,
      [transferId]
    );

    const progressRow = progress.rows[0];

    let nextStatus;

    if (progressRow.unfinished > 0) {
      nextStatus = "PARTIAL";
    } else if (progressRow.total_lost > 0) {
      nextStatus = "DISCREPANCY";
    } else {
      nextStatus = "RECEIVED";
    }

    await client.query(
      `
      UPDATE stock_transfers
      SET status = $2,
          received_at = CASE
            WHEN $3 THEN NOW()
            ELSE received_at
          END
      WHERE id = $1
      `,
      [
        transferId,
        nextStatus,
        progressRow.unfinished === 0,
      ]
    );

    return {
      id: transferId,
      status: nextStatus,
      receivedNow,
      lostNow,
      alreadyProcessed:
        receivedNow === 0 && lostNow === 0,
    };
  });
}

export async function completeStockTransfer({
  transferId,
  userId,
}) {
  return withTransaction(async (client) => {
    await requireActiveOwner(client, userId);

    const transfer = await lockTransfer(
      client,
      transferId
    );

    if (transfer.status !== "RECEIVED") {
      throw httpError(
        "Only fully received transfers can be completed",
        409
      );
    }

    await client.query(
      `
      UPDATE stock_transfers
      SET status = 'COMPLETED',
          completed_by = $2,
          completed_at = NOW()
      WHERE id = $1
      `,
      [transferId, userId]
    );

    return {
      id: transferId,
      status: "COMPLETED",
    };
  });
}
