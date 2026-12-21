-- Otomatik WhatsApp mesajları: yeni şablonlar + açılış zamanı
insert into public.message_templates (kind, locale, body) values
('created','tr',E'Merhaba {ad} 🌸\n\nRandevunuz oluşturuldu ✨\n\n• {tarih}, saat {saat}\n• {hizmetler}\n• Uzmanınız: {personel}\n\nSizi bekliyoruz 💚 Bir değişiklik gerekirse bu mesaja yazmanız yeterli.\n\nBamboo Beauty Lifes 🌿'),
('created','en',E'Hello {ad} 🌸\n\nYour appointment has been booked ✨\n\n• {tarih} at {saat}\n• {hizmetler}\n• Your specialist: {personel}\n\nWe look forward to welcoming you 💚 If anything changes, simply reply to this message.\n\nBamboo Beauty Lifes 🌿'),
('created','ru',E'Здравствуйте, {ad} 🌸\n\nВы записаны ✨\n\n• {tarih}, в {saat}\n• {hizmetler}\n• Ваш специалист: {personel}\n\nЖдём вас 💚 Если планы изменятся, просто ответьте на это сообщение.\n\nBamboo Beauty Lifes 🌿'),
('cancelled','tr',E'Merhaba {ad} 🌸\n\n{tarih}, saat {saat} randevunuz iptal edildi.\n\nSize uygun yeni bir saat ayarlamak isterseniz bu mesaja yazmanız ya da online randevu sayfamızı kullanmanız yeterli ✨\n{randevu_link}\n\nSevgilerimizle 💚\nBamboo Beauty Lifes 🌿'),
('cancelled','en',E'Hello {ad} 🌸\n\nYour appointment on {tarih} at {saat} has been cancelled.\n\nIf you''d like a new time, simply reply to this message or book online ✨\n{randevu_link}\n\nWith love 💚\nBamboo Beauty Lifes 🌿'),
('cancelled','ru',E'Здравствуйте, {ad} 🌸\n\nВаша запись на {tarih}, в {saat} отменена.\n\nЕсли захотите выбрать новое время, просто ответьте на это сообщение или запишитесь онлайн ✨\n{randevu_link}\n\nС любовью 💚\nBamboo Beauty Lifes 🌿'),
('rebook','tr',E'Merhaba {ad} 🌸\n\nDün iptal olan randevunuz için sizi yeniden ağırlamayı çok isteriz 💚\n\nSize uygun bir gün ve saat seçmek için bu mesaja yazabilir ya da online randevu sayfamızı kullanabilirsiniz ✨\n{randevu_link}\n\nBamboo Beauty Lifes 🌿'),
('rebook','en',E'Hello {ad} 🌸\n\nWe''d love to welcome you back after yesterday''s cancelled appointment 💚\n\nTo choose a day and time that suits you, simply reply to this message or book online ✨\n{randevu_link}\n\nBamboo Beauty Lifes 🌿'),
('rebook','ru',E'Здравствуйте, {ad} 🌸\n\nБудем рады видеть вас снова после вчерашней отменённой записи 💚\n\nЧтобы выбрать удобные день и время, просто ответьте на это сообщение или запишитесь онлайн ✨\n{randevu_link}\n\nBamboo Beauty Lifes 🌿')
on conflict (kind, locale) do nothing;

-- auto_since: bu andan önceki olaylar için mesaj üretilmez (DIKIDI'nin zaten gönderdikleri tekrar gitmesin)
alter table public.wa_bridge add column if not exists auto_since timestamptz;
alter table public.wa_outbox add column if not exists dedupe_key text;
create unique index if not exists wa_outbox_dedupe on public.wa_outbox (dedupe_key) where dedupe_key is not null;
