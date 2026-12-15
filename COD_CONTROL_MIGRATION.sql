-- COD control support for Indra MART
-- Safe to run more than once. Existing COD availability defaults to ON.
ALTER TABLE public.store_controls
ADD COLUMN IF NOT EXISTS accepting_cod boolean NOT NULL DEFAULT true;
