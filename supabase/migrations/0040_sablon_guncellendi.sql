-- Adem: "saat değişti" mesajında "Randevunuz yeni bir saate alındı" yerine "Randevunuz güncellendi"
update public.message_templates set body = replace(replace(replace(body,
  'Randevunuz yeni bir saate alındı', 'Randevunuz güncellendi'),
  'Your appointment has been moved to a new time', 'Your appointment has been updated'),
  'Ваша запись перенесена на новое время', 'Ваша запись обновлена')
where kind = 'rescheduled';
