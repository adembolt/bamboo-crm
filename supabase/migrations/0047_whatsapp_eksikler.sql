-- CRM WhatsApp eksikleri: düzenlenen mesaj işareti, müşterinin sildiği mesaj, sesli mesaj (ptt) ve hazır cevaplar

-- Mesaj düzenlendiyse (WhatsApp'ta "Düzenlendi"), müşteri sildiyse işaretlenir
alter table public.wa_messages
  add column if not exists edited_at  timestamptz,
  add column if not exists revoked_at timestamptz;

-- Kuyruktaki sesli mesaj: köprü bunu WhatsApp sesli notu (ptt, ogg/opus) olarak gönderir
alter table public.wa_outbox
  add column if not exists ptt boolean not null default false;

-- Hazır cevaplar: sık yazılan mesajlar (adres, çalışma saatleri, fiyat listesi …) tek tıkla eklenir
create table if not exists public.wa_quick_replies (
  id         uuid primary key default gen_random_uuid(),
  title      text not null check (char_length(title) between 1 and 60),
  body       text not null check (char_length(body) between 1 and 4000),
  sort_order int  not null default 100,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.wa_quick_replies enable row level security;
revoke all on table public.wa_quick_replies from anon;
drop policy if exists wa_quick_replies_all on public.wa_quick_replies;
create policy wa_quick_replies_all on public.wa_quick_replies for all using (public.can_write_ops()) with check (public.can_write_ops());
grant select, insert, update, delete on table public.wa_quick_replies to authenticated;
