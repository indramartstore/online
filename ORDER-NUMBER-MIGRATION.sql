-- Indra MART: sequential customer-facing order numbers.
-- Existing UUID order IDs and all existing orders are preserved.
-- Existing rows keep order_number NULL; the first new order receives #1000.
create sequence if not exists public.orders_order_number_seq start with 1000 increment by 1;
alter table public.orders add column if not exists order_number bigint;
alter table public.orders alter column order_number set default nextval('public.orders_order_number_seq'::regclass);
select setval('public.orders_order_number_seq', 999, true);
create unique index if not exists orders_order_number_uidx on public.orders(order_number) where order_number is not null;
create or replace function public.assign_indra_order_number() returns trigger language plpgsql set search_path = '' as $$ begin new.order_number := nextval('public.orders_order_number_seq'::regclass); return new; end; $$;
drop trigger if exists assign_indra_order_number_before_insert on public.orders;
create trigger assign_indra_order_number_before_insert before insert on public.orders for each row execute function public.assign_indra_order_number();
grant usage, select on sequence public.orders_order_number_seq to anon, authenticated;
drop function if exists public.get_order_status_by_tracking_token(uuid);
create function public.get_order_status_by_tracking_token(p_token uuid) returns table(id uuid, order_number bigint, status text, items jsonb, total_amount numeric, created_at timestamptz, updated_at timestamptz) language sql stable security definer set search_path = '' as $$ select o.id, o.order_number, o.status, o.items, o.total_amount, o.created_at, o.updated_at from public.orders as o where o.tracking_token = p_token limit 1; $$;
revoke all on function public.get_order_status_by_tracking_token(uuid) from public;
grant execute on function public.get_order_status_by_tracking_token(uuid) to anon, authenticated;
