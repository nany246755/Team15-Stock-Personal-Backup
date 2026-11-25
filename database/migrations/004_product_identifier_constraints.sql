-- Team 15: Product identifier validation
-- Run after migrations 001, 002, and 003.
-- Requires existing product records to satisfy these rules.

BEGIN;

-- 1. Every product must have a barcode.
ALTER TABLE public.products
    ALTER COLUMN barcode SET NOT NULL;

-- 2. Barcode must contain digits only.
ALTER TABLE public.products
    ADD CONSTRAINT products_barcode_digits_check
    CHECK (barcode ~ '^[0-9]+$');

-- 3. SKU prefix must match its category.
ALTER TABLE public.products
    ADD CONSTRAINT products_sku_category_prefix_check
    CHECK (
        (category = 'Beverages'
            AND sku ~ '^BEV-.+$')

        OR

        (category = 'Snacks'
            AND sku ~ '^SNK-.+$')

        OR

        (category = 'Dairy'
            AND sku ~ '^DRY-.+$')

        OR

        (category = 'Household'
            AND sku ~ '^HOU-.+$')
    );

COMMIT;