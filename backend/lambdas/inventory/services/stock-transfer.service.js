
import {
  findStockTransfers,
  findActiveTransferLocations,
} from "../repositories/stock-transfer.repository.js";

export function buildTransferOverview(rows, locations) {
  const map = new Map();

  for (const row of rows) {
    if (!map.has(row.id)) {
      map.set(row.id, {
        id: row.id,
        requestId: row.requestId,
        status: row.status,
        transferKind: row.transferKind,

        fromCode: row.fromCode,
        fromName: row.fromName,
        toCode: row.toCode,
        toName: row.toName,

        createdAt: row.createdAt,
        dispatchedAt: row.dispatchedAt,
        receivedAt: row.receivedAt,
        completedAt: row.completedAt,
        discrepancyReason: row.discrepancyReason,

        items: [],
        totalRequested: 0,
        totalDispatched: 0,
        totalReceived: 0,
        totalLost: 0,
        totalInTransit: 0,
      });
    }

    const transfer = map.get(row.id);

    if (row.productId) {
      const requestedQty = Number(row.requestedQty);
      const dispatchedQty = Number(row.dispatchedQty);
      const receivedQty = Number(row.receivedQty);
      const lostQty = Number(row.lostQty);

      const inTransitQty =
        dispatchedQty - receivedQty - lostQty;

      transfer.items.push({
        productId: row.productId,
        sku: row.sku,
        name: row.productName,
        requestedQty,
        dispatchedQty,
        receivedQty,
        lostQty,
        inTransitQty,
      });

      transfer.totalRequested += requestedQty;
      transfer.totalDispatched += dispatchedQty;
      transfer.totalReceived += receivedQty;
      transfer.totalLost += lostQty;
      transfer.totalInTransit += inTransitQty;
    }
  }

  const transfers = [...map.values()];

  return {
    summary: {
      totalTransfers: transfers.length,
      drafts: transfers.filter(
        (t) => t.status === "DRAFT"
      ).length,
      approved: transfers.filter(
        (t) => t.status === "APPROVED"
      ).length,
      inProgress: transfers.filter((t) =>
        ["DISPATCHED", "PARTIAL", "DISCREPANCY"].includes(
          t.status
        )
      ).length,
      completed: transfers.filter((t) =>
        ["RECEIVED", "COMPLETED"].includes(t.status)
      ).length,
    },
    locations,
    transfers,
  };
}

export async function getStockTransferOverview() {
  const [rows, locations] = await Promise.all([
    findStockTransfers(),
    findActiveTransferLocations(),
  ]);

  return buildTransferOverview(rows, locations);
}
