import {
  DEMO_MANAGER_CATALOGUE, DEMO_MANAGER_PRICE_TASKS, DEMO_OWNER_APPROVALS
} from "./dashboardDemoData.js";

// Never use preview figures as a fallback after Cognito sign-in.
// Stock, sales, and purchasing retain their separately labeled mock previews.
export function deriveProductDashboardView({ authenticated, loading, data, error }) {
  if (!authenticated) {
    return {
      status: "preview", error: null,
      catalogue: DEMO_MANAGER_CATALOGUE,
      priceTasks: DEMO_MANAGER_PRICE_TASKS,
      approvals: DEMO_OWNER_APPROVALS,
      approvalCount: DEMO_OWNER_APPROVALS.length
    };
  }
  const unavailable = (message, status = "error") => ({
    status, error: message, catalogue: null, priceTasks: [], approvals: [], approvalCount: null
  });
  if (error) return unavailable(error);
  if (loading || !data) return unavailable(null, "loading");
  if (data.source !== "neon" || !data.catalogue ||
      ![data.catalogue.activeProducts, data.catalogue.categories, data.catalogue.unpricedProducts]
        .every((value) => Number.isInteger(value) && value >= 0) ||
      !Array.isArray(data.priceTasks)) {
    return unavailable("The Products Lambda returned an unexpected response.");
  }
  if (data.approvals !== undefined && !Array.isArray(data.approvals)) {
    return unavailable("The pricing approvals response is invalid.");
  }
  if (data.approvalCount !== undefined &&
      (!Number.isInteger(data.approvalCount) || data.approvalCount < 0)) {
    return unavailable("The pricing approval count is invalid.");
  }
  return {
    status: "live", error: null, catalogue: data.catalogue,
    priceTasks: data.priceTasks,
    approvals: data.approvals ?? [], approvalCount: data.approvalCount ?? null
  };
}
