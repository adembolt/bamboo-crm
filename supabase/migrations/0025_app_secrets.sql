-- DIKIDI aktarım anahtarını herkese açık okunabilen settings tablosundan
-- yalnız sunucunun (service_role) okuyabildiği ayrı bir tabloya taşır.
create table if not exists public.app_secrets (
  id int primary key default 1 check (id = 1),
  import_token text not null default '',
  updated_at timestamptz not null default now()
);
alter table public.app_secrets enable row level security;
-- Bilerek hiç policy yok: anon/authenticated hiçbir satır göremez.
revoke all on table public.app_secrets from anon, authenticated;
grant all on table public.app_secrets to service_role;

insert into public.app_secrets (id, import_token)
select 1, coalesce((select import_token from public.settings where id = 1), '')
on conflict (id) do nothing;
