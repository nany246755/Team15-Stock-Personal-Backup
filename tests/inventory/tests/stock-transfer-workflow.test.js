import test from "node:test";
import assert from "node:assert/strict";

import {
  validateTransferInput,
  validateTransferReview,
} from "../services/stock-transfer-workflow.service.js";

const productId =
  "00000000-0000-4000-8000-000000000001";

const transferId =
  "00000000-0000-4000-8000-000000000002";

function validInput() {
  return {
    requestId: "TR-TEST-001",
    transferKind: "REPLENISHMENT",
    fromCode: "CENTRAL_WAREHOUSE",
    toCode: "MAIN",
    items: [
      { productId, quantity: 10 },
    ],
  };
}

test("Accepts valid replenishment transfer", () => {
  const result = validateTransferInput(validInput());

  assert.equal(result.transferKind, "REPLENISHMENT");
  assert.equal(result.items[0].quantity, 10);
});

test("Rejects same source and destination", () => {
  const input = validInput();
  input.toCode = input.fromCode;

  assert.throws(
    () => validateTransferInput(input),
    /Source and destination/
  );
});

test("Rejects invalid transfer kind", () => {
  const input = validInput();
  input.transferKind = "UNKNOWN";

  assert.throws(
    () => validateTransferInput(input),
    /Invalid transfer kind/
  );
});

test("Rejects zero transfer quantity", () => {
  const input = validInput();
  input.items[0].quantity = 0;

  assert.throws(
    () => validateTransferInput(input),
    /Invalid transfer quantity/
  );
});

test("Rejects duplicate products", () => {
  const input = validInput();
  input.items.push({ productId, quantity: 3 });

  assert.throws(
    () => validateTransferInput(input),
    /Duplicate products/
  );
});

test("Accepts OWNER approval request", () => {
  const result = validateTransferReview(
    transferId,
    { action: "approve" }
  );

  assert.equal(result.action, "approve");
});

test("Rejects unknown review action", () => {
  assert.throws(
    () => validateTransferReview(
      transferId,
      { action: "delete" }
    ),
    /Invalid review action/
  );
});

const BASE =
  process.env.INVENTORY_TEST_BASE_URL ||
  "http://localhost:4002";

test("Transfer creation requires authentication", async () => {
  const response = await fetch(
    `${BASE}/api/inventory/stock-transfers`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(validInput()),
    }
  );

  assert.equal(response.status, 401);
});

test("Transfer approval requires authentication", async () => {
  const response = await fetch(
    `${BASE}/api/inventory/stock-transfers/${transferId}/review`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "approve" }),
    }
  );

  assert.equal(response.status, 401);
});
