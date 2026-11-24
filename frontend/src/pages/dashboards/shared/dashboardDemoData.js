// ILLUSTRATIVE DATA ONLY. No values in this file come from Neon.
// These pure helpers make the dashboards usable while their read APIs are built.

export const DEMO_BRANCHES = Object.freeze([
  { id: "nasr", name: "Nasr City" },
  { id: "maadi", name: "Maadi" },
  { id: "new-cairo", name: "New Cairo" }
]);

export const DEMO_MANAGER_LOCATIONS = Object.freeze([
  { id: "warehouse", name: "Central Warehouse" },
  ...DEMO_BRANCHES
]);

export const OWNER_PERIODS = Object.freeze({
  today: { label: "Today", axis: ["9 AM", "11 AM", "1 PM", "3 PM", "5 PM", "7 PM"] },
  week: { label: "7 days", axis: ["Wed", "Thu", "Fri", "Sat", "Sun", "Mon", "Tue"] },
  month: { label: "30 days", axis: ["Week 1", "Week 2", "Week 3", "Week 4"] }
});

const SALES = {
  today: {
    nasr: [1700, 2350, 2980, 3200, 2750, 1960],
    maadi: [1200, 1800, 2220, 2700, 2400, 1900],
    "new-cairo": [950, 1300, 1850, 2100, 2300, 1650]
  },
  week: {
    nasr: [13700, 14800, 15300, 16200, 14500, 17000, 17600],
    maadi: [10300, 11900, 10800, 12400, 11700, 13300, 14100],
    "new-cairo": [8500, 9300, 10400, 11200, 9800, 11600, 12400]
  },
  month: {
    nasr: [96700, 102400, 108100, 114200],
    maadi: [73100, 78400, 82200, 89300],
    "new-cairo": [62500, 65300, 70100, 74800]
  }
};

const TRANSACTIONS = {
  today: { nasr: 41, maadi: 35, "new-cairo": 29 },
  week: { nasr: 302, maadi: 268, "new-cairo": 207 },
  month: { nasr: 1210, maadi: 1052, "new-cairo": 884 }
};

const BRANCH_HEALTH = {
  nasr: { marginRatio: 0.28, lowStock: 4 },
  maadi: { marginRatio: 0.255, lowStock: 2 },
  "new-cairo": { marginRatio: 0.267, lowStock: 5 }
};

export const DEMO_OWNER_APPROVALS = Object.freeze([
  { id: "PR-208", title: "Household pricing adjustment", subtitle: "6 products · requested by Product Manager", age: "18 min ago", kind: "Bulk repricing" },
  { id: "PR-207", title: "First price for received stock", subtitle: "1 product · target margin review", age: "2 hr ago", kind: "Individual pricing" },
  { id: "PR-206", title: "Beverages margin proposal", subtitle: "4 products · pending Owner decision", age: "Yesterday", kind: "Bulk repricing" }
]);

export const DEMO_OWNER_ACTIVITY = Object.freeze([
  { id: "EV-01", title: "Stock received at central warehouse", detail: "12 cartons · purchase order PO-1031", time: "10:42 AM", type: "inventory" },
  { id: "EV-02", title: "New sale completed", detail: "Nasr City · Receipt #S-08421", time: "10:18 AM", type: "sale" },
  { id: "EV-03", title: "Repricing submitted for review", detail: "Household · 6 items", time: "9:56 AM", type: "pricing" }
]);

function sum(values) {
  return values.reduce((total, value) => total + value, 0);
}

export function getOwnerDashboardSnapshot(period = "week", branchId = "all") {
  const safePeriod = Object.hasOwn(OWNER_PERIODS, period) ? period : "week";
  const selected = DEMO_BRANCHES.filter((branch) => branchId === "all" || branch.id === branchId);
  const branches = selected.map((branch) => {
    const revenue = sum(SALES[safePeriod][branch.id]);
    return {
      ...branch,
      revenue,
      grossProfit: Math.round(revenue * BRANCH_HEALTH[branch.id].marginRatio),
      transactions: TRANSACTIONS[safePeriod][branch.id],
      lowStock: BRANCH_HEALTH[branch.id].lowStock
    };
  });
  const chartValues = OWNER_PERIODS[safePeriod].axis.map((_, index) =>
    sum(selected.map((branch) => SALES[safePeriod][branch.id][index]))
  );
  return {
    period: safePeriod,
    branchId,
    branches,
    labels: OWNER_PERIODS[safePeriod].axis,
    chartValues,
    totals: {
      revenue: sum(branches.map((row) => row.revenue)),
      grossProfit: sum(branches.map((row) => row.grossProfit)),
      transactions: sum(branches.map((row) => row.transactions)),
      lowStock: sum(branches.map((row) => row.lowStock))
    }
  };
}

export const DEMO_MANAGER_CATALOGUE = Object.freeze({
  activeProducts: 128,
  unpricedProducts: 6,
  categories: 4
});

export const DEMO_MANAGER_INVENTORY = Object.freeze([
  { id: "i1", locationId: "nasr", product: "Detergent 1L", sku: "HOU-005", category: "Household", onHand: 3, reserved: 1, reorderPoint: 10 },
  { id: "i2", locationId: "maadi", product: "Whole Milk", sku: "DRY-018", category: "Dairy", onHand: 0, reserved: 0, reorderPoint: 8 },
  { id: "i3", locationId: "new-cairo", product: "Cola 330ml", sku: "BEV-014", category: "Beverages", onHand: 7, reserved: 2, reorderPoint: 15 },
  { id: "i4", locationId: "nasr", product: "Potato Chips", sku: "SNK-021", category: "Snacks", onHand: 4, reserved: 0, reorderPoint: 12 },
  { id: "i5", locationId: "new-cairo", product: "Shampoo 500ml", sku: "HOU-001", category: "Household", onHand: 0, reserved: 0, reorderPoint: 6 },
  { id: "i6", locationId: "maadi", product: "Yogurt Cup", sku: "DRY-011", category: "Dairy", onHand: 15, reserved: 3, reorderPoint: 8 },
  { id: "i7", locationId: "nasr", product: "Mineral Water", sku: "BEV-002", category: "Beverages", onHand: 31, reserved: 3, reorderPoint: 12 },
  { id: "i8", locationId: "maadi", product: "Dishwashing Liquid", sku: "HOU-009", category: "Household", onHand: 7, reserved: 0, reorderPoint: 10 },
  { id: "i9", locationId: "warehouse", product: "Detergent 1L", sku: "HOU-005", category: "Household", onHand: 22, reserved: 0, reorderPoint: 30 },
  { id: "i10", locationId: "warehouse", product: "Mineral Water", sku: "BEV-002", category: "Beverages", onHand: 100, reserved: 0, reorderPoint: 40 }
]);

export const DEMO_MANAGER_PURCHASE_ORDERS = Object.freeze([
  { id: "PO-1031", supplier: "Cairo Supply Co.", status: "In transit", eta: "26 Nov", lines: 8 },
  { id: "PO-1030", supplier: "Fresh Dairy Egypt", status: "Awaiting receipt", eta: "25 Nov", lines: 5 },
  { id: "PO-1029", supplier: "Delta Beverages", status: "Draft", eta: "—", lines: 6 }
]);

export const DEMO_MANAGER_PRICE_TASKS = Object.freeze([
  { id: "p1", product: "Detergent 1L", sku: "HOU-005", task: "Initial price pending", state: "Requires receipt check" },
  { id: "p2", product: "Whole Milk", sku: "DRY-018", task: "Rule review", state: "Needs valid margin" },
  { id: "p3", product: "Cola 330ml", sku: "BEV-014", task: "Bulk price proposal", state: "Draft prepared" }
]);

export function inventoryAvailability(row) {
  const available = Math.max(0, row.onHand - row.reserved);
  return {
    available,
    status: available === 0 ? "Out of stock" : available <= row.reorderPoint ? "Low stock" : "Healthy"
  };
}

export function getProductManagerSnapshot(locationId = "all") {
  const rows = DEMO_MANAGER_INVENTORY
    .filter((item) => locationId === "all" || item.locationId === locationId)
    .map((item) => ({
      ...item,
      location: DEMO_MANAGER_LOCATIONS.find((location) => location.id === item.locationId)?.name ?? item.locationId,
      ...inventoryAvailability(item)
    }));
  return {
    locationId,
    inventory: rows,
    lowStockCount: rows.filter((item) => item.status !== "Healthy").length,
    outOfStockCount: rows.filter((item) => item.status === "Out of stock").length,
    openPurchaseOrders: DEMO_MANAGER_PURCHASE_ORDERS.filter((item) => item.status !== "Draft").length
  };
}
