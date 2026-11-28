-- Вокзалд ирэх олон улсын галт тэрэг (УБТЗ-ын албан ёсны PDF хуваарь ubtz.mn/file/14.pdf, 2026-11-29).
-- eticket зөвхөн дотоодын тасалбар зардаг тул эдгээр scripts/scrape-ubtz.mjs-д ордоггүй.
-- Гараг: PDF-ийн «Даваа, Баасан» нь Эрээнээс хөдлөх өдөр гэж үзэж УБ-т ирэх өдрийг (мягмар, бямба) тооцов;
-- №23 Бээжингээс бямба 07:27-д гарч УБ-т ням гарагт ирнэ. №306 Эрхүү (2 долоо хоногт 1 удаа) days_of_week-ээр
-- илэрхийлэгдэхгүй тул оруулаагүй. Дахин ажиллуулахад давхардахгүй (label-аар шалгана).
-- 2026-11-28-нд s-project-prod болон s-project-staging дээр ажиллуулсан.

insert into public.ubzamch_transport_schedules
  (hub_id, transport_type, label, start_time, end_time, days_of_week, crowd_estimate, demand_level, is_estimated, is_active, notes)
select v.* from (values
  ('vokzal', 'train', '№21 Эрээн → УБ',   '10:25', null::text, '{2,6}'::smallint[], 200, 'medium', false, true, 'Олон улсын; Замын-Үүдээр'),
  ('vokzal', 'train', '№33 Хөххот → УБ',  '10:25', null::text, '{2,6}'::smallint[], 200, 'medium', false, true, 'Олон улсын; Эрээнээс №21-тэй хамт'),
  ('vokzal', 'train', '№23 Бээжин → УБ',  '14:35', null::text, '{7}'::smallint[],   250, 'medium', false, true, 'Олон улсын; Бээжингээс бямба гарагт гарна')
) as v(hub_id, transport_type, label, start_time, end_time, days_of_week, crowd_estimate, demand_level, is_estimated, is_active, notes)
where not exists (select 1 from public.ubzamch_transport_schedules s where s.hub_id = 'vokzal' and s.label = v.label);
