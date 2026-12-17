-- Personel çalışma modelleri: yüzdeli / sabit maaş / freelance / kiracı (şemada, tarihli → geçmiş aylar bozulmaz)
alter table public.staff_pay_schemes add column if not exists model text not null default 'percent';
alter table public.staff_pay_schemes drop constraint if exists staff_pay_schemes_model_chk;
alter table public.staff_pay_schemes add constraint staff_pay_schemes_model_chk check (model in ('percent','salary','freelance','tenant'));
alter table public.staff_pay_schemes add column if not exists monthly_salary numeric(12,2) not null default 0;      -- sabit aylık maaş
alter table public.staff_pay_schemes add column if not exists product_profit_share boolean not null default false;  -- ürün %'si (satış − alış maliyeti) üzerinden
alter table public.staff_pay_schemes add column if not exists own_client_bonus numeric(5,2) not null default 0;     -- kendi getirdiği müşteride ek hizmet %'si
alter table public.staff_pay_schemes add column if not exists monthly_rent numeric(12,2) not null default 0;        -- kiracı: aylık oda kirası
alter table public.staff_pay_schemes add column if not exists rent_due_day int not null default 15;                 -- kiracı: kiranın ödeneceği gün

-- Kiracı: kartla ödenen hizmetlerde POS komisyonu + KDV kesintisi, bu kesintinin kiracıya düşen payı
alter table public.staff_pay_schemes add column if not exists card_fee_percent numeric(5,2) not null default 3;    -- POS komisyonu %
alter table public.staff_pay_schemes add column if not exists card_vat_percent numeric(5,2) not null default 20;   -- KDV % (ödenen tutar üzerinden)
alter table public.staff_pay_schemes add column if not exists card_cost_share numeric(5,2) not null default 50;   -- kesintinin kiracıya düşen %'si

-- Personel (kiracı dışı): kartla ödenen satışta yüzde, tutardan bu % düşüldükten sonra hesaplanır (ör. %20)
alter table public.staff_pay_schemes add column if not exists card_deduct_percent numeric(5,2) not null default 0;

-- Personelin işten ayrılış tarihi
alter table public.staff add column if not exists left_at date;

-- Müşteriyi salona getiren personel (kendi müşterisi primi için)
alter table public.customers add column if not exists owner_staff_id uuid references public.staff(id) on delete set null;

-- Ürün satışında alış maliyeti satış anındaki haliyle saklanır (sonradan maliyet değişse de geçmiş kâr payı bozulmaz)
alter table public.sale_items add column if not exists unit_cost numeric(12,2);
update public.sale_items si set unit_cost = p.cost_price
  from public.products p where si.product_id = p.id and si.kind = 'product' and si.unit_cost is null and p.cost_price is not null;
create or replace function public.sale_items_fill_cost() returns trigger language plpgsql as $$
begin
  if new.kind = 'product' and new.unit_cost is null and new.product_id is not null then
    select cost_price into new.unit_cost from public.products where id = new.product_id;
  end if;
  return new;
end $$;
drop trigger if exists sale_items_fill_cost on public.sale_items;
create trigger sale_items_fill_cost before insert or update of product_id on public.sale_items for each row execute function public.sale_items_fill_cost();
