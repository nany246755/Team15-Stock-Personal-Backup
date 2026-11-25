
import test from "node:test";
import assert from "node:assert/strict";

const BASE_URL =
  process.env.INVENTORY_TEST_BASE_URL ??
  "http://localhost:4002";

const SHOP_CODE = "MAIN";

// TEST 1 — Shop inventory loads correctly
test("Main shop returns valid inventory", async () => {
  const response = await fetch(
    `${BASE_URL}/api/inventory/shops/${SHOP_CODE}/stock`
  );

  assert.equal(response.status, 200);

  const data = await response.json();

  assert.equal(data.shop.code, SHOP_CODE);
  assert.ok(data.summary);
  assert.ok(Array.isArray(data.products));

  assert.equal(
    data.summary.totalProducts,
    data.products.length
  );

  let availableTotal = 0;

  for (const product of data.products) {
    assert.ok(product.id);
    assert.ok(product.sku);
    assert.ok(product.name);

    assert.equal(
      product.available,
      product.onHand - product.reserved
    );

    assert.ok(product.available >= 0);

    assert.ok(
      ["In Stock", "Low Stock", "Out of Stock"].includes(
        product.status
      )
    );

    availableTotal += product.available;
  }

  assert.equal(
    data.summary.availableUnits,
    availableTotal
  );
});

// TEST 2 — Unknown shop returns 404
test("Unknown shop returns 404", async () => {
  const response = await fetch(
    `${BASE_URL}/api/inventory/shops/UNKNOWN_SHOP/stock`
  );

  assert.equal(response.status, 404);

  const data = await response.json();
  assert.ok(data.error);
});

// TEST 3 — Request history requires authentication
test("Stock request history is protected", async () => {
  const response = await fetch(
    `${BASE_URL}/api/inventory/stock-requests?shopCode=MAIN`
  );

  assert.equal(response.status, 401);

  const data = await response.json();

  assert.equal(
    data.error,
    "Authentication required"
  );
});

// TEST 4 — Request creation requires authentication
test("Stock request submission is protected", async () => {
  const response = await fetch(
    `${BASE_URL}/api/inventory/stock-requests`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        requestId: "TEST-UNAUTHORIZED-001",
        shopCode: "MAIN",
        reason: "Integration security test",
        items: [
          {
            productId: "00000000-0000-4000-8000-000000000001",
            quantity: 5,
          },
        ],
      }),
    }
  );

  assert.equal(response.status, 401);

  const data = await response.json();

  assert.equal(
    data.error,
    "Authentication required"
  );
});
