// Explicitly validate and normalize backend data; invalid authenticated results
// must not be replaced with fictional preview records.
const object = (value) => value && typeof value === "object" && !Array.isArray(value);
const integer = (value) => Number.isInteger(value) && value >= 0;
const nonnegative = (value) => integer(value) ? value : NaN;
const expect = (condition) => {
  if (!condition) throw new Error("The Owner API returned unexpected data. Please retry; no sample data was substituted.");
};
const text = (value) => typeof value === "string" ? value : "";

export function mapOwnerApprovals(payload) {
  expect(object(payload) && payload.source === "neon" && Array.isArray(payload.requests) &&
    object(payload.summary) && integer(payload.count));
  const summary = {};
  for (const key of ["pending", "pendingProducts", "approved", "rejected"]) {
    summary[key] = nonnegative(payload.summary[key]);
    expect(integer(summary[key]));
  }
  const requests = payload.requests.map((entry) => {
    expect(object(entry) && typeof entry.id === "string" && typeof entry.title === "string" &&
      ["SUBMITTED", "APPROVED", "REJECTED", "APPLIED"].includes(entry.status) && integer(entry.itemCount));
    return {
      id: entry.id, title: entry.title, status: entry.status,
      type: text(entry.type), category: "", requester: text(entry.requester),
      submittedAt: entry.submittedAt, reviewedAt: entry.reviewedAt,
      itemCount: entry.itemCount, rationale: entry.title, items: []
    };
  });
  return { summary, requests, count: payload.count };
}

export function mapOwnerBatch(payload) {
  const batch = payload?.batch;
  expect(object(batch) && Array.isArray(batch.items));
  return {
    items: batch.items.map((item) => {
      expect(object(item) && typeof item.sku === "string" && item.proposed_price !== undefined);
      return {
        sku: item.sku, name: text(item.name), current: String(item.old_price ?? "—"),
        proposed: String(item.proposed_price), cost: item.cost_snapshot,
        targetMargin: item.target_margin_percent
      };
    }),
    reviewReason: text(batch.review_reason)
  };
}

export function mapOwnerUsers(payload) {
  expect(object(payload) && payload.source === "neon" && Array.isArray(payload.users));
  return payload.users.map((person) => {
    expect(object(person) && typeof person.id === "string" && typeof person.name === "string" &&
      ["OWNER", "PRODUCT_MANAGER", "CASHIER"].includes(person.role) && typeof person.isActive === "boolean");
    return {
      id: person.id, name: person.name, email: "", role: person.role,
      branchId: person.branchId ?? null, branchName: text(person.branchName),
      status: person.isActive ? "ACTIVE" : "INACTIVE"
    };
  });
}

export function mapOwnerShops(payload) {
  expect(object(payload) && payload.source === "neon" && Array.isArray(payload.shops));
  return payload.shops.map((shop) => {
    expect(object(shop) && typeof shop.id === "string" && typeof shop.name === "string");
    return { id: shop.id, name: shop.name };
  });
}

export function mapOwnerSettings(payload) {
  expect(object(payload) && payload.source === "neon" && typeof payload.businessName === "string" && object(payload.policies));
  const policies = payload.policies;
  for (const key of ["currency", "timezone", "returnsLocation", "damagedReturns", "pricingApproval"]) {
    expect(typeof policies[key] === "string");
  }
  expect(integer(policies.reservationMinutes));
  return { name: payload.businessName, policies };
}

export function buildStaffAccessPatch({ role, branchId }, shops) {
  if (!["CASHIER", "PRODUCT_MANAGER"].includes(role)) throw new Error("Only Cashier and Product Manager roles can be edited.");
  if (role === "CASHIER" && !shops.some((shop) => shop.id === branchId)) {
    throw new Error("Choose an active shop for the Cashier.");
  }
  return { role, shop_id: role === "CASHIER" ? branchId : null };
}

export function validateLiveReview({ decision, reason = "", status }) {
  if (decision === "APPLIED" && status === "APPROVED") return null;
  if (status !== "SUBMITTED" || !["APPROVED", "REJECTED"].includes(decision)) {
    return "This request no longer allows the selected action. Refresh the queue.";
  }
  if (decision === "REJECTED" && (reason.trim().length < 5 || reason.trim().length > 500)) {
    return "Enter a rejection reason between 5 and 500 characters.";
  }
  return null;
}
