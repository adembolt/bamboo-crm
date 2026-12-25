-- Kampanya hediye çekleri (ör. Yeni Yıl Hediye Çeki 2027): en az harcama şartı, tek kullanım ve kampanya adı
alter table public.gift_cards
  add column if not exists min_spend numeric,          -- çek yalnız bu tutar ve üzeri hizmet harcamasında kullanılır
  add column if not exists campaign text,              -- kampanya adı (raporlama için)
  add column if not exists single_use boolean not null default false;  -- kullanılınca kalan bakiye sıfırlanır
