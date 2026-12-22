-- Özel gün tebrik şablonları
insert into public.message_templates (kind, locale, body) values
('holiday_newyear','tr',E'Merhaba {ad} 🌸\n\nYeni yılınız kutlu olsun ✨\n\n{yil} yılının size sağlık, huzur ve güzelliklerle dolu geçmesini dileriz. Sizi ağırlamak bizim için her zaman çok kıymetli 💚\n\nSevgilerimizle,\nBamboo Beauty Lifes 🌿'),
('holiday_newyear','en',E'Hello {ad} 🌸\n\nHappy New Year ✨\n\nWe wish you a {yil} full of health, calm and beautiful moments. Welcoming you is always a real pleasure for us 💚\n\nWarm regards,\nBamboo Beauty Lifes 🌿'),
('holiday_newyear','ru',E'Здравствуйте, {ad} 🌸\n\nС Новым годом ✨\n\nЖелаем вам, чтобы {yil} год был наполнен здоровьем, гармонией и красотой. Нам всегда очень приятно вас принимать 💚\n\nС теплом,\nBamboo Beauty Lifes 🌿'),
('holiday_valentine','tr',E'Merhaba {ad} 🌸\n\nSevgililer Gününüz kutlu olsun 💚\n\nSevginin ve güzelliğin hep yanınızda olmasını dileriz ✨\n\nSevgilerimizle,\nBamboo Beauty Lifes 🌿'),
('holiday_valentine','en',E'Hello {ad} 🌸\n\nHappy Valentine''s Day 💚\n\nWishing you a day full of love and beautiful moments ✨\n\nWarm regards,\nBamboo Beauty Lifes 🌿'),
('holiday_valentine','ru',E'Здравствуйте, {ad} 🌸\n\nС Днём всех влюблённых 💚\n\nПусть любовь и красота всегда будут рядом с вами ✨\n\nС теплом,\nBamboo Beauty Lifes 🌿'),
('holiday_womens','tr',E'Merhaba {ad} 🌸\n\n8 Mart Dünya Kadınlar Gününüz kutlu olsun 💚\n\nGüçlü, zarif ve ilham veren tüm kadınlara sevgi ve saygılarımızla ✨\n\nSevgilerimizle,\nBamboo Beauty Lifes 🌿'),
('holiday_womens','en',E'Hello {ad} 🌸\n\nHappy International Women''s Day 💚\n\nWith love and respect to every strong, graceful and inspiring woman ✨\n\nWarm regards,\nBamboo Beauty Lifes 🌿'),
('holiday_womens','ru',E'Здравствуйте, {ad} 🌸\n\nПоздравляем вас с 8 Марта 💚\n\nЖелаем весенней радости, вдохновения и красоты каждый день ✨\n\nС теплом,\nBamboo Beauty Lifes 🌿'),
('holiday_mothers','tr',E'Merhaba {ad} 🌸\n\nAnneler Gününüz kutlu olsun 💚\n\nSevginiz ve emeğiniz için teşekkür eder, size huzur dolu güzel bir gün dileriz ✨\n\nSevgilerimizle,\nBamboo Beauty Lifes 🌿'),
('holiday_mothers','en',E'Hello {ad} 🌸\n\nHappy Mother''s Day 💚\n\nThank you for all your love and care — we wish you a calm and beautiful day ✨\n\nWarm regards,\nBamboo Beauty Lifes 🌿'),
('holiday_mothers','ru',E'Здравствуйте, {ad} 🌸\n\nС Днём матери 💚\n\nСпасибо за вашу любовь и заботу — желаем вам спокойного и прекрасного дня ✨\n\nС теплом,\nBamboo Beauty Lifes 🌿'),
('holiday_ramazan','tr',E'Merhaba {ad} 🌸\n\nRamazan Bayramınız mübarek olsun ✨\n\nSevdiklerinizle birlikte sağlık, huzur ve mutluluk dolu bir bayram geçirmenizi dileriz 💚\n\nSevgilerimizle,\nBamboo Beauty Lifes 🌿'),
('holiday_ramazan','en',E'Hello {ad} 🌸\n\nEid Mubarak ✨\n\nWe wish you a joyful holiday full of health and peace with your loved ones 💚\n\nWarm regards,\nBamboo Beauty Lifes 🌿'),
('holiday_ramazan','ru',E'Здравствуйте, {ad} 🌸\n\nПоздравляем вас с праздником Рамазан-байрам ✨\n\nЖелаем здоровья, мира и радости вам и вашим близким 💚\n\nС теплом,\nBamboo Beauty Lifes 🌿'),
('holiday_kurban','tr',E'Merhaba {ad} 🌸\n\nKurban Bayramınız mübarek olsun ✨\n\nSevdiklerinizle birlikte sağlık, huzur ve mutluluk dolu bir bayram geçirmenizi dileriz 💚\n\nSevgilerimizle,\nBamboo Beauty Lifes 🌿'),
('holiday_kurban','en',E'Hello {ad} 🌸\n\nEid al-Adha Mubarak ✨\n\nWe wish you a joyful holiday full of health and peace with your loved ones 💚\n\nWarm regards,\nBamboo Beauty Lifes 🌿'),
('holiday_kurban','ru',E'Здравствуйте, {ad} 🌸\n\nПоздравляем вас с праздником Курбан-байрам ✨\n\nЖелаем здоровья, мира и радости вам и вашим близким 💚\n\nС теплом,\nBamboo Beauty Lifes 🌿')
on conflict (kind, locale) do nothing;
