import { useState } from "react";

import "./styles/inventory-polish.css";

import WarehouseInventoryReorder from "./pages/inventory/WarehouseInventoryReorder/WarehouseInventoryReorder.jsx";

import ShopInventoryRequests from "./pages/inventory/ShopInventoryStockRequests/ShopInventoryRequests.jsx";

import PurchaseOrdersReceiving from "./pages/inventory/PurchaseOrdersReceiving/PurchaseOrdersReceiving.jsx";

import StockTransfers from "./pages/inventory/StockTransfers/StockTransfers.jsx";

import StockCountsAudit from "./pages/inventory/StockCountsAudit/StockCountsAudit.jsx";

export default function App() {
  const [activePage, setActivePage] = useState("warehouse");

const pages = [
  ["warehouse", "Warehouse Inventory"],
  ["shop", "Shop Inventory & Requests"],
  ["purchase", "Purchase Orders & Receiving"],
  ["transfers", "Stock Transfers"],
  ["audit", "Stock Counts & Audit"],
];


  return (
    <div className="inventory-workspace">
      <nav
        className="inventory-main-nav"
        aria-label="Inventory navigation"
      >
        {pages.map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={`inventory-nav-button ${
              activePage === key ? "active" : ""
            }`}
            onClick={() => setActivePage(key)}
            aria-current={
              activePage === key ? "page" : undefined
            }
          >
            {label}
          </button>
        ))}
      </nav>

      {activePage === "warehouse" && (
        <WarehouseInventoryReorder />
      )}

      {activePage === "shop" && (
        <ShopInventoryRequests />
      )}

      {activePage === "purchase" && (
        <PurchaseOrdersReceiving />
      )}

      {activePage === "transfers" && (
  <StockTransfers />
)}
{activePage === "audit" && (
  <StockCountsAudit />
)}
    </div>
  );
}
