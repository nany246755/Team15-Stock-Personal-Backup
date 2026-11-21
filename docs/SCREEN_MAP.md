# Agreed Website Screens — 18 Total

All screens belong to **one React + Tailwind web application**. The three
dashboards have different role-specific views; they are not separate apps.
Screens do **not** yet contain components or implementation.

| # | Screen folder | Main use | Initial team ownership |
|---|---|---|---|
| 1 | `auth/Login` | Cognito sign-in; show appropriate dashboard after login | Shared, assign later |
| 2 | `dashboards/OwnerDashboard` | Company-wide shops, sales, margins, alerts and approvals | Shared, assign later |
| 3 | `dashboards/ProductManagerDashboard` | Catalogue, pricing, warehouse, requests, purchasing | Shared, assign later |
| 4 | `dashboards/CashierDashboard` | Assigned-shop sales, stock, returns and tasks | Shared, assign later |
| 5 | `owner/OwnerApprovalsCenter` | Price exceptions, POs, transfers, returns and counts | Shared, assign later |
| 6 | `owner/SettingsUserManagement` | Roles, cashier assignments, thresholds, non-secret settings | Shared, assign later |
| 7 | `products/ProductCatalogue` | Products, archive/search, barcode metadata suggestions | Nany |
| 8 | `products/ProductDetailsPricing` | Gross margins, price history, product alternatives | Nany |
| 9 | `products/BulkRepricing` | Preview, category margins, approval and price history | Nany |
| 10 | `inventory/WarehouseInventoryReorderPlanning` | Warehouse balances and hybrid replenishment | Zeinab |
| 11 | `inventory/ShopInventoryStockRequests` | Shop stock and requests to central warehouse | Zeinab |
| 12 | `inventory/PurchaseOrdersReceiving` | Suppliers, PO approvals and partial receipts | Zeinab |
| 13 | `inventory/StockTransfers` | Approve, dispatch, receive and resolve discrepancies | Zeinab |
| 14 | `inventory/StockCountsAudit` | Physical counts, discrepancy approval and audit | Zeinab |
| 15 | `sales/CheckoutPOS` | Multi-product checkout, stock reservation, cash/card-machine record | Andro |
| 16 | `sales/SalesHistory` | Completed sales, by shop, with authorized access | Andro |
| 17 | `sales/ReturnsManagement` | Original-shop returns and damaged-item handling | Andro |
| 18 | `sales/ProfitAnalyticsReports` | Historical gross profit and exports | Andro |

Role permissions are checked **in the backend**, not only by hiding UI links.
One shared sidebar/layout can be reused while its links change by role.
