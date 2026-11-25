
import test from "node:test";
import assert from "node:assert/strict";

import {
  validatePurchaseOrderInput,
} from "../services/purchase-order.service.js";

const supplierId =
  "f706540a-e53e-4aa1-809c-5c26e12f039a";

const productId =
  "00000000-0000-4000-8000-000000000001";

function validInput() {
  return {
    supplierId,
    branchCode: "CENTRAL_WAREHOUSE",
    expectedDeliveryDate: "2026-11-30",
    items: [
      {
        productId,
        quantity: 10,
        unitCost: "25.50",
      },
    ],
  };
}

test("Valid purchase order passes validation", () => {
  const result = validatePurchaseOrderInput(
    validInput()
  );

  assert.equal(
    result.branchCode,
    "CENTRAL_WAREHOUSE"
  );

  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].quantity, 10);
  assert.equal(result.items[0].unitCost, "25.50");
});

test("Rejects zero order quantity", () => {
  const input = validInput();
  input.items[0].quantity = 0;

  assert.throws(
    () => validatePurchaseOrderInput(input),
    /Quantity must/
  );
});

test("Rejects negative unit cost", () => {
  const input = validInput();
  input.items[0].unitCost = "-5.00";

  assert.throws(
    () => validatePurchaseOrderInput(input),
    /Unit cost/
  );
});

test("Rejects duplicate products", () => {
  const input = validInput();
  input.items.push({
    productId,
    quantity: 5,
    unitCost: "10.00",
  });

  assert.throws(
    () => validatePurchaseOrderInput(input),
    /Duplicate products/
  );
});

test("Rejects invalid warehouse code", () => {
  const input = validInput();
  input.branchCode = "invalid-code!";

  assert.throws(
    () => validatePurchaseOrderInput(input),
    /Invalid warehouse code/
  );
});

test("Rejects invalid expected delivery date", () => {
  const input = validInput();
  input.expectedDeliveryDate = "2026-02-30";

  assert.throws(
    () => validatePurchaseOrderInput(input),
    /Expected delivery date/
  );
});

test("Purchase-order creation requires authentication", async () => {
  const baseUrl =
    process.env.INVENTORY_TEST_BASE_URL ??
    "http://localhost:4002";

  const response = await fetch(
    `${baseUrl}/api/inventory/purchase-orders`,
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
