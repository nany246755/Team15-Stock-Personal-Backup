-- TEAM 15 - ZEINAB WAREHOUSE TEST DATA
-- Run ONLY on Neon development / team15_inventory
-- Safe to rerun: existing records are not updated.

BEGIN;

DO $$
BEGIN
    IF current_database() <> 'team15_inventory' THEN
        RAISE EXCEPTION 'Wrong database selected';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM branches
        WHERE code = 'CENTRAL_WAREHOUSE'
          AND location_type = 'WAREHOUSE'
          AND active = TRUE
    ) THEN
        RAISE EXCEPTION 'Central warehouse not found';
    END IF;

    -- Prevent accidentally using the reserved test SKUs
    -- when they belong to different products.
    IF EXISTS (
        SELECT 1 FROM products
        WHERE sku IN (
            'ZTEST-ZEINAB-001',
            'ZTEST-ZEINAB-002',
            'ZTEST-ZEINAB-003',
            'ZTEST-ZEINAB-004'
        )
        AND (
            name NOT IN (
                'ZTEST Shampoo',
                'ZTEST Notebook',
                'ZTEST Mouse',
                'ZTEST Soap'
            )
            OR active = FALSE
        )
    ) THEN
        RAISE EXCEPTION
            'Test SKU conflict. Inspect products before continuing.';
    END IF;
END $$;

-- Create test products only when their SKU is absent.
INSERT INTO products
    (sku, name, category, active, selling_price, reorder_point)
SELECT
    v.sku, v.name, v.category, TRUE, v.price, v.reorder_point
FROM (
    VALUES
      ('ZTEST-ZEINAB-001', 'ZTEST Shampoo',
       'Personal Care', 60.00, 30),
      ('ZTEST-ZEINAB-002', 'ZTEST Notebook',
       'Stationery', 25.00, 30),
      ('ZTEST-ZEINAB-003', 'ZTEST Mouse',
       'Electronics', 150.00, 15),
      ('ZTEST-ZEINAB-004', 'ZTEST Soap',
       'Personal Care', 35.00, 20)
) AS v(sku, name, category, price, reorder_point)
WHERE NOT EXISTS (
    SELECT 1 FROM products p WHERE p.sku = v.sku
)
ON CONFLICT DO NOTHING;

-- Add warehouse balances only if they do not exist.
INSERT INTO branch_stock_balances
    (branch_id, product_id, on_hand, reserved)
SELECT
    b.id,
    p.id,
    v.on_hand,
    v.reserved
FROM (
    VALUES
      ('ZTEST-ZEINAB-001', 100, 10),
      ('ZTEST-ZEINAB-002', 20, 5),
      ('ZTEST-ZEINAB-003', 0, 0),
      ('ZTEST-ZEINAB-004', 50, 15)
) AS v(sku, on_hand, reserved)
JOIN products p ON p.sku = v.sku
JOIN branches b ON b.code = 'CENTRAL_WAREHOUSE'
WHERE p.active = TRUE
  AND NOT EXISTS (
      SELECT 1 FROM branch_stock_balances bs
      WHERE bs.branch_id = b.id
        AND bs.product_id = p.id
  )
ON CONFLICT DO NOTHING;

COMMIT;

-- Verify inserted data.
SELECT
    p.sku,
    p.name,
    bs.on_hand,
    bs.reserved,
    bs.on_hand - bs.reserved AS available,
    p.reorder_point,
    CASE
      WHEN bs.on_hand - bs.reserved <= 0
        THEN 'Out of Stock'
      WHEN bs.on_hand - bs.reserved <= p.reorder_point
        THEN 'Low Stock'
      ELSE 'In Stock'
    END AS stock_status
FROM products p
JOIN branch_stock_balances bs ON bs.product_id = p.id
JOIN branches b ON b.id = bs.branch_id
WHERE b.code = 'CENTRAL_WAREHOUSE'
  AND p.sku LIKE 'ZTEST-ZEINAB-%'
ORDER BY p.sku;
