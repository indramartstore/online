-- Independent UPI payment ON/OFF control for Indra MART.
-- Run once in Supabase SQL Editor.
ALTER TABLE public.store_controls
ADD COLUMN IF NOT EXISTS accepting_upi boolean NOT NULL DEFAULT true;
