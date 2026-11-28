-- Randevu penceresinde satılacak ürünler (ödeme alınınca satışa ve stoğa yansır)
create table if not exists public.visit_products (
  id          uuid primary key default gen_random_uuid(),
  visit_id    uuid not null references public.visits(id) on delete cascade,
  product_id  uuid not null references public.products(id) on delete restrict,
  qty         numeric(12,2) not null default 1 check (qty > 0),
  unit_price  numeric(12,2) not null default 0 check (unit_price >= 0),
  staff_id    uuid references public.staff(id) on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists visit_products_visit on public.visit_products (visit_id);
alter table public.visit_products enable row level security;
drop policy if exists vp_read on public.visit_products;
create policy vp_read on public.visit_products for select using (public.is_internal());
drop policy if exists vp_write on public.visit_products;
create policy vp_write on public.visit_products for all using (public.can_write_ops()) with check (public.can_write_ops());
