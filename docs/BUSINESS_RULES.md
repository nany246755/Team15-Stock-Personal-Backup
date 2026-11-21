# Approved Business Rules — Team 15

## Shop and warehouse model

- One central warehouse receives supplier purchases; it supplies many shops.
- Normal stock transfers run warehouse → shop after Owner approval, and the
  shop confirms the quantity received. Differences are investigated.
- Damaged customer returns are the exception: shop → warehouse for inspection.
- Products and standard selling prices are common across all shops; on-hand
  stock and reservations are per-location. There is **one global** moving-
  average unit cost per product.
- Cashiers work at one shop at a time. Only the Owner changes their current
  assignment in the system; employee contracts are outside project scope.

## Eight finalized database decisions

1. Pricing uses **gross margin = (selling price − cost) ÷ selling price × 100**.
2. Each product category has its own Owner-configured minimum margin.
3. Alternatives match the category, selected shop's available stock and
   similar price. Exact similarity tolerance is configurable, not assumed.
4. Replenishment combines location reorder points, actual demand, lead time,
   safety stock and proposed target coverage.
5. POS reservations last at most **10 minutes**.
6. Returns are accepted **only at the shop where the sale occurred**.
7. Damaged returns remain non-sellable and go to the warehouse for inspection.
8. A PostgreSQL **transactional outbox** records committed events; a future
   publisher sends them to EventBridge with retries and consumer deduplication.

## Other agreed behaviors

- Supplier POs may have multiple partial receipts; the warehouse cost updates
  using the company-wide weighted moving-average formula.
- Selling unavailable stock (overselling) is forbidden; sale/stock operations
  must be atomic within PostgreSQL and idempotent under retries.
- Cash or an external card machine can be recorded, without storing card data
  or processing payments through the website.
- Owner approves restricted actions and price exceptions. Product Manager
  proposes product/warehouse work; Cashier handles assigned-shop activity.
- Price history and sale-time price/cost snapshots remain auditable.
- EventBridge is for asynchronous follow-on work, not a replacement for
  atomic inventory or sale transactions.

The SQL supplies tables/constraints, **not executable business workflows**.
Implement the services, authorization, locking, retries and page flows later.
