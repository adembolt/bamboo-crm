-- Personel (kiracı dışı): kartla ödenen satışta yüzde, tutardan bu % düşüldükten sonra hesaplanır (ör. %20)
alter table public.staff_pay_schemes add column if not exists card_deduct_percent numeric(5,2) not null default 0;
