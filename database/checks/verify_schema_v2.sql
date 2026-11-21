-- Read-only checks after applying 001 and 002 to a development database.
-- Do not use this script to modify, seed or remove any records.

-- A new, otherwise empty Team 15 database should have 33 public tables.
SELECT COUNT(*) AS public_table_count
  FROM information_schema.tables
 WHERE table_schema = 'public' AND table_type = 'BASE TABLE';

SELECT code, name, is_default, active
  FROM branches ORDER BY code;

-- The migration should allow all three roles without creating user accounts.
SELECT role, permission
  FROM role_permissions ORDER BY role, permission;

-- Correct state: zero rows (no branch/global stock drift).
SELECT * FROM v_branch_stock_reconciliation
 WHERE NOT is_consistent;

-- Key advanced workflow tables must exist.
SELECT table_name
  FROM information_schema.tables
 WHERE table_schema = 'public'
   AND table_name IN (
     'branch_stock_balances', 'goods_receipts', 'goods_receipt_items',
     'pricing_rules', 'repricing_batches', 'repricing_batch_items',
     'inventory_policies', 'stock_transfers', 'notifications', 'system_settings'
   )
 ORDER BY table_name;
