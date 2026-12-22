-- CRM içinde WhatsApp sohbetleri: köprü gelen/giden yazılı mesajları buraya kaydeder.
-- Yalnız sahip/yönetici/resepsiyon okur (personel girişleri görmez). Yazma yalnız sunucu (service role).
create table if not exists public.wa_messages (
  id          uuid primary key default gen_random_uuid(),
  wa_id       text not null unique,                 -- WhatsApp mesaj kimliği (tekrarları önler)
  phone       text not null,                        -- +905… (sohbetin karşı tarafı)
  from_me     boolean not null default false,
  body        text not null default '',
  kind        text not null default 'text',         -- text | image | audio | video | document | sticker | other
  push_name   text,
  ts          timestamptz not null,
  customer_id uuid references public.customers(id) on delete set null,
  outbox_id   uuid references public.wa_outbox(id) on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists wa_messages_phone_ts on public.wa_messages (phone, ts desc);
create index if not exists wa_messages_ts on public.wa_messages (ts desc);

-- Sohbetin CRM'de en son ne zaman okunduğu (WhatsApp'a "okundu" gönderilmez)
create table if not exists public.wa_chat_reads (
  phone   text primary key,
  read_at timestamptz not null default now()
);

alter table public.wa_messages enable row level security;
alter table public.wa_chat_reads enable row level security;
revoke all on table public.wa_messages, public.wa_chat_reads from anon;
drop policy if exists wa_messages_read on public.wa_messages;
create policy wa_messages_read on public.wa_messages for select using (public.can_write_ops());
drop policy if exists wa_chat_reads_all on public.wa_chat_reads;
create policy wa_chat_reads_all on public.wa_chat_reads for all using (public.can_write_ops()) with check (public.can_write_ops());

-- Sohbet listesi: telefon başına son mesaj + okunmamış sayısı
create or replace view public.wa_chat_list with (security_invoker = on) as
select distinct on (m.phone)
  m.phone, m.body as last_body, m.kind as last_kind, m.from_me as last_from_me, m.ts as last_ts,
  coalesce(m.customer_id, (select c.id from public.customers c where c.phone = m.phone order by c.created_at limit 1)) as customer_id,
  (select x.push_name from public.wa_messages x where x.phone = m.phone and not x.from_me and x.push_name is not null order by x.ts desc limit 1) as push_name,
  (select count(*) from public.wa_messages u where u.phone = m.phone and not u.from_me
     and u.ts > coalesce((select r.read_at from public.wa_chat_reads r where r.phone = m.phone), '-infinity'))::int as unread
from public.wa_messages m
order by m.phone, m.ts desc;
