-- Вокзалын гараар оруулсан таамаг ирэлтүүдийг (06:15, 07:25, 08:30, 19:40) УБТЗ eticket-ээс татсан
-- бодит хуваариар солино (scripts/scrape-ubtz.mjs → scripts/ubtz-report.md, 2026-11-29).
-- Таван галт тэрэг бүгд өдөр бүр явдаг; №264 ба №311 Дарханд нийлж 06:15-д хамт ирнэ.
-- shared/transportHubs.ts → DEFAULT_VOKZAL_TRAINS-тэй ижил.
--
-- 0011-ийн delete RPC-ээс хамаарахгүйгээр шууд SQL-ээр устгаж, дахин оруулна.
-- АНХААР: hub_id = 'vokzal'-ийн БҮХ мөр устна (/admin-аас гараар засварласан мөр ч гэсэн).
-- Supabase SQL editor-т гараар ажиллуулна. Дахин ажиллуулахад ижил үр дүн өгнө.
-- 2026-11-28-нд s-project-prod болон s-project-staging дээр ажиллуулсан (вокзалын 4 таамаг мөр → 5 бодит мөр).

begin;

delete from public.ubzamch_transport_schedules where hub_id = 'vokzal';

insert into public.ubzamch_transport_schedules
  (hub_id, transport_type, label, start_time, end_time, days_of_week, crowd_estimate, demand_level, is_estimated, is_active, notes)
values
  ('vokzal', 'train', '№264 Сүхбаатар → УБ', '06:15', null, '{1,2,3,4,5,6,7}', 300, 'high',   false, true, 'Дарханаар; №311-тэй нийлж ирнэ'),
  ('vokzal', 'train', '№311 Эрдэнэт → УБ',   '06:15', null, '{1,2,3,4,5,6,7}', 300, 'high',   false, true, 'Дарханаар; №264-тэй нийлж ирнэ'),
  ('vokzal', 'train', '№285 Сайншанд → УБ',  '07:05', null, '{1,2,3,4,5,6,7}', 250, 'medium', false, true, 'Чойр, Баянаар'),
  ('vokzal', 'train', '№275 Замын-Үүд → УБ', '09:20', null, '{1,2,3,4,5,6,7}', 450, 'high',   false, true, 'Сайншанд, Чойроор'),
  ('vokzal', 'train', '№272 Сүхбаатар → УБ', '15:20', null, '{1,2,3,4,5,6,7}', 350, 'medium', false, true, 'Дарханаар, өдрийн галт тэрэг');

commit;
