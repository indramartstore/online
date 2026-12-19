-- Indra Mart customer order tracking migration
create schema if not exists app_private;
revoke all on schema app_private from public, anon, authenticated;

alter table public.orders add column if not exists tracking_token uuid default gen_random_uuid();
update public.orders set tracking_token = gen_random_uuid() where tracking_token is null;
alter table public.orders alter column tracking_token set not null;
create unique index if not exists orders_tracking_token_uidx on public.orders (tracking_token);

create or replace function app_private.broadcast_indra_order_status()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status is distinct from old.status then
    perform realtime.send(jsonb_build_object('status', new.status, 'updated_at', now()), 'status_changed', 'indra-order:' || new.tracking_token::text, false);
  end if;
  return new;
end;
$$;
revoke all on function app_private.broadcast_indra_order_status() from public, anon, authenticated;
drop trigger if exists indra_order_status_broadcast on public.orders;
create trigger indra_order_status_broadcast after update of status on public.orders for each row execute function app_private.broadcast_indra_order_status();
