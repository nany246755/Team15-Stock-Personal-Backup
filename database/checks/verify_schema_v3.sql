-- Team 15 v3 checks. READ ONLY. Run after 001 -> 002 -> 003.
-- On an empty development database, expect 40 public base tables.

SELECT COUNT(*) AS public_table_count
  FROM information_schema.tables
 WHERE table_schema = 'public' AND table_type = 'BASE TABLE';

SELECT code, name, location_type, is_default, active
  FROM branches ORDER BY location_type, code;

-- Expect exactly 1 warehouse, and 1 default shop from v2.
SELECT COUNT(*) FILTER (WHERE location_type = 'WAREHOUSE') AS warehouses,
       COUNT(*) FILTER (WHERE is_default AND location_type = 'SHOP') AS default_shops
  FROM branches;

-- Expect zero rows: each cashier has at most one active shop.
SELECT user_id, COUNT(*) AS active_assignments
  FROM employee_shop_assignments WHERE ended_at IS NULL
 GROUP BY user_id HAVING COUNT(*) > 1;

-- Expect zero rows: existing global sellable quantities match location sums.
SELECT * FROM v_branch_stock_reconciliation WHERE NOT is_consistent;

-- Expect zero rows: no return is recorded at a different shop than its sale.
SELECT r.id AS return_id, r.branch_id AS return_shop, s.branch_id AS sale_shop
  FROM sale_returns r JOIN sales s ON s.id = r.sale_id
 WHERE r.branch_id IS DISTINCT FROM s.branch_id;

-- Expect zero rows: no shop receipt was mistakenly counted as sellable if
-- marked damaged, and no restock at a non-original shop.
SELECT ri.sale_return_id, ri.sale_item_id, ri.restock_branch_id, s.branch_id
  FROM return_items ri
  JOIN sale_returns r ON r.id = ri.sale_return_id
  JOIN sales s ON s.id = r.sale_id
 WHERE ri.restock_quantity > 0 AND ri.restock_branch_id IS DISTINCT FROM s.branch_id;

-- v2 historical POs might target MAIN; review these rather than overwriting.
SELECT po.id, po.status, b.code AS historical_receiving_location
  FROM purchase_orders po JOIN branches b ON b.id = po.branch_id
 WHERE b.location_type <> 'WAREHOUSE';

-- v2 historical branch->branch transfers: investigate; do not rewrite silently.
SELECT t.id, t.status, t.transfer_kind,
       from_b.code AS origin, to_b.code AS destination
  FROM stock_transfers t
  JOIN branches from_b ON from_b.id = t.from_branch_id
  JOIN branches to_b ON to_b.id = t.to_branch_id
 WHERE NOT (
   (t.transfer_kind = 'REPLENISHMENT' AND
     from_b.location_type = 'WAREHOUSE' AND to_b.location_type = 'SHOP')
   OR (t.transfer_kind = 'DAMAGED_RETURN' AND
     from_b.location_type = 'SHOP' AND to_b.location_type = 'WAREHOUSE')
 );

-- Categories with no active category-specific pricing rule must be configured
-- by the Owner before allowing new price changes.
SELECT c.name AS category_missing_margin_rule
  FROM product_categories c
 WHERE c.active AND NOT EXISTS (
   SELECT 1 FROM pricing_rules r
    WHERE r.scope = 'CATEGORY' AND r.active AND r.category = c.name
 ) ORDER BY c.name;

-- Product/location combinations missing lead-time input: recommendation is
-- deliberately NULL until a policy is configured.
SELECT b.branch_id, b.product_id
  FROM branch_stock_balances b
  LEFT JOIN inventory_policies p
    ON p.branch_id = b.branch_id AND p.product_id = b.product_id
 WHERE p.replenishment_lead_time_days IS NULL;

-- Existing reservations longer than 10 minutes (grandfathered, NOT VALID).
SELECT id, status, created_at, expires_at
  FROM stock_reservations
 WHERE expires_at <= created_at
    OR expires_at > created_at + INTERVAL '10 minutes';

-- Outbox items awaiting a publish attempt or retry. A background publisher
-- is still needed; a table alone cannot deliver EventBridge events.
SELECT id, event_type, attempt_count, next_attempt_at, lease_expires_at
  FROM outbox_events
 WHERE published_at IS NULL ORDER BY next_attempt_at, created_at LIMIT 50;

-- Make sure final agreed tables were installed.
SELECT table_name FROM information_schema.tables
 WHERE table_schema = 'public' AND table_name IN (
   'employee_shop_assignments', 'product_categories', 'stock_requests',
   'stock_request_items', 'damaged_stock', 'damaged_stock_movements',
   'damaged_inspections', 'goods_receipts', 'repricing_batches',
   'stock_transfers', 'outbox_events', 'processed_events'
 ) ORDER BY table_name;

-- Inspect the new read-only views and SQL functions independently after
-- inserting suitable test fixtures (no fixtures are inserted by this file).
SELECT * FROM v_product_category_margins LIMIT 20;
SELECT * FROM v_replenishment_suggestions LIMIT 20;
SELECT * FROM v_stock_transfer_progress LIMIT 20;
