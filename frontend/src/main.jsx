import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router";
import AppShell from "./components/layout/AppShell";
import OwnerDashboard from "./pages/dashboards/OwnerDashboard/OwnerDashboard";
import ProductManagerDashboard from "./pages/dashboards/ProductManagerDashboard/ProductManagerDashboard";
import ProductCatalogue from "./pages/products/ProductCatalogue/ProductCatalogue";
import ProductDetailsPricing from "./pages/products/ProductDetailsPricing/ProductDetailsPricing";
import BulkRepricing from "./pages/products/BulkRepricing/BulkRepricing";
import ApprovalsCenter from "./pages/owner/OwnerApprovalsCenter/ApprovalsCenter";
import SettingsUserManagement from "./pages/owner/SettingsUserManagement/SettingsUserManagement";
import { PricingAccessProvider } from "./context/PricingAccessContext";
import "./styles/index.css";

// PREVIEW ONLY: this role switcher keeps the sidebar consistent as reviewers
// navigate between the two new dashboards and existing product pages.
// It does NOT authenticate or authorize anybody. Replace it with the team's
// Cognito role-based ProtectedRoute when that integration is ready.
function PreviewAppShell() {
  const { pathname } = useLocation();
  const [role, setRole] = useState(() => pathname === "/dashboard/product-manager" ? "PRODUCT_MANAGER" : "OWNER");
  useEffect(() => {
    if (pathname === "/dashboard/product-manager") setRole("PRODUCT_MANAGER");
    if (pathname === "/dashboard/owner") setRole("OWNER");
  }, [pathname]);
  return <AppShell role={role} userName="Nany Tamer" />;
}

// Merge these routes with the teammate's main router when Cognito is ready.
createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <BrowserRouter>
      <PricingAccessProvider>
        <Routes>
          <Route element={<PreviewAppShell />}>
            <Route path="/" element={<Navigate to="/dashboard/owner" replace />} />
            <Route path="/dashboard" element={<Navigate to="/dashboard/owner" replace />} />
            <Route path="/dashboard/owner" element={<OwnerDashboard />} />
            <Route path="/dashboard/product-manager" element={<ProductManagerDashboard />} />
            <Route path="/products/catalogue" element={<ProductCatalogue />} />
            <Route path="/products/details" element={<ProductDetailsPricing />} />
            <Route path="/products/repricing" element={<BulkRepricing />} />
            <Route path="/owner/approvals" element={<ApprovalsCenter />} />
            <Route path="/owner/settings" element={<SettingsUserManagement />} />
            <Route path="*" element={<Navigate to="/dashboard/owner" replace />} />
          </Route>
        </Routes>
      </PricingAccessProvider>
    </BrowserRouter>
  </React.StrictMode>
);
