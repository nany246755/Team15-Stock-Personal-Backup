
import test from "node:test";
import assert from "node:assert/strict";

import {
  calculateRecommendation,
} from "../services/replenishment.calculator.js";

// Test product with the same planning values
// as Zeinab's development test product.
const testProduct = {
  id: "test-product-001",
  sku: "HOU-ZTEST-ZEINAB-001",
  name: "ZTEST Replenishment Notebook",
  available: 15,
  reorderPoint: 30,
  status: "Low Stock",
};

// TEST 1: Complete information
test("Calculates 30 units with valid demand", () => {
  const result = calculateRecommendation(
    testProduct,
    {
      unitsSold30Days: 90,
      completedSales30Days: 10,
      productLeadTimeDays: 5,
      supplierLeadTimeDays: 5,
      minimumOrderQty: 10,
    }
  );

  assert.equal(result.averageDailyDemand, 3);
  assert.equal(result.targetStock, 36);
  assert.equal(result.suggestedQty, 30);
  assert.equal(result.planningStatus, "READY");
});

// TEST 2: Missing supplier lead time
test("Detects missing supplier lead time", () => {
  const result = calculateRecommendation(
    testProduct,
    {
      unitsSold30Days: 90,
      completedSales30Days: 10,
      productLeadTimeDays: null,
      supplierLeadTimeDays: null,
      minimumOrderQty: 10,
    }
  );

  assert.equal(result.leadTimeDays, null);
  assert.equal(result.suggestedQty, null);
  assert.equal(
    result.planningStatus,
    "MISSING_SUPPLIER_LEAD_TIME"
  );
});

// TEST 3: Missing sales history
test("Detects insufficient demand history", () => {
  const result = calculateRecommendation(
    testProduct,
    {
      unitsSold30Days: 0,
      completedSales30Days: 0,
      productLeadTimeDays: 5,
      supplierLeadTimeDays: 5,
      minimumOrderQty: 10,
    }
  );

  assert.equal(result.suggestedQty, null);
  assert.equal(
    result.planningStatus,
    "INSUFFICIENT_DEMAND_HISTORY"
  );
});

// TEST 4: Minimum order quantity rounding
test("Rounds suggested quantity to minimum order multiple", () => {
  const result = calculateRecommendation(
    testProduct,
    {
      unitsSold30Days: 90,
      completedSales30Days: 10,
      productLeadTimeDays: 5,
      supplierLeadTimeDays: 5,
      minimumOrderQty: 8,
    }
  );

  // 36 target - 15 available = 21 needed
  // Rounded up to a multiple of 8 = 24
  assert.equal(result.suggestedQty, 24);
  assert.equal(result.planningStatus, "READY");
});

// TEST 5: No unnecessary replenishment
test("Returns zero when stock covers the target", () => {
  const result = calculateRecommendation(
    {
      ...testProduct,
      available: 100,
      status: "In Stock",
    },
    {
      unitsSold30Days: 90,
      completedSales30Days: 10,
      productLeadTimeDays: 5,
      supplierLeadTimeDays: 5,
      minimumOrderQty: 10,
    }
  );

  assert.equal(result.suggestedQty, 0);
  assert.equal(result.planningStatus, "READY");
});

// TEST 6: Missing minimum order quantity
test("Detects missing minimum order quantity", () => {
  const result = calculateRecommendation(
    testProduct,
    {
      unitsSold30Days: 90,
      completedSales30Days: 10,
      productLeadTimeDays: 5,
      supplierLeadTimeDays: 5,
      minimumOrderQty: null,
    }
  );

  assert.equal(result.suggestedQty, null);
  assert.equal(
    result.planningStatus,
    "MISSING_MIN_ORDER_QTY"
  );
});

// TEST 7: Reject invalid warehouse stock
test("Rejects invalid negative available stock", () => {
  assert.throws(
    () =>
      calculateRecommendation(
        { ...testProduct, available: -5 },
        {}
      ),
    /Invalid warehouse stock values/
  );
});
