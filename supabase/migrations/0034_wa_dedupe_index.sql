-- ON CONFLICT (dedupe_key) kısmi (partial) indeksle eşleşmiyordu; tam benzersiz indeks (NULL'lar zaten çakışmaz)
drop index if exists public.wa_outbox_dedupe;
create unique index if not exists wa_outbox_dedupe_key on public.wa_outbox (dedupe_key);
