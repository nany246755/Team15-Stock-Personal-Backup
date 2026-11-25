import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  PREVIEW_APPROVALS, PREVIEW_BRANCHES, PREVIEW_STAFF
} from "../../frontend/src/pages/owner/ownerPreviewData.js";
import {
  decidePreviewApproval, filterPreviewApprovals, filterPreviewStaff,
  previewApprovalSummary, previewStaffSummary, savePreviewStaff,
  togglePreviewStaffStatus
} from "../../frontend/src/pages/owner/ownerPreviewRules.js";

test("sample Owner approvals show accurate pending totals and one product-line total", () => {
  assert.deepEqual(previewApprovalSummary(PREVIEW_APPROVALS), {
    pending: 3, approved: 1, rejected: 1, pendingProducts: 4
  });
  assert.equal(filterPreviewApprovals(PREVIEW_APPROVALS, { status: "SUBMITTED" }).length, 3);
  assert.equal(filterPreviewApprovals(PREVIEW_APPROVALS, { search: "BEVERAGES" }).length, 1);
});

test("only submitted requests may be approved in local preview state", () => {
  const initial = PREVIEW_APPROVALS.map((item) => ({ ...item }));
  const result = decidePreviewApproval(initial, { id: "PR-208", decision: "APPROVED" });
  assert.equal(result.error, null);
  assert.equal(result.records.find((item) => item.id === "PR-208").status, "APPROVED");
  assert.equal(initial.find((item) => item.id === "PR-208").status, "SUBMITTED");
  assert.match(decidePreviewApproval(result.records, { id: "PR-208", decision: "APPROVED" }).error, /Only submitted/);
  assert.match(decidePreviewApproval(initial, { id: "PR-205", decision: "APPROVED" }).error, /Only submitted/);
});

test("rejection requires a meaningful reason and does not mutate source fixtures", () => {
  assert.match(decidePreviewApproval(PREVIEW_APPROVALS, { id: "PR-206", decision: "REJECTED", reason: "no" }).error, /10 characters/);
  const result = decidePreviewApproval(PREVIEW_APPROVALS, { id: "PR-206", decision: "REJECTED", reason: "Margin is below policy." });
  assert.equal(result.error, null);
  assert.equal(result.records.find((item) => item.id === "PR-206").reviewReason, "Margin is below policy.");
  assert.equal(PREVIEW_APPROVALS.find((item) => item.id === "PR-206").status, "SUBMITTED");
});

test("sample team has three cashiers, one shop each, and company-wide managers", () => {
  const { cashiers, managers, total } = previewStaffSummary(PREVIEW_STAFF);
  assert.equal(total, PREVIEW_STAFF.length);
  assert.equal(cashiers, 3);
  assert.equal(managers, 2);
  assert.ok(PREVIEW_STAFF.filter((person) => person.role === "CASHIER")
    .every((person) => PREVIEW_BRANCHES.some((branch) => branch.id === person.branchId)));
  assert.ok(PREVIEW_STAFF.filter((person) => person.role !== "CASHIER")
    .every((person) => person.branchId === null));
});

test("cashier creation requires a valid branch and unique email", () => {
  const input = { name: "Test Person", email: "test@example.com", role: "CASHIER", branchId: "" };
  assert.match(savePreviewStaff(PREVIEW_STAFF, input).error, /exactly one shop/);
  assert.match(savePreviewStaff(PREVIEW_STAFF, { ...input, branchId: "unknown" }).error, /exactly one shop/);
  const result = savePreviewStaff(PREVIEW_STAFF, { ...input, branchId: "maadi" });
  assert.equal(result.error, null);
  assert.equal(result.records.at(-1).status, "INVITED");
  assert.equal(result.records.at(-1).branchId, "maadi");
  assert.equal(PREVIEW_STAFF.length, 6, "original records remain unchanged");
  assert.match(savePreviewStaff(result.records, { ...input, branchId: "maadi" }).error, /already belongs/);
});

test("a promoted Product Manager loses cashier shop scoping", () => {
  const previous = PREVIEW_STAFF.find((person) => person.id === "U-103");
  const result = savePreviewStaff(PREVIEW_STAFF, { ...previous, role: "PRODUCT_MANAGER" }, previous.id);
  assert.equal(result.error, null);
  assert.equal(result.records.find((person) => person.id === previous.id).branchId, null);
});

test("Owner accounts cannot be added, edited or deactivated from the normal staff form", () => {
  const owner = PREVIEW_STAFF.find((person) => person.role === "OWNER");
  assert.match(savePreviewStaff(PREVIEW_STAFF, { ...owner, email: "new-owner@example.com" }).error, /Owner accounts/);
  assert.match(savePreviewStaff(PREVIEW_STAFF, { ...owner }, owner.id).error, /Owner accounts/);
  assert.match(togglePreviewStaffStatus(PREVIEW_STAFF, owner.id).error, /Owner account/);
  const cashier = PREVIEW_STAFF.find((person) => person.role === "CASHIER" && person.status === "ACTIVE");
  const changed = togglePreviewStaffStatus(PREVIEW_STAFF, cashier.id);
  assert.equal(changed.records.find((person) => person.id === cashier.id).status, "INACTIVE");
});

test("staff search, role and status filters compose correctly", () => {
  assert.equal(filterPreviewStaff(PREVIEW_STAFF, { role: "CASHIER", status: "ACTIVE" }).length, 2);
  assert.equal(filterPreviewStaff(PREVIEW_STAFF, { search: "OMAR" }).length, 1);
  assert.equal(filterPreviewStaff(PREVIEW_STAFF, { search: "example.com" }).length, PREVIEW_STAFF.length);
});

test("new Owner routes and enabled navigation entries are present", () => {
  const routes = readFileSync(new URL("../../frontend/src/routes/AppRoutes.jsx", import.meta.url), "utf8");
  const navigation = readFileSync(new URL("../../frontend/src/routes/navigation.js", import.meta.url), "utf8");
  assert.match(routes, /path="\/owner\/approvals" element=\{<ApprovalsCenter \/>\}/);
  assert.match(routes, /path="\/owner\/settings" element=\{<SettingsUserManagement \/>\}/);
  assert.match(navigation, /label: "Approvals Center"[^\n]*enabled: true/);
  assert.match(navigation, /label: "Settings & User Management"[^\n]*enabled: true/);
});
