# Team Responsibilities

## Product domain — Nany

- Screens: Product Catalogue; Product Details & Pricing; Bulk Repricing.
- Non-CRUD logic 1: calculate **gross margin on selling price** and enforce
  Owner-configured category-specific minimum margins.
- Non-CRUD logic 2: bulk price previews and approval, with stale-price/cost
  protection and historical change records.
- Non-CRUD logic 3: alternative products by matching category, similar price,
  and real availability **at the current shop**.
- Barcode lookup is a suggestion, not automatic saving; manual fallback exists.

## Inventory domain — Zeinab

- Screens: Warehouse Inventory & Reorder Planning; Shop Inventory & Stock
  Requests; Purchase Orders & Receiving; Stock Transfers; Stock Counts & Audit.
- Non-CRUD logic 1: replenishment proposals combining reorder points, sales
  demand, supplier/location lead times and safety stock.
- Non-CRUD logic 2: approved warehouse-to-shop transfer lifecycle: dispatch,
  in transit, actual receiving, shortages and discrepancy resolution.
- Non-CRUD logic 3: partial PO receiving and **one global moving-average
  acquisition cost per product**, unchanged by internal transfers.

## Sales domain — Andro

- Screens: Checkout (POS); Sales History; Returns Management; Profit Analytics.
- Non-CRUD logic 1: 10-minute per-shop reservations, atomic checkout,
  concurrency and idempotency to prevent overselling.
- Non-CRUD logic 2: original-shop Owner-approved returns, cumulative quantity
  limits, sellable restock versus damaged quarantine/reverse transfer.
- Non-CRUD logic 3: profit analytics based on historical sale-price and
  global-cost snapshots, not today's prices and costs.

## Shared screens and integration

- Login, three dashboards, Owner Approvals Center, and Settings/User
  Management are **not yet divided among the three teammates**.
- One shared API contract, event naming convention and Postgres transaction
  rules apply across modules. Team reviews changes to `backend/shared/`,
  `database/`, `docs/`, `frontend/src/components/`, and `infrastructure/`.
- There are three Lambdas **only**. Do not quietly add a fourth Lambda for
  user settings. The team must allocate shared endpoints to an existing one.

The application roles **Owner, Product Manager, Cashier** are not the same
thing as the three developers' assignments.
