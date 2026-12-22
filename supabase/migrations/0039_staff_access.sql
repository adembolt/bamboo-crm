-- Personel girişi (rol 'staff', ör. kiracı Marina): yalnız kendi randevuları, müşterileri ve kazancı.
-- Önceki is_internal() her girişli kullanıcıya her şeyi açıyordu; artık yalnız sahip/yönetici/resepsiyon.

create or replace function public.is_internal() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role in ('owner','manager','reception') from public.profiles where id = auth.uid()), false)
$$;

create or replace function public.my_staff_id() returns uuid
language sql stable security definer set search_path = public as $$
  select staff_id from public.profiles where id = auth.uid() and role = 'staff'
$$;

-- Ziyaret bu personelin mi? (kendi kalemi var ya da kendisi oluşturdu)
create or replace function public.staff_visit(vid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.my_staff_id() is not null and (
    exists (select 1 from public.visit_items vi where vi.visit_id = vid and vi.staff_id = public.my_staff_id())
    or exists (select 1 from public.visits v where v.id = vid and v.created_by = auth.uid()))
$$;

alter table public.customers add column if not exists created_by uuid default auth.uid() references auth.users(id) on delete set null;

-- Müşteri bu personelin mi? (ona randevusu oldu ya da kendisi ekledi)
create or replace function public.staff_customer(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.my_staff_id() is not null and (
    exists (select 1 from public.visits v join public.visit_items vi on vi.visit_id = v.id
            where v.customer_id = cid and vi.staff_id = public.my_staff_id())
    or exists (select 1 from public.visits v where v.customer_id = cid and v.created_by = auth.uid())
    or exists (select 1 from public.customers c where c.id = cid and c.created_by = auth.uid()))
$$;

create or replace function public.staff_sale(sid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.my_staff_id() is not null and exists (
    select 1 from public.sales s where s.id = sid and (
      (s.visit_id is not null and public.staff_visit(s.visit_id))
      or (s.visit_ref is not null and public.staff_visit(s.visit_ref))
      or exists (select 1 from public.sale_items si where si.sale_id = s.id and si.staff_id = public.my_staff_id())))
$$;

-- Randevular
drop policy if exists visits_staff_read on public.visits;
create policy visits_staff_read on public.visits for select using (public.staff_visit(id) or (public.my_staff_id() is not null and created_by = auth.uid()));
drop policy if exists visits_staff_insert on public.visits;
create policy visits_staff_insert on public.visits for insert with check (public.my_staff_id() is not null and created_by = auth.uid());
drop policy if exists visits_staff_update on public.visits;
create policy visits_staff_update on public.visits for update using (public.staff_visit(id)) with check (public.my_staff_id() is not null);

drop policy if exists vitems_staff_read on public.visit_items;
create policy vitems_staff_read on public.visit_items for select using (staff_id = public.my_staff_id());
drop policy if exists vitems_staff_write on public.visit_items;
create policy vitems_staff_write on public.visit_items for insert with check (staff_id = public.my_staff_id() and public.staff_visit(visit_id));
drop policy if exists vitems_staff_update on public.visit_items;
create policy vitems_staff_update on public.visit_items for update using (staff_id = public.my_staff_id()) with check (staff_id = public.my_staff_id());
drop policy if exists vitems_staff_delete on public.visit_items;
create policy vitems_staff_delete on public.visit_items for delete using (staff_id = public.my_staff_id());

-- Müşteriler
drop policy if exists customers_staff_read on public.customers;
-- Adem'in kararı: personel salonun tüm müşterilerini görebilir (düzenleme yalnız kendi müşterilerinde)
create policy customers_staff_read on public.customers for select using (public.my_staff_id() is not null);
drop policy if exists customers_staff_insert on public.customers;
create policy customers_staff_insert on public.customers for insert with check (public.my_staff_id() is not null and created_by = auth.uid());
drop policy if exists customers_staff_update on public.customers;
create policy customers_staff_update on public.customers for update using (public.staff_customer(id)) with check (public.my_staff_id() is not null);

drop policy if exists cnotes_staff on public.customer_notes;
create policy cnotes_staff on public.customer_notes for all using (public.staff_customer(customer_id)) with check (public.staff_customer(customer_id));
drop policy if exists cphotos_staff on public.customer_photos;
create policy cphotos_staff on public.customer_photos for select using (public.staff_customer(customer_id));
drop policy if exists cpkg_staff on public.customer_packages;
create policy cpkg_staff on public.customer_packages for select using (public.staff_customer(customer_id));
drop policy if exists cforms_staff on public.client_forms;
create policy cforms_staff on public.client_forms for select using (public.staff_customer(customer_id));
drop policy if exists vfiles_staff on public.visit_files;
create policy vfiles_staff on public.visit_files for select using (public.staff_visit(visit_id));
drop policy if exists msglog_staff on public.message_log;
create policy msglog_staff on public.message_log for select using (visit_id is not null and public.staff_visit(visit_id));

-- Satışlar (yalnız okuma; ödeme sunucuda yetki kontrolüyle yazılır)
drop policy if exists sales_staff_read on public.sales;
create policy sales_staff_read on public.sales for select using (public.staff_sale(id));
drop policy if exists sitems_staff_read on public.sale_items;
create policy sitems_staff_read on public.sale_items for select using (public.staff_sale(sale_id));
drop policy if exists spay_staff_read on public.sale_payments;
create policy spay_staff_read on public.sale_payments for select using (public.staff_sale(sale_id));

-- Katalog ve kendi personel kaydı
drop policy if exists services_staff_read on public.services;
create policy services_staff_read on public.services for select using (public.my_staff_id() is not null);
drop policy if exists categories_staff_read on public.service_categories;
create policy categories_staff_read on public.service_categories for select using (public.my_staff_id() is not null);
drop policy if exists staff_self_read on public.staff;
create policy staff_self_read on public.staff for select using (id = public.my_staff_id());
drop policy if exists sps_self_read on public.staff_pay_schemes;
create policy sps_self_read on public.staff_pay_schemes for select using (staff_id = public.my_staff_id());
drop policy if exists sto_self_read on public.staff_time_off;
create policy sto_self_read on public.staff_time_off for select using (staff_id = public.my_staff_id());
drop policy if exists products_staff_read on public.products;
create policy products_staff_read on public.products for select using (public.my_staff_id() is not null);
drop policy if exists price_rules_staff_read on public.price_rules;
create policy price_rules_staff_read on public.price_rules for select using (public.my_staff_id() is not null);
drop policy if exists promo_staff_read on public.promo_codes;
create policy promo_staff_read on public.promo_codes for select using (public.my_staff_id() is not null);
drop policy if exists audit_staff_insert on public.audit_log;
create policy audit_staff_insert on public.audit_log for insert with check (public.my_staff_id() is not null and actor_id = auth.uid());

-- Marina (kiracı) yönetici değil, personel girişi kullanır
update public.profiles set role = 'staff' where staff_id = 'c2557275-a9d9-48d1-82f5-558fd69f540d' and role = 'manager';
select 'ok' as sonuc;
