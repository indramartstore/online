-- Applied to the connected Indra Mart Supabase project on 2026-12-20.
-- Manual UPI payment workflow; Admin verifies the UTR before order confirmation.
alter table public.orders add column if not exists payment_method text not null default 'UPI';
alter table public.orders add column if not exists payment_status text not null default 'pending_verification';
alter table public.orders add column if not exists payment_utr text;
alter table public.orders add column if not exists payment_verified_at timestamptz;
alter table public.orders add column if not exists payment_verified_by uuid;
alter table public.orders add column if not exists customer_user_id uuid;
update public.orders set payment_method='UPI' where payment_method is null;
update public.orders set payment_status='pending_verification' where payment_status is null;
alter table public.orders add constraint orders_payment_status_check check (payment_status in ('pending_verification','verified','rejected'));
create index if not exists orders_payment_status_created_idx on public.orders(payment_status, created_at desc);
