-- TEAM 15: NUMERIC REPLENISHMENT TEST
-- RUN ONLY ON: zeinab-replenishment-test
-- DATABASE: team15_inventory
-- Never run on shared development or production.

BEGIN;

DO $$
DECLARE
    v_product_id UUID;
    v_cashier_id UUID;
    v_shop_id UUID;
    v_supplier_count INTEGER;
    v_available INTEGER;
    v_reorder_point INTEGER;
    v_lead_time INTEGER;
    v_min_qty INTEGER;
    v_existing_sales INTEGER;
    v_existing_requests INTEGER;
BEGIN
    IF current_database() <> 'team15_inventory' THEN
        RAISE EXCEPTION 'Wrong database selected';
    END IF;

    -- Find the dedicated test product and its warehouse stock.
    SELECT p.id,
           bs.on_hand - bs.reserved,
           p.reorder_point
    INTO v_product_id, v_available, v_reorder_point
    FROM products p
    JOIN branch_stock_balances bs
      ON bs.product_id = p.id
    JOIN branches b
      ON b.id = bs.branch_id
    WHERE p.sku = 'HOU-006'
      AND b.code = 'CENTRAL_WAREHOUSE';

    IF v_product_id IS NULL
       OR v_available <> 15
       OR v_reorder_point <> 30 THEN
        RAISE EXCEPTION
          'Test product or warehouse stock does not match expected values';
    END IF;

    SELECT COUNT(*),
           MAX(sp.lead_time_days),
           MAX(sp.min_order_qty)
    INTO v_supplier_count, v_lead_time, v_min_qty
    FROM supplier_products sp
    JOIN suppliers s ON s.id = sp.supplier_id
    WHERE sp.product_id = v_product_id
      AND sp.active = TRUE
      AND s.name = 'ZTEST-ZEINAB-SUPPLIER';

    IF v_supplier_count <> 1
       OR v_lead_time <> 5
       OR v_min_qty <> 10 THEN
        RAISE EXCEPTION
          'Test supplier data does not match expected values';
    END IF;

    -- Ensure the numeric test starts without existing demand.
    SELECT COUNT(*)
    INTO v_existing_sales
    FROM sales sa
    JOIN sale_items si ON si.sale_id = sa.id
    WHERE si.product_id = v_product_id
      AND sa.completed_at >= NOW() - INTERVAL '30 days';

    IF v_existing_sales <> 0 THEN
        RAISE EXCEPTION
          'Existing recent sales detected for test product';
    END IF;


-- Prevent duplicate synthetic test transactions.
SELECT COUNT(*)
INTO v_existing_requests
FROM sales
WHERE request_id IN (
    'ZTEST-ZEINAB-DEMAND-1',
    'ZTEST-ZEINAB-DEMAND-2',
    'ZTEST-ZEINAB-DEMAND-3'
);

IF v_existing_requests <> 0 THEN
    RAISE EXCEPTION
      'Synthetic test request IDs already exist';
END IF;


    -- Select a shop for the synthetic sales.
    SELECT id INTO v_shop_id
    FROM branches
    WHERE location_type = 'SHOP'
      AND active = TRUE
    ORDER BY code
    LIMIT 1;

    IF v_shop_id IS NULL THEN
        RAISE EXCEPTION 'No active test shop available';
    END IF;

    -- Create a synthetic cashier, not a real team member.
    INSERT INTO app_users (
        cognito_sub,
        display_name,
        role
    )
    VALUES (
        'ztest-zeinab-replenishment-cashier',
        'ZTEST Replenishment Cashier',
        'CASHIER'
    )
    ON CONFLICT (cognito_sub) DO NOTHING;

    SELECT id INTO v_cashier_id
    FROM app_users
    WHERE cognito_sub =
      'ztest-zeinab-replenishment-cashier';

    IF v_cashier_id IS NULL THEN
        RAISE EXCEPTION 'Test cashier unavailable';
    END IF;

    -- Three completed sales, 30 units each.
    -- Total historical demand = 90 units.
    WITH inserted_sales AS (
        INSERT INTO sales (
            request_id,
            cashier_id,
            branch_id,
            status,
            completed_at,
            payment_method,
            payment_status
        )
        SELECT
            'ZTEST-ZEINAB-DEMAND-' || n,
            v_cashier_id,
            v_shop_id,
            'COMPLETED',
            NOW() - INTERVAL '1 day',
            'CASH',
            'CONFIRMED'
        FROM generate_series(1, 3) AS n
        RETURNING id
    )
    INSERT INTO sale_items (
        sale_id,
        product_id,
        quantity,
        unit_sale_price,
        unit_cost_at_sale
    )
    SELECT
        id,
        v_product_id,
        30,
        25.00,
        10.00
    FROM inserted_sales;

    RAISE NOTICE
      'Created three synthetic sales totaling 90 units';
END $$;

COMMIT;
