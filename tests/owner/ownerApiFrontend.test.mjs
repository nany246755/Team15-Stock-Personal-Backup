import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { makeOwnerApi } from "../../frontend/src/services/ownerApi.js";
import {
  buildStaffAccessPatch, mapOwnerApprovals, mapOwnerBatch,
  mapOwnerSettings, mapOwnerShops, mapOwnerUsers, validateLiveReview
} from "../../frontend/src/pages/owner/ownerApiView.js";

const ok = (payload) => ({ ok: true, json: async () => payload });

test("Owner requests use protected URLs and obtain a fresh Cognito token for every call", async (t) => {
  const before = globalThis.fetch;
  t.after(() => { globalThis.fetch = before; });
  const calls = [];
  let n = 0;
  globalThis.fetch = async (url, config) => { calls.push({ url, config }); return ok({ source: "neon" }); };
  const api = makeOwnerApi(async () => `token-${++n}`);
  await api.approvals({ status: "APPROVED", search: "water & juice", offset: 50 });
  await api.batch("abc-id");
  await api.approve("abc-id");
  await api.reject("abc-id", "Below margin policy");
  await api.apply("abc-id");
  await api.users();
  await api.shops();
  await api.settings();
  await api.updateUser("user-id", { role: "CASHIER", shop_id: "shop-id" });
  await api.updateBusinessName("Team15 New Name");
  assert.equal(n, 10);
  assert.match(calls[0].url, /^\/api\/owner\/approvals\?status=APPROVED&search=water\+%26\+juice&limit=50&offset=50$/);
  assert.deepEqual(calls.slice(1).map((item) => item.url), [
    "/api/repricing/batches/abc-id", "/api/repricing/batches/abc-id/approve",
    "/api/repricing/batches/abc-id/reject", "/api/repricing/batches/abc-id/apply",
    "/api/owner/users", "/api/owner/shops", "/api/owner/settings",
    "/api/owner/users/user-id", "/api/owner/settings/business-name"
  ]);
  assert.deepEqual(calls.map((item) => item.config.headers.Authorization),
    Array.from({ length: 10 }, (_, index) => `Bearer token-${index + 1}`));
  assert.deepEqual(calls.map((item) => item.config.method),
    ["GET", "GET", "PATCH", "PATCH", "PATCH", "GET", "GET", "GET", "PATCH", "PUT"]);
  assert.deepEqual(JSON.parse(calls[3].config.body), { review_reason: "Below margin policy" });
  assert.deepEqual(JSON.parse(calls[8].config.body), { role: "CASHIER", shop_id: "shop-id" });
  assert.deepEqual(JSON.parse(calls[9].config.body), { name: "Team15 New Name" });
  assert.equal(Object.hasOwn(api, "createUser"), false, "Invitations are not enabled before Cognito provisioning");
});

test("absent Cognito token prevents Owner reads and writes before fetch", async (t) => {
  const before = globalThis.fetch;
  t.after(() => { globalThis.fetch = before; });
  globalThis.fetch = () => { throw new Error("Fetch must not occur"); };
  const api = makeOwnerApi(async () => null);
  await assert.rejects(() => api.approvals(), /Sign in with Cognito/);
  await assert.rejects(() => api.updateUser("id", { is_active: false }), /Sign in with Cognito/);
});

test("backend authorization errors show a useful message without disclosing tokens", async (t) => {
  const before = globalThis.fetch;
  t.after(() => { globalThis.fetch = before; });
  globalThis.fetch = async () => ({ ok: false, status: 403, json: async () => ({ code: "OWNER_REQUIRED", message: "Owner access required." }) });
  await assert.rejects(() => makeOwnerApi(async () => "very-secret-token").users(), (error) => {
    assert.match(error.message, /Owner access required/);
    assert.doesNotMatch(error.message, /very-secret-token/);
    assert.equal(error.code, "OWNER_REQUIRED");
    return true;
  });
});

test("Neon approval response normalizes exactly and rejects invalid payloads rather than using demo", () => {
  const read = mapOwnerApprovals({
    source: "neon", count: 1, summary: { pending: 1, pendingProducts: 2, approved: 0, rejected: 0 },
    requests: [{ id: "batch-1", title: "Reprice milk", status: "SUBMITTED", requester: "Nora", submittedAt: "2026-11-24T10:00:00Z", itemCount: 2, type: "Bulk repricing" }]
  });
  assert.equal(read.count, 1);
  assert.equal(read.requests[0].itemCount, 2);
  assert.equal(read.summary.pendingProducts, 2);
  assert.deepEqual(read.requests[0].items, []);
  assert.throws(() => mapOwnerApprovals({ source: "preview", requests: [] }), /unexpected data/);
  assert.throws(() => mapOwnerApprovals({ source: "neon", count: 0, summary: {}, requests: [] }), /unexpected data/);
});

test("batch review displays target margin as a snapshot, never asserts minimum compliance", () => {
  const detail = mapOwnerBatch({ batch: { items: [{
    product_id: "p1", sku: "FOO-1", name: "Milk", old_price: "10.00",
    proposed_price: "12.00", cost_snapshot: "7.0000", target_margin_percent: "25.00"
  }] } });
  assert.equal(detail.items[0].targetMargin, "25.00");
  assert.equal(Object.hasOwn(detail.items[0], "minMargin"), false);
  assert.throws(() => mapOwnerBatch({ batch: { items: null } }), /unexpected data/);
  assert.equal(validateLiveReview({ decision: "APPLIED", status: "APPROVED" }), null);
  assert.match(validateLiveReview({ decision: "APPLIED", status: "SUBMITTED" }), /no longer allows/);
  assert.match(validateLiveReview({ decision: "REJECTED", status: "SUBMITTED", reason: "bad" }), /5 and 500/);
});

test("real users omit emails, only active shops can be assigned, real settings retain server policies", () => {
  const staff = mapOwnerUsers({ source: "neon", users: [{
    id: "user-a", name: "Rana", role: "CASHIER", isActive: true,
    branchId: "branch-a", branchName: "Maadi"
  }] });
  assert.equal(staff[0].email, "");
  assert.equal(staff[0].status, "ACTIVE");
  const shops = mapOwnerShops({ source: "neon", shops: [{ id: "branch-a", name: "Maadi" }] });
  assert.deepEqual(buildStaffAccessPatch({ role: "CASHIER", branchId: "branch-a" }, shops), { role: "CASHIER", shop_id: "branch-a" });
  assert.deepEqual(buildStaffAccessPatch({ role: "PRODUCT_MANAGER", branchId: "branch-a" }, shops), { role: "PRODUCT_MANAGER", shop_id: null });
  assert.throws(() => buildStaffAccessPatch({ role: "OWNER", branchId: null }, shops), /Only Cashier/);
  assert.throws(() => buildStaffAccessPatch({ role: "CASHIER", branchId: "warehouse" }, shops), /active shop/);
  assert.equal(mapOwnerSettings({ source: "neon", businessName: "Team15", policies: {
    currency: "EGP", timezone: "Africa/Cairo", reservationMinutes: 10,
    returnsLocation: "Original shop only", damagedReturns: "Central warehouse inspection", pricingApproval: "Owner approval required"
  } }).name, "Team15");
});

test("Owner pages separate signed-out preview from authenticated protected Neon actions", () => {
  const pages = [
    "../../frontend/src/pages/owner/OwnerApprovalsCenter/ApprovalsCenter.jsx",
    "../../frontend/src/pages/owner/SettingsUserManagement/SettingsUserManagement.jsx"
  ].map((path) => readFileSync(new URL(path, import.meta.url), "utf8"));
  for (const page of pages) {
    assert.match(page, /authenticated && role === "OWNER"/);
    assert.match(page, /OwnerRoleWarning/);
    assert.match(page, /OwnerPreviewNotice/);
    assert.match(page, /new AbortController\(\)/);
    assert.match(page, /role="alert"|role=\{.*"alert"/);
  }
  assert.match(pages[0], /api\.apply\(selected\.id\)/);
  assert.match(pages[1], /Invitations await Cognito provisioning/);
  assert.match(pages[1], /api\.updateUser\(editing, changes\)/);
  assert.match(pages[1], /api\.updateBusinessName/);
  const proxy = readFileSync(new URL("../../frontend/vite.config.js", import.meta.url), "utf8");
  assert.match(proxy, /"\/api\/owner"/);
});
