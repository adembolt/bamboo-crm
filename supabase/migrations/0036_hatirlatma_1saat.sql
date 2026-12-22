-- Hatırlatmalar: 1 gün önce + 1 saat önce (DIKIDI ile aynı)
alter table public.visits alter column remind_offsets set default '{1440,60}'::integer[];
-- İleri tarihli, onaylı ve yalnız "1 gün önce" seçili randevulara "1 saat önce" de eklenir
update public.visits v set remind_offsets = '{1440,60}'
where v.remind_offsets = '{1440}' and v.status = 'confirmed' and v.visit_date >= current_date;
