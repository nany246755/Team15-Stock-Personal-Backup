-- Team 15 v3: final agreed warehouse / multiple-shop design.
-- Apply AFTER 001_initial_schema.sql and 002_multi_branch_workflows.sql.
-- PostgreSQL 16+; test on a disposable database or Neon development branch.
-- Additive migration: no original business table or existing row is deleted.
-- This file defines data and integrity rules, NOT working API workflows.

BEGIN;

-- 1. Treat the existing "branches" table as physical stock LOCATIONS.
-- Existing MAIN data remains a shop. A new central warehouse is created.
ALTER TABLE branches
  ADD COLUMN IF NOT EXISTS location_type TEXT NOT NULL DEFAULT 'SHOP';
ALTER TABLE branches DROP CONSTRAINT IF EXISTS branches_location_type_check;
ALTER TABLE branches ADD CONSTRAINT branches_location_type_check
  CHECK (location_type IN ('SHOP', 'WAREHOUSE'));
ALTER TABLE branches DROP CONSTRAINT IF EXISTS branches_warehouse_not_default_check;
ALTER TABLE branches ADD CONSTRAINT branches_warehouse_not_default_check
  CHECK (location_type <> 'WAREHOUSE' OR is_default = FALSE);

CREATE UNIQUE INDEX IF NOT EXISTS idx_team15_one_central_warehouse
  ON branches (location_type) WHERE location_type = 'WAREHOUSE';

INSERT INTO branches (code, name, location_type, is_default)
VALUES ('CENTRAL_WAREHOUSE', 'Central Warehouse', 'WAREHOUSE', FALSE)
ON CONFLICT (code) DO NOTHING;

DO $$
BEGIN
  IF (SELECT COUNT(*) FROM branches WHERE location_type = 'WAREHOUSE') <> 1 THEN
    RAISE EXCEPTION 'Team 15 requires exactly one central warehouse; check branches';
  END IF;
END;
$$;

-- Keep v1/v2 stock_balances: company-wide on_hand/reserved and ONE moving
-- average cost per product. branch_stock_balances gives each shop/warehouse
-- its own sellable on_hand/reserved. Do not duplicate costs by location.

-- 2. Cashiers have ONE active shop assignment, with reassignment history.
-- Old user_branch_assignments stays readable for compatibility; new access
-- checks must use employee_shop_assignments, NOT the legacy mapping.
CREATE TABLE IF NOT EXISTS employee_shop_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES app_users(id),
  shop_id UUID NOT NULL REFERENCES branches(id),
  assigned_by UUID REFERENCES app_users(id),
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at TIMESTAMPTZ,
  reason TEXT,
  CHECK (ended_at IS NULL OR ended_at > assigned_at)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_one_active_shop_per_cashier
  ON employee_shop_assignments(user_id) WHERE ended_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_shop_assignment_history
  ON employee_shop_assignments(user_id, assigned_at DESC);

CREATE OR REPLACE FUNCTION team15_check_cashier_shop_assignment()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.ended_at IS NULL AND NOT EXISTS
       (SELECT 1 FROM app_users
         WHERE id = NEW.user_id AND role = 'CASHIER') THEN
    RAISE EXCEPTION 'Shop assignments are only for CASHIER accounts';
  END IF;
  IF NEW.ended_at IS NULL AND NOT EXISTS
       (SELECT 1 FROM branches
         WHERE id = NEW.shop_id AND location_type = 'SHOP' AND active) THEN
    RAISE EXCEPTION 'A cashier must be assigned to an active shop';
  END IF;
  IF NEW.assigned_by IS NOT NULL AND NOT EXISTS
     (SELECT 1 FROM app_users WHERE id = NEW.assigned_by AND role = 'OWNER') THEN
    RAISE EXCEPTION 'Only an OWNER may record a shop reassignment';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER trg_team15_cashier_shop_assignment
  BEFORE INSERT OR UPDATE ON employee_shop_assignments
  FOR EACH ROW EXECUTE FUNCTION team15_check_cashier_shop_assignment();

-- Existing cashiers with multiple simultaneous legacy assignments require a
-- human resolution; do NOT silently choose a shop for an employee.
DO $$
BEGIN
  IF EXISTS (
    SELECT a.user_id FROM user_branch_assignments a
      JOIN app_users u ON u.id = a.user_id AND u.role = 'CASHIER'
     GROUP BY a.user_id HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Resolve cashiers with multiple legacy shop assignments before v3';
  END IF;
END;
$$;

INSERT INTO employee_shop_assignments (user_id, shop_id, assigned_by, assigned_at)
SELECT a.user_id, a.branch_id,
       CASE WHEN owner.id IS NOT NULL THEN a.assigned_by ELSE NULL END,
       a.assigned_at
  FROM user_branch_assignments a
  JOIN app_users u ON u.id = a.user_id AND u.role = 'CASHIER'
  LEFT JOIN app_users owner
    ON owner.id = a.assigned_by AND owner.role = 'OWNER'
 WHERE NOT EXISTS (
   SELECT 1 FROM employee_shop_assignments e
    WHERE e.user_id = a.user_id
 );

INSERT INTO role_permissions (role, permission) VALUES
  ('CASHIER', 'SHOP_STOCK_REQUEST'),
  ('CASHIER', 'SHOP_STOCK_COUNT'),
  ('CASHIER', 'SHOP_TRANSFER_CONFIRM'),
  ('CASHIER', 'RETURN_REQUEST'),
  ('PRODUCT_MANAGER', 'WAREHOUSE_MANAGE'),
  ('PRODUCT_MANAGER', 'SUPPLIER_PURCHASE_DRAFT'),
  ('PRODUCT_MANAGER', 'TRANSFER_PREPARE'),
  ('PRODUCT_MANAGER', 'REPLENISHMENT_REVIEW')
ON CONFLICT DO NOTHING;

-- 3. Category-specific minimum GROSS margin, based on selling price:
-- ((selling_price - global_average_cost) / selling_price) * 100.
-- The v2 pricing_rules table stores category minima; no second conflicting
-- minimum-margin column is introduced. Every managed category needs an active
-- CATEGORY rule before its price is changed in the application.
CREATE TABLE IF NOT EXISTS product_categories (
  name TEXT PRIMARY KEY CHECK (length(trim(name)) > 0),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
INSERT INTO product_categories(name)
SELECT DISTINCT category FROM products WHERE length(trim(category)) > 0
ON CONFLICT DO NOTHING;
INSERT INTO product_categories(name)
SELECT DISTINCT category FROM pricing_rules
 WHERE category IS NOT NULL AND length(trim(category)) > 0
ON CONFLICT DO NOTHING;

-- NOT VALID retains odd historical category strings; it protects new writes.
ALTER TABLE products DROP CONSTRAINT IF EXISTS products_category_fk;
ALTER TABLE products ADD CONSTRAINT products_category_fk
  FOREIGN KEY (category) REFERENCES product_categories(name) NOT VALID;
ALTER TABLE pricing_rules DROP CONSTRAINT IF EXISTS pricing_rules_category_fk;
ALTER TABLE pricing_rules ADD CONSTRAINT pricing_rules_category_fk
  FOREIGN KEY (category) REFERENCES product_categories(name) NOT VALID;

CREATE OR REPLACE FUNCTION team15_gross_margin_percent(
  sale_price NUMERIC, unit_cost NUMERIC
) RETURNS NUMERIC LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN sale_price IS NULL OR sale_price <= 0 OR unit_cost IS NULL
              THEN NULL
              ELSE ROUND((sale_price - unit_cost) * 100 / sale_price, 2)
         END
$$;

CREATE OR REPLACE VIEW v_product_category_margins AS
SELECT p.id AS product_id, p.name, p.category, p.selling_price,
       COALESCE(sb.moving_average_cost, 0) AS global_average_cost,
       team15_gross_margin_percent(p.selling_price,
         COALESCE(sb.moving_average_cost, 0)) AS gross_margin_percent,
       pr.minimum_margin_percent AS required_category_margin_percent,
       pr.target_margin_percent AS target_category_margin_percent
  FROM products p
  LEFT JOIN stock_balances sb ON sb.product_id = p.id
  LEFT JOIN pricing_rules pr
    ON pr.category = p.category AND pr.scope = 'CATEGORY' AND pr.active;

-- The UI passes its own price-similarity limit: no arbitrary fixed percentage
-- is invented at the schema level. Only ACTIVE, available stock at that shop.
CREATE OR REPLACE FUNCTION team15_shop_alternatives(
  source_product_id UUID, selected_shop_id UUID, max_price_difference NUMERIC
) RETURNS TABLE (
  product_id UUID, sku TEXT, product_name TEXT, selling_price NUMERIC,
  available_qty INTEGER, absolute_price_difference NUMERIC
) LANGUAGE sql STABLE AS $$
  SELECT alternative.id, alternative.sku, alternative.name,
         alternative.selling_price,
         (balance.on_hand - balance.reserved),
         ABS(alternative.selling_price - original.selling_price)
    FROM products original
    JOIN products alternative ON alternative.category = original.category
       AND alternative.id <> original.id AND alternative.active
    JOIN branch_stock_balances balance ON balance.product_id = alternative.id
       AND balance.branch_id = selected_shop_id
    JOIN branches shop ON shop.id = selected_shop_id
       AND shop.location_type = 'SHOP' AND shop.active
   WHERE original.id = source_product_id
     AND balance.on_hand > balance.reserved
     AND max_price_difference >= 0
     AND ABS(alternative.selling_price - original.selling_price)
         <= max_price_difference
   ORDER BY ABS(alternative.selling_price - original.selling_price),
            alternative.name, alternative.id
$$;

-- Existing single-item price proposals may use a repricing batch of one item.
ALTER TABLE repricing_batches
  ADD COLUMN IF NOT EXISTS review_reason TEXT;
ALTER TABLE repricing_batches
  ADD COLUMN IF NOT EXISTS requires_owner_approval BOOLEAN NOT NULL DEFAULT TRUE;

-- 4. Hybrid replenishment: product reorder point + location-specific demand,
-- lead time, safety stock, and target days of coverage.
ALTER TABLE inventory_policies
  ADD COLUMN IF NOT EXISTS reorder_point INTEGER CHECK (reorder_point >= 0);
ALTER TABLE inventory_policies
  ADD COLUMN IF NOT EXISTS replenishment_lead_time_days INTEGER
    CHECK (replenishment_lead_time_days > 0);

CREATE TABLE IF NOT EXISTS stock_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id TEXT NOT NULL UNIQUE CHECK (length(trim(request_id)) > 0),
  shop_id UUID NOT NULL REFERENCES branches(id),
  requested_by UUID NOT NULL REFERENCES app_users(id),
  status TEXT NOT NULL DEFAULT 'SUBMITTED' CHECK (status IN
    ('SUBMITTED', 'IN_REVIEW', 'APPROVED', 'REJECTED', 'FULFILLED', 'CANCELLED')),
  reason TEXT,
  reviewed_by UUID REFERENCES app_users(id),
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS stock_request_items (
  stock_request_id UUID NOT NULL REFERENCES stock_requests(id),
  product_id UUID NOT NULL REFERENCES products(id),
  requested_qty INTEGER NOT NULL CHECK (requested_qty > 0),
  approved_qty INTEGER CHECK (approved_qty >= 0 AND approved_qty <= requested_qty),
  PRIMARY KEY (stock_request_id, product_id)
);

CREATE OR REPLACE FUNCTION team15_check_request_shop()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM branches
                  WHERE id = NEW.shop_id AND location_type = 'SHOP' AND active) THEN
    RAISE EXCEPTION 'Stock requests must originate from an active shop';
  END IF;
  RETURN NEW;
END;
$$;
CREATE OR REPLACE TRIGGER trg_team15_stock_request_shop
  BEFORE INSERT OR UPDATE OF shop_id ON stock_requests
  FOR EACH ROW EXECUTE FUNCTION team15_check_request_shop();

-- A view provides inputs and a suggestion, never silently creates an order.
-- Configure lead time per shop/product; no guessed lead time is substituted.
CREATE OR REPLACE VIEW v_replenishment_suggestions AS
SELECT b.branch_id AS location_id, b.product_id, p.name AS product_name,
       b.on_hand, b.reserved, (b.on_hand - b.reserved) AS available_qty,
       COALESCE(pol.reorder_point, p.reorder_point) AS base_reorder_point,
       pol.replenishment_lead_time_days AS lead_time_days,
       COALESCE(pol.safety_stock, 0) AS safety_stock,
       demand.daily_units,
       CASE WHEN pol.replenishment_lead_time_days IS NULL THEN NULL
         ELSE GREATEST(
           COALESCE(pol.reorder_point, p.reorder_point),
           CEIL(demand.daily_units * pol.replenishment_lead_time_days
                + COALESCE(pol.safety_stock, 0))::INTEGER
         ) END AS suggested_reorder_threshold,
       CASE WHEN pol.replenishment_lead_time_days IS NULL THEN NULL
         WHEN (b.on_hand - b.reserved) > GREATEST(
           COALESCE(pol.reorder_point, p.reorder_point),
           CEIL(demand.daily_units * pol.replenishment_lead_time_days
                + COALESCE(pol.safety_stock, 0))::INTEGER
         ) THEN 0
         ELSE GREATEST(0, CEIL(
           demand.daily_units * (pol.replenishment_lead_time_days
              + COALESCE(pol.target_cover_days, 7))
           + COALESCE(pol.safety_stock, 0) - (b.on_hand - b.reserved)
         )::INTEGER) END AS suggested_replenishment_qty
  FROM branch_stock_balances b
  JOIN products p ON p.id = b.product_id AND p.active
  LEFT JOIN inventory_policies pol
    ON pol.branch_id = b.branch_id AND pol.product_id = b.product_id
  CROSS JOIN LATERAL (
    SELECT COALESCE(SUM(si.quantity), 0)::NUMERIC
      / COALESCE(pol.demand_window_days, 30) AS daily_units
      FROM sales sa JOIN sale_items si ON si.sale_id = sa.id
     WHERE sa.branch_id = b.branch_id
       AND si.product_id = b.product_id
       AND sa.status = 'COMPLETED'
       AND sa.completed_at >= NOW() -
           make_interval(days => COALESCE(pol.demand_window_days, 30))
  ) demand;

-- 5. Supplier receipts MUST go to central warehouse for new POs.
-- Historical POs stay at their v2 branch for traceability.
ALTER TABLE purchase_orders
  ADD COLUMN IF NOT EXISTS reviewed_by UUID REFERENCES app_users(id);
ALTER TABLE purchase_orders
  ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;
ALTER TABLE purchase_orders
  ADD COLUMN IF NOT EXISTS decision_reason TEXT;
ALTER TABLE purchase_orders DROP CONSTRAINT IF EXISTS purchase_orders_status_check;
ALTER TABLE purchase_orders ADD CONSTRAINT purchase_orders_status_check
  CHECK (status IN ('DRAFT', 'SUBMITTED', 'APPROVED', 'PLACED', 'PARTIAL',
                   'RECEIVED', 'REJECTED', 'CANCELLED'));

CREATE OR REPLACE FUNCTION team15_check_po_warehouse()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM branches
                  WHERE id = NEW.branch_id AND location_type = 'WAREHOUSE') THEN
    RAISE EXCEPTION 'Supplier purchase orders must target the central warehouse';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER trg_team15_po_warehouse
  BEFORE INSERT OR UPDATE OF branch_id ON purchase_orders
  FOR EACH ROW EXECUTE FUNCTION team15_check_po_warehouse();

-- Only the Owner can approve/reject purchase orders. DRAFT/PARTIAL legacy
-- records remain valid; application must execute decisions transactionally.
CREATE OR REPLACE FUNCTION team15_check_po_reviewer()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status IN ('APPROVED', 'REJECTED') AND NOT EXISTS
      (SELECT 1 FROM app_users
        WHERE id = NEW.reviewed_by AND role = 'OWNER' AND is_active) THEN
    RAISE EXCEPTION 'Purchase order approval requires an active OWNER';
  END IF;
  RETURN NEW;
END;
$$;
CREATE OR REPLACE TRIGGER trg_team15_po_reviewer
  BEFORE INSERT OR UPDATE OF status, reviewed_by ON purchase_orders
  FOR EACH ROW EXECUTE FUNCTION team15_check_po_reviewer();

-- Existing goods_receipts/goods_receipt_items already preserve partial receipts
-- and per-delivery costs; do not introduce conflicting duplicate receipt tables.

-- 6. Transfer quantities advance in two steps: dispatch and confirmation.
-- Regular transfers go WAREHOUSE -> SHOP; damaged returns go SHOP -> WAREHOUSE.
ALTER TABLE stock_transfers
  ADD COLUMN IF NOT EXISTS transfer_kind TEXT NOT NULL DEFAULT 'REPLENISHMENT';
ALTER TABLE stock_transfers
  ADD COLUMN IF NOT EXISTS dispatched_by UUID REFERENCES app_users(id);
ALTER TABLE stock_transfers
  ADD COLUMN IF NOT EXISTS dispatched_at TIMESTAMPTZ;
ALTER TABLE stock_transfers
  ADD COLUMN IF NOT EXISTS received_at TIMESTAMPTZ;
ALTER TABLE stock_transfers
  ADD COLUMN IF NOT EXISTS discrepancy_reason TEXT;
ALTER TABLE stock_transfers
  ADD COLUMN IF NOT EXISTS discrepancy_resolved_by UUID REFERENCES app_users(id);
ALTER TABLE stock_transfers
  ADD COLUMN IF NOT EXISTS discrepancy_resolved_at TIMESTAMPTZ;
ALTER TABLE stock_transfers DROP CONSTRAINT IF EXISTS stock_transfers_transfer_kind_check;
ALTER TABLE stock_transfers ADD CONSTRAINT stock_transfers_transfer_kind_check
  CHECK (transfer_kind IN ('REPLENISHMENT', 'DAMAGED_RETURN'));
ALTER TABLE stock_transfers DROP CONSTRAINT IF EXISTS stock_transfers_status_check;
ALTER TABLE stock_transfers ADD CONSTRAINT stock_transfers_status_check
  CHECK (status IN ('DRAFT', 'APPROVED', 'DISPATCHED', 'PARTIAL',
                   'DISCREPANCY', 'RECEIVED', 'COMPLETED', 'REJECTED', 'CANCELLED'));

ALTER TABLE stock_transfer_items
  ADD COLUMN IF NOT EXISTS dispatched_qty INTEGER NOT NULL DEFAULT 0;
ALTER TABLE stock_transfer_items
  ADD COLUMN IF NOT EXISTS received_qty INTEGER NOT NULL DEFAULT 0;
ALTER TABLE stock_transfer_items
  ADD COLUMN IF NOT EXISTS lost_qty INTEGER NOT NULL DEFAULT 0;
ALTER TABLE stock_transfer_items DROP CONSTRAINT IF EXISTS stock_transfer_quantities_check;
ALTER TABLE stock_transfer_items ADD CONSTRAINT stock_transfer_quantities_check
  CHECK (dispatched_qty >= 0 AND received_qty >= 0 AND lost_qty >= 0
    AND dispatched_qty <= quantity
    AND received_qty + lost_qty <= dispatched_qty);

CREATE OR REPLACE FUNCTION team15_check_transfer_direction()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE from_kind TEXT; to_kind TEXT;
BEGIN
  SELECT location_type INTO from_kind FROM branches WHERE id = NEW.from_branch_id;
  SELECT location_type INTO to_kind FROM branches WHERE id = NEW.to_branch_id;
  IF (NEW.transfer_kind = 'REPLENISHMENT'
       AND NOT (from_kind = 'WAREHOUSE' AND to_kind = 'SHOP'))
     OR (NEW.transfer_kind = 'DAMAGED_RETURN'
       AND NOT (from_kind = 'SHOP' AND to_kind = 'WAREHOUSE')) THEN
    RAISE EXCEPTION 'Invalid origin/destination for % transfer', NEW.transfer_kind;
  END IF;
  RETURN NEW;
END;
$$;

-- v2 legacy shop->shop transfers remain recorded, but NEW transfers and
-- attempts to change their endpoints/kind must use the approved directions.
CREATE OR REPLACE TRIGGER trg_team15_transfer_direction
  BEFORE INSERT OR UPDATE OF from_branch_id, to_branch_id, transfer_kind
  ON stock_transfers
  FOR EACH ROW EXECUTE FUNCTION team15_check_transfer_direction();

CREATE OR REPLACE FUNCTION team15_check_transfer_approver()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status IN ('APPROVED', 'DISPATCHED', 'PARTIAL', 'DISCREPANCY',
                    'RECEIVED') AND NOT EXISTS
      (SELECT 1 FROM app_users
        WHERE id = NEW.approved_by AND role = 'OWNER' AND is_active) THEN
    RAISE EXCEPTION 'Stock transfer requires Owner approval before dispatch';
  END IF;
  RETURN NEW;
END;
$$;
CREATE OR REPLACE TRIGGER trg_team15_transfer_approver
  BEFORE INSERT OR UPDATE OF status, approved_by ON stock_transfers
  FOR EACH ROW EXECUTE FUNCTION team15_check_transfer_approver();

-- In transit is dispatched minus received minus quantities formally lost.
CREATE OR REPLACE VIEW v_stock_transfer_progress AS
SELECT t.id AS transfer_id, t.transfer_kind, t.status,
       t.from_branch_id, t.to_branch_id, i.product_id,
       i.quantity AS requested_qty, i.dispatched_qty, i.received_qty,
       i.lost_qty,
       (i.dispatched_qty - i.received_qty - i.lost_qty) AS in_transit_qty
  FROM stock_transfers t JOIN stock_transfer_items i ON i.transfer_id = t.id;

-- 7. Return requests are shop-bound and require Owner approval.
ALTER TABLE sale_returns
  ALTER COLUMN approved_by DROP NOT NULL;
ALTER TABLE sale_returns
  ADD COLUMN IF NOT EXISTS requested_by UUID REFERENCES app_users(id);
ALTER TABLE sale_returns
  ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES branches(id);
ALTER TABLE sale_returns
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'PENDING';
ALTER TABLE sale_returns
  ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;
ALTER TABLE sale_returns
  ADD COLUMN IF NOT EXISTS decision_reason TEXT;
ALTER TABLE sale_returns
  ADD COLUMN IF NOT EXISTS processed_at TIMESTAMPTZ;

-- Existing v1 returns already had an approver: treat them as APPROVED, not
-- newly pending. Backfill original sale's location and original cashier.
UPDATE sale_returns r
   SET branch_id = s.branch_id,
       requested_by = COALESCE(r.requested_by, s.cashier_id),
       status = CASE WHEN r.approved_by IS NOT NULL THEN 'APPROVED'
                     ELSE r.status END
  FROM sales s
 WHERE s.id = r.sale_id AND r.branch_id IS NULL;

ALTER TABLE sale_returns ALTER COLUMN branch_id SET NOT NULL;
ALTER TABLE sale_returns ALTER COLUMN requested_by SET NOT NULL;

ALTER TABLE sale_returns DROP CONSTRAINT IF EXISTS sale_returns_status_check;
ALTER TABLE sale_returns ADD CONSTRAINT sale_returns_status_check
  CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'PROCESSED'));

CREATE OR REPLACE FUNCTION team15_check_original_return_shop()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE sale_shop UUID;
BEGIN
  SELECT branch_id INTO sale_shop FROM sales WHERE id = NEW.sale_id;
  IF sale_shop IS NULL THEN
    RAISE EXCEPTION 'Return must refer to a sale with an original shop';
  END IF;
  IF NEW.branch_id IS NULL THEN NEW.branch_id := sale_shop; END IF;
  IF NEW.branch_id <> sale_shop THEN
    RAISE EXCEPTION 'Returns may only be accepted at the original shop';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER trg_team15_original_return_shop
  BEFORE INSERT OR UPDATE OF sale_id, branch_id ON sale_returns
  FOR EACH ROW EXECUTE FUNCTION team15_check_original_return_shop();

CREATE OR REPLACE FUNCTION team15_check_return_approver()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status IN ('APPROVED', 'PROCESSED') AND NOT EXISTS
     (SELECT 1 FROM app_users
       WHERE id = NEW.approved_by AND role = 'OWNER' AND is_active) THEN
    RAISE EXCEPTION 'Customer return approval requires an active OWNER';
  END IF;
  RETURN NEW;
END;
$$;
CREATE OR REPLACE TRIGGER trg_team15_return_approver
  BEFORE INSERT OR UPDATE OF status, approved_by ON sale_returns
  FOR EACH ROW EXECUTE FUNCTION team15_check_return_approver();

-- Sellable returns may restock ONLY the original shop.
CREATE OR REPLACE FUNCTION team15_check_return_item_shop()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE original_shop UUID; item_sale UUID; return_sale UUID;
BEGIN
  SELECT s.branch_id, r.sale_id INTO original_shop, return_sale
    FROM sale_returns r JOIN sales s ON s.id = r.sale_id
   WHERE r.id = NEW.sale_return_id;
  SELECT sale_id INTO item_sale FROM sale_items WHERE id = NEW.sale_item_id;
  IF item_sale IS DISTINCT FROM return_sale THEN
    RAISE EXCEPTION 'Returned item must belong to the original sale';
  END IF;
  IF NEW.restock_quantity > 0 AND NEW.restock_branch_id IS DISTINCT FROM original_shop THEN
    RAISE EXCEPTION 'Sellable returns must restock their original shop';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER trg_team15_return_item_shop
  BEFORE INSERT OR UPDATE ON return_items
  FOR EACH ROW EXECUTE FUNCTION team15_check_return_item_shop();

-- Explicitly track DAMAGED items outside branch_stock_balances (sellable).
-- This table includes quarantined units at the original shop and warehouse.
CREATE TABLE IF NOT EXISTS damaged_stock (
  location_id UUID NOT NULL REFERENCES branches(id),
  product_id UUID NOT NULL REFERENCES products(id),
  quantity INTEGER NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  version BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (location_id, product_id)
);

CREATE TABLE IF NOT EXISTS damaged_stock_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  location_id UUID NOT NULL REFERENCES branches(id),
  product_id UUID NOT NULL REFERENCES products(id),
  quantity_delta INTEGER NOT NULL CHECK (quantity_delta <> 0),
  movement_kind TEXT NOT NULL CHECK (movement_kind IN
    ('RETURN_ACCEPTED', 'TRANSFER_OUT', 'TRANSFER_IN', 'RESTOCK', 'WRITE_OFF', 'CORRECTION')),
  reference_id UUID,
  actor_id UUID REFERENCES app_users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS damaged_inspections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES products(id),
  warehouse_id UUID NOT NULL REFERENCES branches(id),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'REVIEWED')),
  outcome TEXT CHECK (outcome IN ('HOLD', 'RESTOCK', 'WRITE_OFF')),
  related_return_id UUID REFERENCES sale_returns(id),
  related_transfer_id UUID REFERENCES stock_transfers(id),
  inspected_by UUID REFERENCES app_users(id),
  inspected_at TIMESTAMPTZ,
  decision_by UUID REFERENCES app_users(id),
  decided_at TIMESTAMPTZ,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (status = 'PENDING' OR (outcome IS NOT NULL AND decision_by IS NOT NULL))
);

CREATE OR REPLACE FUNCTION team15_check_damaged_inspection_warehouse()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM branches
                  WHERE id = NEW.warehouse_id AND location_type = 'WAREHOUSE') THEN
    RAISE EXCEPTION 'Damaged inspections take place at central warehouse';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER trg_team15_damaged_inspection_warehouse
  BEFORE INSERT OR UPDATE OF warehouse_id ON damaged_inspections
  FOR EACH ROW EXECUTE FUNCTION team15_check_damaged_inspection_warehouse();

-- 8. POS records cash/external card-machine confirmation; NEVER card numbers.
ALTER TABLE sales
  ADD COLUMN IF NOT EXISTS payment_method TEXT;
ALTER TABLE sales
  ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'PENDING';
ALTER TABLE sales
  ADD COLUMN IF NOT EXISTS external_payment_reference TEXT;
ALTER TABLE sales DROP CONSTRAINT IF EXISTS sales_payment_method_check;
ALTER TABLE sales ADD CONSTRAINT sales_payment_method_check
  CHECK (payment_method IS NULL OR payment_method IN ('CASH', 'CARD_MACHINE'));
ALTER TABLE sales DROP CONSTRAINT IF EXISTS sales_payment_status_check;
ALTER TABLE sales ADD CONSTRAINT sales_payment_status_check
  CHECK (payment_status IN ('PENDING', 'CONFIRMED', 'FAILED', 'VOID'));
-- NOT VALID preserves historical completed sales that lack payment metadata.
ALTER TABLE sales DROP CONSTRAINT IF EXISTS sales_completed_payment_check;
ALTER TABLE sales ADD CONSTRAINT sales_completed_payment_check
  CHECK (status <> 'COMPLETED' OR
         (payment_method IS NOT NULL AND payment_status = 'CONFIRMED')) NOT VALID;

ALTER TABLE stock_reservations
  ALTER COLUMN expires_at SET DEFAULT (NOW() + INTERVAL '10 minutes');
ALTER TABLE stock_reservations
  ADD COLUMN IF NOT EXISTS cashier_id UUID REFERENCES app_users(id);
-- Existing longer reservations are not silently rewritten. New reservations
-- must expire strictly after creation, no later than 10 minutes afterward.
ALTER TABLE stock_reservations DROP CONSTRAINT IF EXISTS stock_reservation_10_min_check;
ALTER TABLE stock_reservations ADD CONSTRAINT stock_reservation_10_min_check
  CHECK (expires_at > created_at
    AND expires_at <= created_at + INTERVAL '10 minutes') NOT VALID;

-- 9. Transactional outbox retry/lease metadata (publisher implemented later).
ALTER TABLE outbox_events
  ADD COLUMN IF NOT EXISTS attempt_count INTEGER NOT NULL DEFAULT 0
    CHECK (attempt_count >= 0);
ALTER TABLE outbox_events
  ADD COLUMN IF NOT EXISTS next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE outbox_events
  ADD COLUMN IF NOT EXISTS claimed_by TEXT;
ALTER TABLE outbox_events
  ADD COLUMN IF NOT EXISTS lease_expires_at TIMESTAMPTZ;
ALTER TABLE outbox_events
  ADD COLUMN IF NOT EXISTS last_error TEXT;
CREATE INDEX IF NOT EXISTS idx_outbox_retry_ready
  ON outbox_events(next_attempt_at, created_at)
  WHERE published_at IS NULL;

-- Helpful filtering and review indexes.
CREATE INDEX IF NOT EXISTS idx_stock_requests_shop_status
  ON stock_requests(shop_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_stock_transfer_status
  ON stock_transfers(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_goods_receipts_order_date
  ON goods_receipts(purchase_order_id, received_at DESC);
CREATE INDEX IF NOT EXISTS idx_returns_sale_status
  ON sale_returns(sale_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_damaged_movements_location_time
  ON damaged_stock_movements(location_id, product_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_inspections_status_time
  ON damaged_inspections(status, created_at DESC);

COMMIT;
