-- Noel (25 Aralık, İngilizce konuşan müşteriler) ve Ortodoks Noeli (7 Ocak, Rusça konuşan müşteriler) tebrikleri
insert into public.message_templates (kind, locale, body) values
('holiday_christmas','en',E'Hello {ad} 🌸\n\nMerry Christmas 🎄✨\n\nWishing you a warm and peaceful Christmas surrounded by your loved ones. Thank you for being part of the Bamboo family 💚\n\nWarm regards,\nBamboo Beauty Lifes 🌿'),
('holiday_christmas','tr',E'Merhaba {ad} 🌸\n\nMutlu Noeller 🎄✨\n\nSevdiklerinizle birlikte sıcacık ve huzurlu bir Noel geçirmenizi dileriz. Bamboo ailesinin bir parçası olduğunuz için teşekkür ederiz 💚\n\nSevgilerimizle,\nBamboo Beauty Lifes 🌿'),
('holiday_christmas','ru',E'Здравствуйте, {ad} 🌸\n\nС Рождеством 🎄✨\n\nЖелаем вам тёплого и спокойного Рождества в кругу близких. Спасибо, что вы с нами 💚\n\nС теплом,\nBamboo Beauty Lifes 🌿'),
('holiday_orthodox','ru',E'Здравствуйте, {ad} 🌸\n\nС Рождеством Христовым 🎄✨\n\nЖелаем вам тепла, света и радости в кругу близких. Спасибо, что вы с нами 💚\n\nС теплом,\nBamboo Beauty Lifes 🌿'),
('holiday_orthodox','en',E'Hello {ad} 🌸\n\nMerry Orthodox Christmas 🎄✨\n\nWishing you warmth, light and joy with your loved ones. Thank you for being with us 💚\n\nWarm regards,\nBamboo Beauty Lifes 🌿'),
('holiday_orthodox','tr',E'Merhaba {ad} 🌸\n\nNoeliniz kutlu olsun 🎄✨\n\nSevdiklerinizle birlikte sıcaklık, ışık ve mutluluk dolu bir bayram dileriz. Bizimle olduğunuz için teşekkür ederiz 💚\n\nSevgilerimizle,\nBamboo Beauty Lifes 🌿')
on conflict (kind, locale) do nothing;
