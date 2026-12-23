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


-- Payment screenshot storage (private bucket).
alter table public.orders add column if not exists payment_proof_path text;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('payment-proofs', 'payment-proofs', false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = false, file_size_limit = 5242880, allowed_mime_types = excluded.allowed_mime_types;

do $$ begin
  if not exists (select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='Customers can upload payment proofs') then
    create policy "Customers can upload payment proofs" on storage.objects for insert to anon, authenticated with check (bucket_id = 'payment-proofs');
  end if;
  if not exists (select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='Authenticated admins can view payment proofs') then
    create policy "Authenticated admins can view payment proofs" on storage.objects for select to authenticated using (bucket_id = 'payment-proofs');
  end if;
end $$;
