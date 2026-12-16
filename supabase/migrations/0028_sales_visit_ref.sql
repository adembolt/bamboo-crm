-- DIKIDI bir ziyareti uzman başına ayrı satış olarak tutar. CRM'de bir ziyarete tek satış bağlanır
-- (sales_one_per_visit: çift ödemeyi engeller). Aynı ziyaretin diğer DIKIDI satış parçaları visit_ref ile bağlanır:
-- kasa ve maaş hesapları değişmez (parçalar zaten kasada sayılıyor), randevu kartı toplam ödemeyi gösterir.
alter table public.sales add column if not exists visit_ref uuid; -- yabancı anahtar YOK: visits→sales gömmesini belirsiz yapıyordu (0029)
create index if not exists sales_visit_ref on public.sales (visit_ref) where visit_ref is not null;

-- mevcut parçaları bağla: aynı müşteri + aynı gün, satışı olan (iptal edilmemiş) ziyaret
update public.sales e set visit_ref = (
  select v.id from public.visits v join public.sales s2 on s2.visit_id = v.id
  where v.customer_id = e.customer_id and v.visit_date = e.sale_date and v.status <> 'cancelled'
  order by v.created_at limit 1)
where e.visit_id is null and e.visit_ref is null and e.dikidi_id is not null and e.customer_id is not null
  and exists (select 1 from public.sale_items si where si.sale_id = e.id and si.kind = 'service');
