-- Uzmanın meslek deneyimi (yıl): online randevuda adının altında görünür. "23" → 23 yıllık deneyim, "10+" → 10+ yıllık deneyim
alter table public.staff add column if not exists experience text not null default '';
alter table public.staff drop constraint if exists staff_experience_check;
alter table public.staff add constraint staff_experience_check check (experience ~ '^([0-9]{1,2}\+?)?$');
-- Adem'in söylediği değerler (27.12.2026); kesin yıllar personel kartından düzeltilir
update public.staff set experience = case full_name when 'Adem Bilmez' then '23' when 'Maryna Bilmez' then '22' else '10+' end
where is_active and online_bookable and experience = '';
notify pgrst, 'reload schema';
