-- Run after 001..004. Adds optimistic price/cost snapshots without changing
-- the existing catalogue, deletion, or receiving schema.
BEGIN;

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS price_version BIGINT NOT NULL DEFAULT 0;

ALTER TABLE public.repricing_batch_items
  ADD COLUMN IF NOT EXISTS price_version_snapshot BIGINT NOT NULL DEFAULT 0;
ALTER TABLE public.repricing_batch_items
  ADD COLUMN IF NOT EXISTS stock_version_snapshot BIGINT NOT NULL DEFAULT 0;
ALTER TABLE public.repricing_batch_items
  ADD COLUMN IF NOT EXISTS category_snapshot TEXT;

ALTER TABLE public.repricing_batches
  ADD COLUMN IF NOT EXISTS reviewed_by UUID REFERENCES public.app_users(id);
ALTER TABLE public.repricing_batches
  ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_repricing_status_date
  ON public.repricing_batches(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_price_history_product_date
  ON public.price_history(product_id, changed_at DESC);

COMMIT;
