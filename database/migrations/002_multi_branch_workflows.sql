-- Team 15 v2: additive, transactional extension to 001_initial_schema.sql.
-- PostgreSQL 16. Run 001 first, then this migration, against the intended DB.
-- Keep stock_balances as the shop-wide aggregate for existing queries.
-- Every location-level stock write must change branch_stock_balances AND
-- stock_balances in the SAME transaction. See docs/DATABASE_V2_DESIGN.md.

BEGIN;

-- 1. One default branch retains the meaning of existing single-shop data.
CREATE TABLE IF NOT EXISTS branches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (length(trim(code)) > 0),
  CHECK (length(trim(name)) > 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_branches_single_default
  ON branches (is_default) WHERE is_default = TRUE;

INSERT INTO branches (code, name, is_default)
VALUES ('MAIN', 'Main Branch', TRUE)
ON CONFLICT (code) DO NOTHING;

CREATE OR REPLACE FUNCTION team15_default_branch_id()
RETURNS UUID LANGUAGE sql STABLE AS $$
  SELECT id FROM branches WHERE is_default = TRUE LIMIT 1
$$;

-- Existing Owner/Cashier accounts remain valid; Product Manager is additional.
ALTER TABLE app_users
  DROP CONSTRAINT IF EXISTS app_users_role_check;
ALTER TABLE app_users
  ADD CONSTRAINT app_users_role_check
  CHECK (role IN ('OWNER', 'CASHIER', 'PRODUCT_MANAGER'));
ALTER TABLE app_users
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;

CREATE TABLE IF NOT EXISTS user_branch_assignments (
  user_id UUID NOT NULL REFERENCES app_users(id),
  branch_id UUID NOT NULL REFERENCES branches(id),
  assigned_by UUID REFERENCES app_users(id),
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, branch_id)
);

CREATE TABLE IF NOT EXISTS role_permissions (
  role TEXT NOT NULL CHECK (role IN ('OWNER', 'CASHIER', 'PRODUCT_MANAGER')),
  permission TEXT NOT NULL,
  PRIMARY KEY (role, permission)
);

INSERT INTO role_permissions (role, permission) VALUES
  ('OWNER', '*'),
  ('CASHIER', 'PRODUCT_READ'),
  ('CASHIER', 'SALE_CHECKOUT'),
  ('PRODUCT_MANAGER', 'PRODUCT_READ'),
  ('PRODUCT_MANAGER', 'PRODUCT_WRITE'),
  ('PRODUCT_MANAGER', 'PRICE_ADVICE'),
  ('PRODUCT_MANAGER', 'REPRICE_PROPOSE')
ON CONFLICT DO NOTHING;

-- 2. Branch-specific quantities; global moving-average cost remains in
-- stock_balances. A zero-stock branch row may be created when needed.
CREATE TABLE IF NOT EXISTS branch_stock_balances (
  branch_id UUID NOT NULL REFERENCES branches(id),
  product_id UUID NOT NULL REFERENCES products(id),
  on_hand INTEGER NOT NULL DEFAULT 0 CHECK (on_hand >= 0),
  reserved INTEGER NOT NULL DEFAULT 0 CHECK (reserved >= 0),
  version BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (branch_id, product_id),
  CHECK (reserved <= on_hand)
);

-- Backfill existing single-shop balances without overwriting existing rows.
INSERT INTO branch_stock_balances (branch_id, product_id, on_hand, reserved)
SELECT team15_default_branch_id(), product_id, on_hand, reserved
  FROM stock_balances
ON CONFLICT (branch_id, product_id) DO NOTHING;

-- Preserve existing inserts: if a service omits branch_id, use MAIN.
ALTER TABLE purchase_orders
  ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES branches(id);
UPDATE purchase_orders SET branch_id = team15_default_branch_id()
 WHERE branch_id IS NULL;
ALTER TABLE purchase_orders
  ALTER COLUMN branch_id SET DEFAULT team15_default_branch_id(),
  ALTER COLUMN branch_id SET NOT NULL;
ALTER TABLE purchase_orders
  ADD COLUMN IF NOT EXISTS expected_delivery_date DATE;

ALTER TABLE stock_reservations
  ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES branches(id);
UPDATE stock_reservations SET branch_id = team15_default_branch_id()
 WHERE branch_id IS NULL;
ALTER TABLE stock_reservations
  ALTER COLUMN branch_id SET DEFAULT team15_default_branch_id(),
  ALTER COLUMN branch_id SET NOT NULL;

ALTER TABLE sales
  ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES branches(id);
UPDATE sales SET branch_id = team15_default_branch_id()
 WHERE branch_id IS NULL;
ALTER TABLE sales
  ALTER COLUMN branch_id SET DEFAULT team15_default_branch_id(),
  ALTER COLUMN branch_id SET NOT NULL;

ALTER TABLE stock_movements
  ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES branches(id);
UPDATE stock_movements SET branch_id = team15_default_branch_id()
 WHERE branch_id IS NULL;
ALTER TABLE stock_movements
  ALTER COLUMN branch_id SET DEFAULT team15_default_branch_id(),
  ALTER COLUMN branch_id SET NOT NULL;
ALTER TABLE stock_movements
  DROP CONSTRAINT IF EXISTS stock_movements_movement_type_check;
ALTER TABLE stock_movements
  ADD CONSTRAINT stock_movements_movement_type_check
  CHECK (movement_type IN
    ('RECEIPT', 'SALE', 'RETURN', 'CORRECTION', 'TRANSFER_OUT', 'TRANSFER_IN'));

ALTER TABLE stock_counts
  ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES branches(id);
UPDATE stock_counts SET branch_id = team15_default_branch_id()
 WHERE branch_id IS NULL;
ALTER TABLE stock_counts
  ALTER COLUMN branch_id SET DEFAULT team15_default_branch_id(),
  ALTER COLUMN branch_id SET NOT NULL;
ALTER TABLE stock_counts
  ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;

ALTER TABLE audit_log
  ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES branches(id);
ALTER TABLE outbox_events
  ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES branches(id);

-- 3. Supply and demand data for real reorder recommendations.
CREATE TABLE IF NOT EXISTS supplier_products (
  supplier_id UUID NOT NULL REFERENCES suppliers(id),
  product_id UUID NOT NULL REFERENCES products(id),
  supplier_sku TEXT,
  lead_time_days INTEGER CHECK (lead_time_days IS NULL OR lead_time_days > 0),
  min_order_qty INTEGER NOT NULL DEFAULT 1 CHECK (min_order_qty > 0),
  last_unit_cost NUMERIC(12, 4) CHECK (last_unit_cost IS NULL OR last_unit_cost >= 0),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  PRIMARY KEY (supplier_id, product_id)
);

CREATE TABLE IF NOT EXISTS inventory_policies (
  branch_id UUID NOT NULL REFERENCES branches(id),
  product_id UUID NOT NULL REFERENCES products(id),
  safety_stock INTEGER NOT NULL DEFAULT 0 CHECK (safety_stock >= 0),
  demand_window_days INTEGER NOT NULL DEFAULT 30 CHECK (demand_window_days BETWEEN 1 AND 365),
  target_cover_days INTEGER NOT NULL DEFAULT 7 CHECK (target_cover_days BETWEEN 1 AND 365),
  preferred_supplier_id UUID,
  updated_by UUID REFERENCES app_users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (branch_id, product_id),
  FOREIGN KEY (preferred_supplier_id, product_id)
    REFERENCES supplier_products(supplier_id, product_id)
);

-- 4. Each delivery gets its own idempotent receipt (even partial deliveries).
CREATE UNIQUE INDEX IF NOT EXISTS idx_purchase_order_items_id_order
  ON purchase_order_items(id, purchase_order_id);

CREATE TABLE IF NOT EXISTS goods_receipts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  purchase_order_id UUID NOT NULL REFERENCES purchase_orders(id),
  request_id TEXT NOT NULL UNIQUE,
  supplier_delivery_ref TEXT,
  received_by UUID NOT NULL REFERENCES app_users(id),
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  notes TEXT,
  UNIQUE (id, purchase_order_id),
  CHECK (length(trim(request_id)) > 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_receipt_supplier_delivery_once
  ON goods_receipts(purchase_order_id, supplier_delivery_ref)
  WHERE supplier_delivery_ref IS NOT NULL;

CREATE TABLE IF NOT EXISTS goods_receipt_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  receipt_id UUID NOT NULL,
  purchase_order_id UUID NOT NULL,
  purchase_order_item_id UUID NOT NULL,
  quantity_received INTEGER NOT NULL CHECK (quantity_received > 0),
  unit_cost NUMERIC(12, 4) NOT NULL CHECK (unit_cost >= 0),
  UNIQUE (receipt_id, purchase_order_item_id),
  FOREIGN KEY (receipt_id, purchase_order_id)
    REFERENCES goods_receipts(id, purchase_order_id),
  FOREIGN KEY (purchase_order_item_id, purchase_order_id)
    REFERENCES purchase_order_items(id, purchase_order_id)
);

-- 5. Pricing policies and a reviewable, versioned bulk-repricing workflow.
CREATE TABLE IF NOT EXISTS pricing_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scope TEXT NOT NULL CHECK (scope IN ('GLOBAL', 'CATEGORY')),
  category TEXT,
  minimum_margin_percent NUMERIC(5, 2) NOT NULL DEFAULT 0
    CHECK (minimum_margin_percent BETWEEN 0 AND 99.99),
  target_margin_percent NUMERIC(5, 2) NOT NULL
    CHECK (target_margin_percent BETWEEN 0 AND 99.99),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_by UUID REFERENCES app_users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (target_margin_percent >= minimum_margin_percent),
  CHECK ((scope = 'GLOBAL' AND category IS NULL)
      OR (scope = 'CATEGORY' AND category IS NOT NULL AND length(trim(category)) > 0))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_pricing_one_active_global
  ON pricing_rules(scope) WHERE scope = 'GLOBAL' AND active = TRUE;
CREATE UNIQUE INDEX IF NOT EXISTS idx_pricing_one_active_category
  ON pricing_rules(lower(category)) WHERE scope = 'CATEGORY' AND active = TRUE;

CREATE TABLE IF NOT EXISTS repricing_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'DRAFT'
    CHECK (status IN ('DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED', 'APPLIED')),
  reason TEXT NOT NULL,
  requested_by UUID NOT NULL REFERENCES app_users(id),
  approved_by UUID REFERENCES app_users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  approved_at TIMESTAMPTZ,
  applied_at TIMESTAMPTZ,
  CHECK (length(trim(reason)) > 0)
);

CREATE TABLE IF NOT EXISTS repricing_batch_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id UUID NOT NULL REFERENCES repricing_batches(id),
  product_id UUID NOT NULL REFERENCES products(id),
  old_price NUMERIC(12, 2) NOT NULL CHECK (old_price >= 0),
  proposed_price NUMERIC(12, 2) NOT NULL CHECK (proposed_price >= 0),
  cost_snapshot NUMERIC(12, 4) NOT NULL CHECK (cost_snapshot >= 0),
  target_margin_percent NUMERIC(5, 2) NOT NULL
    CHECK (target_margin_percent BETWEEN 0 AND 99.99),
  UNIQUE (batch_id, product_id)
);

ALTER TABLE price_history
  ADD COLUMN IF NOT EXISTS repricing_batch_id UUID REFERENCES repricing_batches(id);

-- 6. Returns and stocktake metadata while retaining original return/count rows.
ALTER TABLE return_items
  ADD COLUMN IF NOT EXISTS restock_quantity INTEGER NOT NULL DEFAULT 0
    CHECK (restock_quantity >= 0);
ALTER TABLE return_items
  ADD COLUMN IF NOT EXISTS restock_branch_id UUID REFERENCES branches(id);
ALTER TABLE return_items
  ADD COLUMN IF NOT EXISTS condition TEXT NOT NULL DEFAULT 'RESELLABLE'
    CHECK (condition IN ('RESELLABLE', 'DAMAGED', 'EXPIRED', 'OTHER'));
ALTER TABLE return_items
  DROP CONSTRAINT IF EXISTS return_items_restock_limit_check;
ALTER TABLE return_items
  ADD CONSTRAINT return_items_restock_limit_check
  CHECK (restock_quantity <= quantity
    AND (restock_quantity = 0 OR restock_branch_id IS NOT NULL)
    AND (condition = 'RESELLABLE' OR restock_quantity = 0));

-- 7. Branch-to-branch transfer: both sides are updated in one transaction,
-- never with two unrelated stock writes or direct table edits.
CREATE TABLE IF NOT EXISTS stock_transfers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id TEXT NOT NULL UNIQUE,
  from_branch_id UUID NOT NULL REFERENCES branches(id),
  to_branch_id UUID NOT NULL REFERENCES branches(id),
  status TEXT NOT NULL DEFAULT 'DRAFT'
    CHECK (status IN ('DRAFT', 'APPROVED', 'COMPLETED', 'CANCELLED')),
  requested_by UUID NOT NULL REFERENCES app_users(id),
  approved_by UUID REFERENCES app_users(id),
  completed_by UUID REFERENCES app_users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  CHECK (from_branch_id <> to_branch_id)
);

CREATE TABLE IF NOT EXISTS stock_transfer_items (
  transfer_id UUID NOT NULL REFERENCES stock_transfers(id),
  product_id UUID NOT NULL REFERENCES products(id),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  PRIMARY KEY (transfer_id, product_id)
);

-- 8. Saved alerts and non-secret business configuration.
CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_id UUID REFERENCES app_users(id),
  branch_id UUID REFERENCES branches(id),
  dedup_key TEXT UNIQUE,
  notification_type TEXT NOT NULL,
  message TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'INFO'
    CHECK (severity IN ('INFO', 'WARNING', 'CRITICAL')),
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  read_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS system_settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  updated_by UUID REFERENCES app_users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (length(trim(key)) > 0)
);

-- Read-only reconciliation: a mismatch indicates an incomplete write path.
CREATE OR REPLACE VIEW v_branch_stock_reconciliation AS
SELECT s.product_id,
       s.on_hand AS global_on_hand,
       COALESCE(b.total_on_hand, 0)::BIGINT AS branches_on_hand,
       s.reserved AS global_reserved,
       COALESCE(b.total_reserved, 0)::BIGINT AS branches_reserved,
       (s.on_hand = COALESCE(b.total_on_hand, 0)
        AND s.reserved = COALESCE(b.total_reserved, 0)) AS is_consistent
  FROM stock_balances s
  LEFT JOIN (
    SELECT product_id, SUM(on_hand) AS total_on_hand,
           SUM(reserved) AS total_reserved
      FROM branch_stock_balances GROUP BY product_id
  ) b ON b.product_id = s.product_id;

CREATE INDEX IF NOT EXISTS idx_branch_stock_product ON branch_stock_balances(product_id);
CREATE INDEX IF NOT EXISTS idx_sales_branch_date ON sales(branch_id, completed_at);
CREATE INDEX IF NOT EXISTS idx_movements_branch_product_time
  ON stock_movements(branch_id, product_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_branch_status ON purchase_orders(branch_id, status);
CREATE INDEX IF NOT EXISTS idx_reservations_branch_expiry
  ON stock_reservations(branch_id, status, expires_at);
CREATE INDEX IF NOT EXISTS idx_notifications_recipient_unread
  ON notifications(recipient_id, created_at DESC) WHERE read_at IS NULL;

COMMIT;
