# Draft API Contract — Routes Only (No Handlers Implemented)

One API Gateway base URL. Express is inside each domain Lambda. Payload
schemas, error/status codes and cross-module ownership need team review before
implementation. Every sensitive route requires backend authorization.

## Products Lambda — `/api/products/*`

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/products` | Search/list |
| POST | `/api/products` | Create product |
| GET | `/api/products/:id` | Product details |
| PATCH | `/api/products/:id` | Edit/archive |
| GET | `/api/products/barcode/:barcode` | External metadata suggestion |
| GET | `/api/products/:id/price-history` | Applied price changes |
| POST | `/api/products/:id/price-changes` | Single price proposal |
| POST | `/api/products/repricing/preview` | Bulk preview + margin checks |
| POST | `/api/products/repricing/submit` | Propose bulk changes |
| GET | `/api/products/:id/alternatives` | Shop-available substitute suggestions |

## Inventory Lambda — `/api/inventory/*`

- `GET /api/inventory/locations/:id/stock`
- `GET /api/inventory/replenishment`
- `GET /api/inventory/stock-requests`
- `POST /api/inventory/stock-requests`
- `PATCH /api/inventory/stock-requests/:id`
- `GET /api/inventory/suppliers`
- `POST /api/inventory/suppliers`
- `PATCH /api/inventory/suppliers/:id`
- `GET /api/inventory/purchase-orders`
- `POST /api/inventory/purchase-orders`
- `POST /api/inventory/purchase-orders/:id/decision`
- `POST /api/inventory/purchase-orders/:id/receipts`
- `GET /api/inventory/transfers`
- `POST /api/inventory/transfers`
- `POST /api/inventory/transfers/:id/decision`
- `POST /api/inventory/transfers/:id/dispatch`
- `POST /api/inventory/transfers/:id/confirm-receipt`
- `POST /api/inventory/transfers/:id/resolve-discrepancy`
- `GET /api/inventory/stock-counts`
- `POST /api/inventory/stock-counts`
- `POST /api/inventory/stock-counts/:id/decision`

## Sales Lambda — `/api/sales/*`

- `POST /api/sales/reservations`
- `DELETE /api/sales/reservations/:id`
- `POST /api/sales/checkout`
- `GET /api/sales/`
- `GET /api/sales/:id`
- `GET /api/sales/returns`
- `POST /api/sales/returns`
- `GET /api/sales/returns/:id`
- `POST /api/sales/returns/:id/decision`
- `GET /api/sales/reports/overview`
- `GET /api/sales/reports/products`
- `GET /api/sales/reports/trends`
- `GET /api/sales/reports/export`

**Before implementation:** keep a shared response/error format, decide request
schemas and role matrix, and do not implement non-atomic checkout by calling
two Lambdas for separate stock and sale transactions. The Sales Lambda may
update the agreed shared stock tables in its *one* PostgreSQL transaction.
