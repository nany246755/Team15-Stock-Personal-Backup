// In Vite development, /api/products is forwarded to localhost:3001 by
// vite.config.js. Set VITE_PRODUCTS_API_BASE_URL only when using a separate
// deployed API origin (and configure CORS there).
const API_BASE_URL = (import.meta.env.VITE_PRODUCTS_API_BASE_URL ?? "")
  .replace(/\/+$/, "");

async function request(path, options = {}) {
  const { headers, ...rest } = options;
  let response;

  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...rest,
      headers: {
        Accept: "application/json",
        ...(rest.body ? { "Content-Type": "application/json" } : {}),
        ...headers
      }
    });
  } catch {
    throw new Error("Cannot reach the Products API. Check that the backend is running on port 3001.");
  }

  const body = await response.json().catch(() => null);

  if (!response.ok) {
    const fieldErrors = body?.errors && typeof body.errors === "object"
      ? Object.values(body.errors).join(" ")
      : "";
    const message = fieldErrors || body?.message || body?.error?.message ||
      `Request failed (HTTP ${response.status}).`;
    const error = new Error(message);
    error.status = response.status;
    throw error;
  }

  return body;
}

export const productApi = {
  getAll: (signal) => request("/api/products", { signal }),
  getCategories: (signal) => request("/api/products/categories", { signal }),
  getById: (id) => request(`/api/products/${encodeURIComponent(id)}`),
  create: (product) => request("/api/products", {
    method: "POST",
    body: JSON.stringify(product)
  }),
  update: (id, changes) => request(`/api/products/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(changes)
  }),
  archive: (id) => request(`/api/products/${encodeURIComponent(id)}/archive`, {
    method: "PATCH"
  }),
  reactivate: (id) => request(`/api/products/${encodeURIComponent(id)}/reactivate`, {
    method: "PATCH"
  }),
  getDeletionEligibility: (id) =>
    request(`/api/products/${encodeURIComponent(id)}/deletion-eligibility`),
  delete: (id) => request(`/api/products/${encodeURIComponent(id)}`, {
    method: "DELETE"
  })
};
