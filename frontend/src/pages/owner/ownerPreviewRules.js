import { PREVIEW_BRANCHES } from "./ownerPreviewData.js";

export const STAFF_ROLES = Object.freeze({
  OWNER: "Owner", PRODUCT_MANAGER: "Product Manager", CASHIER: "Cashier"
});

export function previewApprovalSummary(records) {
  return {
    pending: records.filter((item) => item.status === "SUBMITTED").length,
    approved: records.filter((item) => item.status === "APPROVED").length,
    rejected: records.filter((item) => item.status === "REJECTED").length,
    pendingProducts: records.filter((item) => item.status === "SUBMITTED")
      .reduce((total, item) => total + item.items.length, 0)
  };
}

export function filterPreviewApprovals(records, { status = "ALL", search = "" } = {}) {
  const term = String(search).trim().toLowerCase();
  return records.filter((item) => (status === "ALL" || item.status === status) &&
    [item.id, item.title, item.category, item.requester, item.type]
      .some((text) => String(text).toLowerCase().includes(term)));
}

// Applies only to local React state; no network or database write is performed.
export function decidePreviewApproval(records, { id, decision, reason = "" }) {
  if (!Array.isArray(records) || !["APPROVED", "REJECTED"].includes(decision)) {
    return { records, error: "Choose a valid review decision." };
  }
  const item = records.find((entry) => entry.id === id);
  if (!item || item.status !== "SUBMITTED") {
    return { records, error: "Only submitted requests can be reviewed." };
  }
  if (decision === "REJECTED" && reason.trim().length < 10) {
    return { records, error: "Enter at least 10 characters explaining the rejection." };
  }
  return {
    records: records.map((entry) => entry.id === id
      ? { ...entry, status: decision, reviewReason: reason.trim(), reviewedInPreview: true }
      : entry),
    error: null
  };
}

export function filterPreviewStaff(records, { search = "", role = "ALL", status = "ALL" } = {}) {
  const term = String(search).trim().toLowerCase();
  return records.filter((person) =>
    (role === "ALL" || person.role === role) &&
    (status === "ALL" || person.status === status) &&
    [person.name, person.email, person.id].some((value) => value.toLowerCase().includes(term)));
}

export function previewStaffSummary(records) {
  return {
    total: records.length,
    active: records.filter((person) => person.status === "ACTIVE").length,
    cashiers: records.filter((person) => person.role === "CASHIER").length,
    managers: records.filter((person) => person.role === "PRODUCT_MANAGER").length
  };
}

export function savePreviewStaff(records, person, editingId = null) {
  const name = String(person.name ?? "").trim();
  const email = String(person.email ?? "").trim().toLowerCase();
  const role = person.role;
  if (name.length < 2) return { records, error: "Enter the employee's full name." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { records, error: "Enter a valid email address." };
  }
  if (records.some((entry) => entry.email.toLowerCase() === email && entry.id !== editingId)) {
    return { records, error: "This email already belongs to a preview employee." };
  }
  if (!Object.hasOwn(STAFF_ROLES, role)) return { records, error: "Choose a valid staff role." };
  const original = records.find((entry) => entry.id === editingId);
  if (role === "OWNER" || original?.role === "OWNER") {
    return { records, error: "Owner accounts cannot be created or edited from this form." };
  }
  const branchId = role === "CASHIER" ? person.branchId : null;
  if (role === "CASHIER" && !PREVIEW_BRANCHES.some((branch) => branch.id === branchId)) {
    return { records, error: "A cashier must be assigned to exactly one shop." };
  }
  if (editingId && !original) return { records, error: "The employee could not be found." };
  const next = {
    id: editingId ?? `PREVIEW-${records.length + 1}`, name, email, role, branchId,
    status: original?.status ?? "INVITED", lastSeen: original?.lastSeen ?? "Never"
  };
  return {
    records: editingId
      ? records.map((entry) => entry.id === editingId ? next : entry)
      : [...records, next],
    error: null
  };
}

export function togglePreviewStaffStatus(records, id) {
  const target = records.find((entry) => entry.id === id);
  if (!target || target.role === "OWNER") {
    return { records, error: "The Owner account cannot be deactivated here." };
  }
  return {
    records: records.map((entry) => entry.id === id
      ? { ...entry, status: entry.status === "INACTIVE" ? "ACTIVE" : "INACTIVE" }
      : entry),
    error: null
  };
}
