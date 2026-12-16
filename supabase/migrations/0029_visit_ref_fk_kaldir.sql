-- visit_ref'in yabancı anahtarı visits → sales ilişkisini ikiye çıkarıyordu; "sale:sales(...)" sorguları
-- (kasa, ödeme alma, DIKIDI eşitleme) PGRST201 hatası verip boş dönüyordu ("Ziyaret bulunamadı").
alter table public.sales drop constraint if exists sales_visit_ref_fkey;
notify pgrst, 'reload schema';
