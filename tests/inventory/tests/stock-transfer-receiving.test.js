
import test from "node:test";
import assert from "node:assert/strict";

import {
  validateTransferId,
  validateTransferReceipt,
} from "../services/stock-transfer-workflow.service.js";

const transferId =
  "00000000-0000-4000-8000-000000000001";

const productId =
  "00000000-0000-4000-8000-000000000002";

test("Accepts valid transfer ID", () => {
  assert.equal(
    validateTransferId(transferId),
    transferId
  );
});

test("Accepts cumulative receiving quantities", () => {
  const result = validateTransferReceipt({
    items: [
      {
        productId,
        totalReceivedQty: 8,
        totalLostQty: 0,
      },
    ],
  });

  assert.equal(
    result.items[0].totalReceivedQty,
    8
  );
});

test("Rejects negative received quantity", () => {
  assert.throws(
    () =>
      validateTransferReceipt({
        items: [
          {
            productId,
            totalReceivedQty: -1,
            totalLostQty: 0,
          },
        ],
      }),
    /Invalid totalReceivedQty/
  );
});

test("Rejects negative lost quantity", () => {
  assert.throws(
    () =>
      validateTransferReceipt({
        items: [
          {
            productId,
            totalReceivedQty: 5,
            totalLostQty: -1,
          },
        ],
      }),
    /Invalid totalLostQty/
  );
});

test("Rejects duplicate receipt products", () => {
  assert.throws(
    () =>
      validateTransferReceipt({
        items: [
          {
            productId,
            totalReceivedQty: 4,
            totalLostQty: 0,
          },
          {
            productId,
            totalReceivedQty: 5,
            totalLostQty: 0,
          },
        ],
      }),
    /Duplicate receipt products/
  );
});

const BASE =
  process.env.INVENTORY_TEST_BASE_URL ||
  "http://localhost:4002";

for (const action of ["dispatch", "receive", "complete"]) {
  test(`${action} requires authentication`, async () => {
    const response = await fetch(
      `${BASE}/api/inventory/stock-transfers/${transferId}/${action}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({}),
      }
    );

    assert.equal(response.status, 401);
  });
}
