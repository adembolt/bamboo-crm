-- CRM WhatsApp sayfası: medya (fotoğraf, video, ses, belge), iletildi/okundu işaretleri, alıntı ve tepkiler
alter table public.wa_messages
  add column if not exists media_path text,
  add column if not exists media_mime text,
  add column if not exists media_name text,
  add column if not exists ack smallint not null default 0,          -- 1 gönderildi, 2 iletildi(sunucu), 3 iletildi, 4 okundu, 5 dinlendi
  add column if not exists quoted_wa_id text,
  add column if not exists quoted_body text,
  add column if not exists reactions jsonb not null default '{}'::jsonb; -- {"me":"👍","them":"❤️"}

alter table public.wa_outbox
  add column if not exists media_path text,
  add column if not exists media_mime text,
  add column if not exists media_name text,
  add column if not exists quoted_wa_id text;

insert into storage.buckets (id, name, public) values ('wa-media', 'wa-media', false) on conflict (id) do nothing;
