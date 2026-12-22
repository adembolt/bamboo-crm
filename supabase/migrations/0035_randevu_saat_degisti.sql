-- Randevu saati değişti mesajı + kuyrukta randevunun hangi saat için bildirildiği
insert into public.message_templates (kind, locale, body) values
('rescheduled','tr',E'Merhaba {ad} 🌸\n\nRandevunuz yeni bir saate alındı ✨\n\n• {tarih}, saat {saat}\n• {hizmetler}\n• Uzmanınız: {personel}\n\nSizi bekliyoruz 💚 Bu saat size uymuyorsa bu mesaja yazmanız yeterli.\n\nBamboo Beauty Lifes 🌿'),
('rescheduled','en',E'Hello {ad} 🌸\n\nYour appointment has been moved to a new time ✨\n\n• {tarih} at {saat}\n• {hizmetler}\n• Your specialist: {personel}\n\nWe look forward to welcoming you 💚 If this time doesn''t suit you, simply reply to this message.\n\nBamboo Beauty Lifes 🌿'),
('rescheduled','ru',E'Здравствуйте, {ad} 🌸\n\nВаша запись перенесена на новое время ✨\n\n• {tarih}, в {saat}\n• {hizmetler}\n• Ваш специалист: {personel}\n\nЖдём вас 💚 Если это время вам не подходит, просто ответьте на это сообщение.\n\nBamboo Beauty Lifes 🌿')
on conflict (kind, locale) do nothing;
alter table public.wa_outbox add column if not exists meta_start timestamptz;
