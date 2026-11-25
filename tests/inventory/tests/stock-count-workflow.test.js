
import test from "node:test";
import assert from "node:assert/strict";

import {
  validateStockCountInput,
  validateStockCountReview,
} from "../services/stock-count-workflow.service.js";

const productId =
  "00000000-0000-4000-8000-000000000001";

const countId =
  "00000000-0000-4000-8000-000000000002";

function validInput() {
  return {
    branchCode: "CENTRAL_WAREHOUSE",
    productId,
    countedQty: 47,
    reason: "Physical inventory check",
  };
}

test("Accepts valid physical stock count", () => {
  const result = validateStockCountInput(
    validInput()
  );

  assert.equal(result.countedQty, 47);
  assert.equal(
    result.branchCode,
    "CENTRAL_WAREHOUSE"
  );
});

test("Rejects negative counted quantity", () => {
  const input = validInput();
  input.countedQty = -1;

  assert.throws(
    () => validateStockCountInput(input),
    /Invalid counted quantity/
  );
});

test("Rejects invalid product ID", () => {
  const input = validInput();
  input.productId = "wrong-id";

  assert.throws(
    () => validateStockCountInput(input),
    /Invalid product ID/
  );
});

test("Rejects invalid branch code", () => {
  const input = validInput();
  input.branchCode = "invalid branch";

  assert.throws(
    () => validateStockCountInput(input),
    /Invalid branch code/
  );
});

test("Rejects count reason over 500 characters", () => {
  const input = validInput();
  input.reason = "x".repeat(501);

  assert.throws(
    () => validateStockCountInput(input),
    /Invalid count reason/
  );
});

test("Accepts stock count approval", () => {
  const result = validateStockCountReview(
    countId,
    { action: "approve" }
  );

  assert.equal(result.action, "approve");
  assert.equal(result.countId, countId);
});

test("Rejects unknown stock count review action", () => {
  assert.throws(
    () => validateStockCountReview(
      countId,
      { action: "delete" }
    ),
    /Invalid review action/
  );
});

const BASE =
  process.env.INVENTORY_TEST_BASE_URL ||
  "http://localhost:4002";

test("Stock count creation requires authentication", async () => {
  const response = await fetch(
    `${BASE}/api/inventory/stock-counts`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(validInput()),
    }
  );

  assert.equal(response.status, 401);
});

test("Stock count approval requires authentication", async () => {
  const response = await fetch(
    `${BASE}/api/inventory/stock-counts/${countId}/review`,
    {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        action: "approve",
      }),
    }
  );

  assert.equal(response.status, 401);
});

