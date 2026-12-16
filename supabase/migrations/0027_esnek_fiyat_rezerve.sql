-- DIKIDI eşitliği (Aralık 2026): rezerve zaman bloğu + esnek fiyatlar

-- 1) Rezerve zaman: staff_time_off'a tür ve renk. 'off' = izin (eski davranış), 'reserved' = takvimde renkli meşgul blok.
alter table public.staff_time_off add column if not exists kind text not null default 'off';
alter table public.staff_time_off add column if not exists color text not null default '';
do $$ begin
  alter table public.staff_time_off add constraint staff_time_off_kind_check check (kind in ('off', 'reserved'));
exception when duplicate_object then null; end $$;
-- Rezerve blokları resepsiyon da açıp silebilir (izinler yine yalnız yönetici)
drop policy if exists staff_time_off_reserved_ops on public.staff_time_off;
create policy staff_time_off_reserved_ops on public.staff_time_off for all
  using (kind = 'reserved' and public.can_write_ops())
  with check (kind = 'reserved' and public.can_write_ops());

-- 2) Esnek fiyatlar: gün / tarih aralığı / saat / hizmet / uzman kuralıyla fiyatı otomatik değiştirir.
create table if not exists public.price_rules (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  is_active   boolean not null default true,
  days        int[] not null default '{}',        -- 1=Pzt … 7=Paz; boş = her gün
  date_from   date,                                -- boş = başlangıç yok
  date_to     date,                                -- boş = bitiş yok (dahil)
  time_from   time,                                -- randevu başlangıcı bu aralıkta ise (boş = tüm gün)
  time_to     time,
  service_ids uuid[] not null default '{}',        -- boş = tüm hizmetler
  staff_ids   uuid[] not null default '{}',        -- boş = tüm uzmanlar
  mode        text not null default 'percent' check (mode in ('percent', 'amount', 'fixed')),
  value       numeric(10,2) not null default 0,    -- percent: -20 = %20 indirim, 15 = %15 zam; amount: ±₺; fixed: yeni fiyat
  online      boolean not null default true,       -- online randevuda da uygulansın
  sort_order  int not null default 100,            -- birden çok kural uyarsa küçük olan kazanır
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  check (date_to is null or date_from is null or date_to >= date_from),
  check ((time_from is null) = (time_to is null)),
  check (time_to is null or time_to > time_from)
);
alter table public.price_rules enable row level security;
drop policy if exists price_rules_read on public.price_rules;
create policy price_rules_read on public.price_rules for select using (public.is_internal());
drop policy if exists price_rules_write on public.price_rules;
create policy price_rules_write on public.price_rules for all using (public.is_manager()) with check (public.is_manager());
drop trigger if exists trg_price_rules_updated on public.price_rules;
create trigger trg_price_rules_updated before update on public.price_rules for each row execute function public.set_updated_at();
