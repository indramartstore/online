-- INDRA MART: OPTIONAL PRODUCT-CATALOG RESET ONLY
-- Run ONLY after confirming you have a current database backup.
-- This deletes rows from public.products only. It does NOT modify orders,
-- profiles, store_controls, payment settings, delivery fees, policies or auth.
-- If order/history tables have a restrictive foreign key to products, this
-- statement will fail and the transaction will roll back. Do not disable FKs.
BEGIN;
DELETE FROM public.products;
COMMIT;
