import assert from "node:assert/strict";
import { test } from "node:test";
import {
  listOwnerShops, listOwnerUsers, readOwnerSettings, saveOwnerBusinessName,
  updateExistingStaff
} from "../../backend/shared/owner/ownerAdminService.js";
import {
  parseOwnerApprovalFilters, readOwnerApprovals
} from "../../backend/lambdas/products/pricing/ownerApprovalRead.js";

const ownerId = "11111111-1111-4111-8111-111111111111";
const staffId = "22222222-2222-4222-8222-222222222222";
const shopId = "33333333-3333-4333-8333-333333333333";

function mockOwnerPool({ role = "PRODUCT_MANAGER", shop = null, actorExists = true, userExists = true, shopExists = true, throwOn = null } = {}) {
  const calls = [];
  let releaseCount = 0;
  const query = async (sql, params = []) => {
    if (["BEGIN", "COMMIT", "ROLLBACK"].includes(sql)) {
      calls.push({ tag: sql, params }); return { rows: [], rowCount: 0 };
    }
    const tag = /\/\* owner:([\w:-]+) \*\//.exec(sql)?.[1];
    assert.ok(tag, "All Owner database operations should have named SQL");
    calls.push({ tag, sql, params });
    if (tag === throwOn) throw new Error("Simulated database failure");
    const rows = {
      "actor-lock": actorExists ? [{ id: ownerId }] : [],
      "user-lock": userExists ? [{ id: staffId, display_name: "Staff Member", role, is_active: true, created_at: "2026-11-20" }] : [],
      "assignment-lock": shop ? [{ id: "44444444-4444-4444-8444-444444444444", shop_id: shop }] : [],
      "shop-check": shopExists ? [{ id: shopId, name: "Nasr City" }] : []
    }[tag] ?? [];
    return { rows, rowCount: rows.length };
  };
  return {
    pool: { connect: async () => ({ query, release: () => releaseCount++ }) },
    calls, released: () => releaseCount
  };
}

test("Owner can assign an existing Product Manager to a real shop as Cashier atomically", async () => {
  const db = mockOwnerPool();
  const user = await updateExistingStaff(db.pool, { id: ownerId }, staffId,
    { role: "CASHIER", shop_id: shopId });
  assert.equal(user.role, "CASHIER");
  assert.equal(user.branchId, shopId);
  assert.deepEqual(db.calls.filter((c) => ["BEGIN", "COMMIT"].includes(c.tag)).map((c) => c.tag), ["BEGIN", "COMMIT"]);
  assert.ok(db.calls.some((c) => c.tag === "assignment-create"));
  assert.ok(db.calls.some((c) => c.tag === "audit"));
  assert.ok(db.calls.some((c) => c.tag === "outbox"));
  assert.equal(db.calls.some((c) => c.tag === "assignment-end"), false);
  assert.equal(db.released(), 1);
});

test("promotion from Cashier to Product Manager ends the old shop assignment", async () => {
  const db = mockOwnerPool({ role: "CASHIER", shop: shopId });
  const user = await updateExistingStaff(db.pool, { id: ownerId }, staffId,
    { role: "PRODUCT_MANAGER" });
  assert.equal(user.branchId, null);
  assert.ok(db.calls.some((c) => c.tag === "assignment-end"));
  assert.equal(db.calls.some((c) => c.tag === "assignment-create"), false);
  assert.ok(db.calls.some((c) => c.tag === "COMMIT"));
});

test("Cashier reassignment expires the previous record and inserts a new one", async () => {
  const previous = "55555555-5555-4555-8555-555555555555";
  const db = mockOwnerPool({ role: "CASHIER", shop: previous });
  await updateExistingStaff(db.pool, { id: ownerId }, staffId, { shop_id: shopId });
  const end = db.calls.findIndex((c) => c.tag === "assignment-end");
  const create = db.calls.findIndex((c) => c.tag === "assignment-create");
  assert.ok(end >= 0 && create > end);
  assert.deepEqual(db.calls[create].params, [staffId, shopId, ownerId]);
});

test("invalid fields and attempts to manage Owners are rejected", async () => {
  const db = mockOwnerPool();
  await assert.rejects(() => updateExistingStaff(db.pool, { id: ownerId }, staffId, { email: "new@example.com" }), /Only role/);
  await assert.rejects(() => updateExistingStaff(db.pool, { id: ownerId }, staffId, { role: "OWNER" }), /Only Cashier/);
  await assert.rejects(() => updateExistingStaff(db.pool, { id: ownerId }, ownerId, { is_active: false }), /own access/);
  assert.equal(db.calls.length, 0);
  const owner = mockOwnerPool({ role: "OWNER" });
  await assert.rejects(() => updateExistingStaff(owner.pool, { id: ownerId }, staffId, { is_active: false }), /Owner accounts/);
  assert.ok(owner.calls.some((c) => c.tag === "ROLLBACK"));
  assert.equal(owner.calls.some((c) => c.tag === "user-update"), false);
});

test("inactive actor cannot mutate user role even with a previously verified token", async () => {
  const db = mockOwnerPool({ actorExists: false });
  await assert.rejects(() => updateExistingStaff(db.pool, { id: ownerId }, staffId, { is_active: false }), /active Owner/);
  assert.ok(db.calls.some((c) => c.tag === "ROLLBACK"));
  assert.equal(db.calls.some((c) => c.tag === "user-update"), false);
});

test("Cashier must have a valid active shop; warehouse cannot be assigned", async () => {
  const missing = mockOwnerPool();
  await assert.rejects(() => updateExistingStaff(missing.pool, { id: ownerId }, staffId, { role: "CASHIER" }), /exactly one active shop/);
  const warehouse = mockOwnerPool({ shopExists: false });
  await assert.rejects(() => updateExistingStaff(warehouse.pool, { id: ownerId }, staffId, { role: "CASHIER", shop_id: shopId }), /active shop, not the warehouse/);
  assert.ok(warehouse.calls.some((c) => c.tag === "ROLLBACK"));
  assert.equal(warehouse.calls.some((c) => c.tag === "user-update"), false);
});

test("audit/outbox failure rolls back the entire staff mutation", async () => {
  const db = mockOwnerPool({ throwOn: "outbox" });
  await assert.rejects(() => updateExistingStaff(db.pool, { id: ownerId }, staffId, { is_active: false }), /Simulated/);
  assert.ok(db.calls.some((c) => c.tag === "ROLLBACK"));
  assert.equal(db.calls.some((c) => c.tag === "COMMIT"), false);
  assert.equal(db.released(), 1);
});

test("read staff response omits Cognito subject and never includes secrets", async () => {
  const data = await listOwnerUsers(async (sql, params) => {
    assert.match(sql, /employee_shop_assignments/);
    assert.deepEqual(params, []);
    return { rows: [{ id: staffId, display_name: "Staff Member", role: "CASHIER", is_active: true, shop_id: shopId, shop_name: "Nasr City", cognito_sub: "SECRET" }] };
  });
  assert.equal(data.count, 1);
  assert.equal(data.users[0].branchName, "Nasr City");
  assert.equal(data.users[0].cognito_sub, undefined);
  assert.equal(data.users[0].email, undefined);
});

test("shop list includes only active shops and excludes the warehouse by SQL", async () => {
  const result = await listOwnerShops(async (sql) => {
    assert.match(sql, /location_type = 'SHOP'/);
    assert.match(sql, /active = TRUE/);
    return { rows: [{ id: shopId, name: "Nasr City" }] };
  });
  assert.deepEqual(result.shops, [{ id: shopId, name: "Nasr City" }]);
});

test("business settings default safely; display-name update is audited transactionally", async () => {
  const current = await readOwnerSettings(async () => ({ rows: [] }));
  assert.equal(current.businessName, "Team15 Stock");
  assert.equal(current.policies.reservationMinutes, 10);
  const db = mockOwnerPool();
  const next = await saveOwnerBusinessName(db.pool, { id: ownerId }, { name: "Team15 Small Shops" });
  assert.equal(next.businessName, "Team15 Small Shops");
  assert.deepEqual(db.calls.find((c) => c.tag === "settings-write").params,
    [JSON.stringify("Team15 Small Shops"), ownerId]);
  assert.ok(db.calls.some((c) => c.tag === "audit"));
  assert.ok(db.calls.some((c) => c.tag === "outbox"));
  assert.ok(db.calls.some((c) => c.tag === "COMMIT"));
  await assert.rejects(() => saveOwnerBusinessName(db.pool, { id: ownerId }, { role: "OWNER", name: "Wrong" }), /2–80/);
});

test("approval filters are bounded, explicit and cannot change SQL identifiers", () => {
  assert.deepEqual(parseOwnerApprovalFilters(), { status: "SUBMITTED", search: "", limit: 50, offset: 0 });
  assert.deepEqual(parseOwnerApprovalFilters({ status: "REJECTED", search: " abc ", limit: "10", offset: "20" }),
    { status: "REJECTED", search: "abc", limit: 10, offset: 20 });
  assert.throws(() => parseOwnerApprovalFilters({ status: "DRAFT" }), /status must/);
  assert.throws(() => parseOwnerApprovalFilters({ limit: "1000" }), /limit must/);
  assert.throws(() => parseOwnerApprovalFilters({ search: "x".repeat(121) }), /120/);
});

test("Owner approvals list and accurate totals are read from named, parameterized SQL", async () => {
  const calls = [];
  const query = async (sql, params) => {
    assert.doesNotMatch(sql, /\b(INSERT|UPDATE|DELETE|ALTER|DROP)\b/i);
    const tag = /\/\* owner:approvals:([\w-]+) \*\//.exec(sql)?.[1];
    assert.ok(tag);
    calls.push({ tag, sql, params });
    if (tag === "totals") return { rows: [{ pending: 3, pending_products: 4, approved: 1, rejected: 2 }] };
    if (tag === "count") return { rows: [{ count: 1 }] };
    return { rows: [{ id: "batch-1", status: "SUBMITTED", reason: "Household", requester: "Manager", item_count: 2, created_at: "2026-11-24" }] };
  };
  const result = await readOwnerApprovals(query, { status: "SUBMITTED", search: "House", limit: 10, offset: 0 });
  assert.deepEqual(result.summary, { pending: 3, pendingProducts: 4, approved: 1, rejected: 2 });
  assert.equal(result.requests[0].type, "Bulk repricing");
  assert.equal(result.count, 1);
  assert.deepEqual(calls.find((c) => c.tag === "list").params, ["SUBMITTED", "House", 10, 0]);
  assert.deepEqual(calls.find((c) => c.tag === "count").params, ["SUBMITTED", "House"]);
});
