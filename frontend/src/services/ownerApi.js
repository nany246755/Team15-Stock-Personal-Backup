import { pricingRequest } from "./pricingApi.js";

// The Owner endpoints share the Product Lambda in local development. Every
// request independently obtains a Cognito access token via pricingRequest.
export function makeOwnerApi(getAccessToken) {
  const get = (path, signal) => pricingRequest(path, getAccessToken, { signal });
  const write = (method, path, body) => pricingRequest(path, getAccessToken, { method, body });
  const id = (value) => encodeURIComponent(value);
  return {
    approvals: ({ status = "SUBMITTED", search = "", limit = 50, offset = 0 } = {}, signal) =>
      get(`/api/owner/approvals?${new URLSearchParams({ status, search, limit: String(limit), offset: String(offset) })}`, signal),
    batch: (batchId, signal) => get(`/api/repricing/batches/${id(batchId)}`, signal),
    approve: (batchId) => write("PATCH", `/api/repricing/batches/${id(batchId)}/approve`),
    reject: (batchId, reason) => write("PATCH", `/api/repricing/batches/${id(batchId)}/reject`, { review_reason: reason }),
    apply: (batchId) => write("PATCH", `/api/repricing/batches/${id(batchId)}/apply`),
    users: (signal) => get("/api/owner/users", signal),
    shops: (signal) => get("/api/owner/shops", signal),
    settings: (signal) => get("/api/owner/settings", signal),
    updateUser: (userId, values) => write("PATCH", `/api/owner/users/${id(userId)}`, values),
    updateBusinessName: (name) => write("PUT", "/api/owner/settings/business-name", { name })
    // POST /api/owner/users intentionally excluded: Cognito provisioning is pending.
  };
}
