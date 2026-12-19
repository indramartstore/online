-- Indra Mart: server-side order hours enforcement (Asia/Kolkata)
-- New orders are accepted only from 06:00 to 01:00. Existing orders/status updates are unaffected.
create schema if not exists app_private;

create or replace function app_private.enforce_indra_store_order_hours()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  local_time time;
  manual_open boolean;
begin
  local_time := (now() at time zone 'Asia/Kolkata')::time;
  select accepting_orders into manual_open from public.store_controls where id = 1;
  if coalesce(manual_open, false) is not true then
    raise exception 'STORE_CLOSED: Orders are temporarily unavailable.' using errcode = 'P0001';
  end if;
  if not (local_time >= time '06:00' or local_time < time '01:00') then
    raise exception 'STORE_CLOSED_BY_SCHEDULE: Indra Mart accepts new orders only from 06:00 to 01:00 Asia/Kolkata.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

revoke all on function app_private.enforce_indra_store_order_hours() from public, anon, authenticated;
drop trigger if exists enforce_indra_store_order_hours on public.orders;
create trigger enforce_indra_store_order_hours before insert on public.orders for each row execute function app_private.enforce_indra_store_order_hours();
