-- Adem: satır başındaki "•" yerine "✨"; maddeli şablonlarda başlık sonundaki ✨ kaldırılır,
-- maddesiz şablonlarda satır sonundaki ✨ satırın başına alınır. Canlıda 22.12.2026'da uygulandı.
update public.message_templates set body = regexp_replace(regexp_replace(body, '(^|\n)• ', '\1✨ ', 'g'), ' ✨(\n)', '\1', 'g') where body like '%• %';
update public.message_templates set body = regexp_replace(body, '(^|\n)([^\n]*[^ \n]) ✨(\n|$)', '\1✨ \2\3', 'g') where body ~ ' ✨(\n|$)';
