# Team15 Dashboard Integration — Stage 1: Products Lambda (Nany)

This is a small, **product-only patch** for the current Team15_ShopInventory project. It preserves all existing Product Catalogue, Pricing, Bulk Repricing, and Safe Deletion functionality and **does not touch the Inventory or Sales Lambdas**. Do not install the earlier, full three-Lambda dashboard package at this stage.

## Endpoint

`GET /api/dashboard/products/summary`

This is a **read-only**, Cognito-protected endpoint on the existing Products Lambda (`localhost:3001`). No database migrations are necessary beyond the project's already existing migrations `001`–`005`.

| Response field | Business meaning | Scope |
|---|---|---|
| `catalogue.activeProducts` | Active products in Neon | Company-wide |
| `catalogue.categories` | Distinct categories of active products | Company-wide |
| `catalogue.unpricedProducts` | Active products with `selling_price = 0` | Company-wide |
| `priceTasks` | Current actor's draft/submitted repricing proposals plus unpriced products | Manager's own proposals; Owners may see all |
| `approvalCount` | Submitted repricing batches pending Owner decision | **Owner response only** |
| `approvals` | Recent submitted batches with reasons, counts, requester | **Owner response only** |

The endpoint does not calculate stock availability, purchase orders, sales revenue, gross profit, or branch performance. Those are owned by Inventory (Zeinab) and Sales (Andro), which we will integrate separately. No dashboard endpoint applies or approves a price change.

## How to install into your current project

1. Make a Git commit or backup of your current working changes.
2. Extract `Team15_Product_Dashboard_Stage1.zip` into the **repository root** (containing `backend`, `frontend`, `database`, `tests`). Merge matching files. The only existing files this package updates are:
   - `backend/lambdas/products/app.js`: adds a route import and one `app.use()` line; all existing routes are preserved.
   - `frontend/vite.config.js`: adds one proxy for `/api/dashboard/products` to port 3001; other routes stay unchanged.
3. The new product dashboard files live under the existing `products/controllers`, `products/services`, `products/repositories`, and `products/routes`. A small shared read-only transaction helper lives in `backend/shared/dashboard`.
4. Leave `backend/lambdas/inventory` and `backend/lambdas/sales` exactly as they are. We will coordinate their endpoints with their owners later.

## Test locally

From the repository root:

```powershell
node --test tests/dashboards/productDashboardBackend.test.mjs
node --test tests/products/*.test.mjs tests/dashboards/*.test.mjs
```

Start your existing Products Lambda as before:

```powershell
cd backend
npm run dev:products
```

Import `docs/postman/Team15_Products_Dashboard_Stage1.postman_collection.json`. Set `cognitoAccessToken` to a **valid Cognito ACCESS token** for a user with an active `app_users` row and `OWNER` or `PRODUCT_MANAGER` role. The POSTMAN URL is:

`http://localhost:3001/api/dashboard/products/summary`

Expected results:

- **200** with real Neon product counts and the authorized role's pricing queue.
- **401** without a valid access token.
- **403** for a Cashier or unprovisioned account.
- **503** if Cognito setup, role lookup, or Neon database access is unavailable.

An access token from Cognito is required even for read-only dashboard data. We do **not** add a temporary public bypass while the login teammate is working.

## Frontend stage boundary

`frontend/src/services/productDashboardApi.js` provides `makeProductDashboardApi(getAccessToken).summary(signal)` for the later dashboard integration. It obtains a fresh access token through the existing pricing API helper. The single new Vite proxy routes it to the Products Lambda.

**The Owner and Product Manager JSX screens remain in their current sample-preview mode for now.** This is intentional: their sales, stock, and purchase widgets still depend on other teammates. Once Inventory and Sales provide their endpoints and Cognito login is ready, we will connect all sections and clearly distinguish live data from demo previews.

## Files included in this ZIP

- `backend/lambdas/products/app.js`
- `backend/lambdas/products/controllers/productDashboardController.js`
- `backend/lambdas/products/services/productDashboardService.js`
- `backend/lambdas/products/repositories/productDashboardRepository.js`
- `backend/lambdas/products/routes/productDashboardRoutes.js`
- `backend/shared/dashboard/dashboardHttp.js`
- `frontend/src/services/productDashboardApi.js`
- `frontend/vite.config.js`
- `tests/dashboards/productDashboardBackend.test.mjs`
- This guide and the Postman collection.

Offline tests do **not** execute SQL against your Neon instance or verify a real JWT. Complete the Postman checks after Cognito is configured.
