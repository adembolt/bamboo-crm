-- Sohbet listesinde son giden mesajın iletildi/okundu işareti (son sütun olarak eklenir)
create or replace view public.wa_chat_list with (security_invoker = on) as
select distinct on (m.phone)
  m.phone, m.body as last_body, m.kind as last_kind, m.from_me as last_from_me, m.ts as last_ts,
  coalesce(m.customer_id, (select c.id from public.customers c where c.phone = m.phone order by c.created_at limit 1)) as customer_id,
  (select x.push_name from public.wa_messages x where x.phone = m.phone and not x.from_me and x.push_name is not null order by x.ts desc limit 1) as push_name,
  (select count(*) from public.wa_messages u where u.phone = m.phone and not u.from_me
     and u.ts > coalesce((select r.read_at from public.wa_chat_reads r where r.phone = m.phone), '-infinity'))::int as unread,
  m.ack as last_ack
from public.wa_messages m
order by m.phone, m.ts desc;
