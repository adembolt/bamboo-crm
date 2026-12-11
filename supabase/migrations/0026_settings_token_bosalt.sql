-- 0025 uygulandıktan ve kod app_secrets'tan okumaya başladıktan SONRA uygulanır.
-- Eski, herkese açık sütundaki anahtarı siler (sütun geriye uyumluluk için kalır).
update public.settings set import_token = '' where id = 1;
