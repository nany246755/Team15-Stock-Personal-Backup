import { useEffect, useState } from "react";
import { usePricingAccess } from "../context/PricingAccessContext.jsx";
import { makeProductDashboardApi } from "../services/productDashboardApi.js";
import { deriveProductDashboardView } from "../pages/dashboards/shared/productDashboardView.js";

export function useProductDashboard() {
  const { authenticated, role, getAccessToken } = usePricingAccess();
  const [state, setState] = useState({ loading: false, data: null, error: null });

  useEffect(() => {
    if (!authenticated) {
      setState({ loading: false, data: null, error: null });
      return;
    }
    const controller = new AbortController();
    setState({ loading: true, data: null, error: null });
    makeProductDashboardApi(getAccessToken).summary(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setState({ loading: false, data, error: null });
      })
      .catch((error) => {
        if (!controller.signal.aborted) setState({ loading: false, data: null, error: error.message });
      });
    return () => controller.abort();
  }, [authenticated, getAccessToken]);

  return {
    ...deriveProductDashboardView({ authenticated, ...state }),
    authenticated, role
  };
}
