import assert from "node:assert/strict";
import test from "node:test";
import {
  DEMO_BRANCHES, DEMO_MANAGER_CATALOGUE, OWNER_PERIODS,
  getOwnerDashboardSnapshot, getProductManagerSnapshot, inventoryAvailability
} from "../../frontend/src/pages/dashboards/shared/dashboardDemoData.js";

test("Owner summary totals exactly match displayed branch rows", () => {
  for (const period of Object.keys(OWNER_PERIODS)) {
    const snapshot = getOwnerDashboardSnapshot(period, "all");
    assert.equal(snapshot.branches.length, DEMO_BRANCHES.length);
    assert.equal(snapshot.branches.reduce((sum, branch) => sum + branch.revenue, 0), snapshot.totals.revenue);
    assert.equal(snapshot.branches.reduce((sum, branch) => sum + branch.grossProfit, 0), snapshot.totals.grossProfit);
    assert.equal(snapshot.branches.reduce((sum, branch) => sum + branch.transactions, 0), snapshot.totals.transactions);
    assert.equal(snapshot.chartValues.reduce((sum, value) => sum + value, 0), snapshot.totals.revenue);
  }
});

test("Owner shop filter never mixes other shops' sales or alerts", () => {
  const all = getOwnerDashboardSnapshot("week", "all");
  const nasr = getOwnerDashboardSnapshot("week", "nasr");
  assert.equal(nasr.branches.length, 1);
  assert.equal(nasr.branches[0].id, "nasr");
  assert.equal(nasr.totals.lowStock, nasr.branches[0].lowStock);
  assert.ok(nasr.totals.revenue < all.totals.revenue);
  assert.equal(getOwnerDashboardSnapshot("week", "unknown").totals.revenue, 0);
});

test("Owner period selection switches dataset without altering business ownership", () => {
  assert.ok(getOwnerDashboardSnapshot("month", "nasr").totals.revenue > getOwnerDashboardSnapshot("week", "nasr").totals.revenue);
  assert.ok(getOwnerDashboardSnapshot("week", "nasr").totals.revenue > getOwnerDashboardSnapshot("today", "nasr").totals.revenue);
});

test("Inventory status uses available stock, not raw on-hand stock", () => {
  assert.deepEqual(inventoryAvailability({ onHand: 10, reserved: 10, reorderPoint: 2 }), {
    available: 0, status: "Out of stock"
  });
  assert.deepEqual(inventoryAvailability({ onHand: 12, reserved: 5, reorderPoint: 7 }), {
    available: 7, status: "Low stock"
  });
  assert.deepEqual(inventoryAvailability({ onHand: 20, reserved: 2, reorderPoint: 10 }), {
    available: 18, status: "Healthy"
  });
});

test("Product Manager location filter scopes inventory alerts, not company-wide catalogue", () => {
  const all = getProductManagerSnapshot("all");
  const maadi = getProductManagerSnapshot("maadi");
  const warehouse = getProductManagerSnapshot("warehouse");
  assert.ok(all.inventory.length > maadi.inventory.length);
  assert.ok(maadi.inventory.every((item) => item.locationId === "maadi"));
  assert.ok(warehouse.inventory.length > 0);
  assert.ok(warehouse.inventory.every((item) => item.locationId === "warehouse"));
  assert.equal(maadi.lowStockCount, maadi.inventory.filter((item) => item.status !== "Healthy").length);
  assert.equal(DEMO_MANAGER_CATALOGUE.activeProducts, 128);
});
