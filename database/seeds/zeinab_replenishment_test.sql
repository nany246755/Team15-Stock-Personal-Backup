
-- Team 15 - Replenishment test supplier
-- DEVELOPMENT DATABASE ONLY
-- Does not modify existing supplier records

INSERT INTO suppliers (
    name,
    lead_time_days
)
SELECT
    'ZTEST-ZEINAB-SUPPLIER',
    5
WHERE NOT EXISTS (
    SELECT 1
    FROM suppliers
    WHERE name = 'ZTEST-ZEINAB-SUPPLIER'
)
RETURNING id, name, lead_time_days;
