-- Online randevu onay mesajı şablonları (TR/EN/RU) — varsa dokunulmaz
insert into public.message_templates (kind, locale, body) values
('online_confirmed','tr',E'Merhaba {ad} 🌸\n\nOnline randevu talebiniz onaylandı ✨\n\n• {tarih}, saat {saat}\n• {hizmetler}\n• Uzmanınız: {personel}\n\nSizi bekliyoruz 💚 Bir değişiklik gerekirse bu mesaja yazmanız yeterli.\n\nBamboo Beauty Lifes 🌿'),
('online_confirmed','en',E'Hello {ad} 🌸\n\nYour online booking has been confirmed ✨\n\n• {tarih} at {saat}\n• {hizmetler}\n• Your specialist: {personel}\n\nWe look forward to welcoming you 💚 If anything changes, simply reply to this message.\n\nBamboo Beauty Lifes 🌿'),
('online_confirmed','ru',E'Здравствуйте, {ad} 🌸\n\nВаша онлайн-запись подтверждена ✨\n\n• {tarih}, в {saat}\n• {hizmetler}\n• Ваш специалист: {personel}\n\nЖдём вас 💚 Если планы изменятся, просто ответьте на это сообщение.\n\nBamboo Beauty Lifes 🌿')
on conflict (kind, locale) do nothing;

-- Köprü bir mesajı aldığında kaç kez denendiği
alter table public.wa_outbox add column if not exists attempts int not null default 0;
