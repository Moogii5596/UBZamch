-- TaxiUrtuu: Чингис хаан ОУНБ-ын улирлын ирэх нислэг (Layer A, 2026-10-25 – 2027-03-27).
-- scripts/import-ubn-timetable.ts-ээр timetable.ulaanbaatar-airport.mn/seasonalflight?d=arr (олон улсын + дотоод)
-- хүснэгтээс үүсгэсэн. Гараар засахгүй. Зөвхөн CREATE / ALTER / INSERT / UPDATE — DELETE байхгүй.
--  1) Нислэгийн багана: valid_from / valid_to (хоёулаа багтана), flight_no, origin, airline, is_domestic, source.
--  2) 0012-ын 3 тооцоолсон давалгааг идэвхгүй болгоно (устгахгүй).
--  3) 79 мөр: нэг нислэг × нэг буух цаг × тэр цагтай гарагууд. Хүний тоо тооцоолол (хүснэгтэд суудал алга).

alter table public.ubzamch_transport_schedules
  add column if not exists valid_from date,
  add column if not exists valid_to date,
  add column if not exists flight_no text check (flight_no is null or flight_no ~ '^[A-Z0-9]{2,3}[0-9]{1,4}[A-Z]?$'),
  add column if not exists origin text check (origin is null or char_length(origin) <= 80),
  add column if not exists airline text check (airline is null or char_length(airline) <= 60),
  add column if not exists is_domestic boolean not null default false,
  add column if not exists source text check (source is null or source in ('ubn_seasonal'));

alter table public.ubzamch_transport_schedules
  add constraint ubzamch_transport_schedules_valid_range_check
    check (valid_from is null or valid_to is null or valid_from <= valid_to);

-- Админы жагсаалтад шинэ талбарууд харагдана.
create or replace function public.ubzamch_transport_json(s public.ubzamch_transport_schedules)
returns jsonb language sql immutable set search_path = ''
as $$
  select jsonb_build_object(
    'id', s.id, 'hub_id', s.hub_id, 'transport_type', s.transport_type, 'label', s.label,
    'start_time', s.start_time, 'end_time', s.end_time, 'days_of_week', s.days_of_week,
    'crowd_estimate', s.crowd_estimate, 'demand_level', s.demand_level,
    'is_estimated', s.is_estimated, 'is_active', s.is_active, 'notes', s.notes, 'updated_at', s.updated_at,
    'valid_from', s.valid_from, 'valid_to', s.valid_to, 'flight_no', s.flight_no, 'origin', s.origin,
    'airline', s.airline, 'is_domestic', s.is_domestic, 'source', s.source
  );
$$;

-- Data API: шинэ баганыг төгсгөлд нэмнэ (хуучин клиент хэвээр ажиллана).
create or replace view ubzamch_api.ubzamch_transport_schedules with (security_invoker = true) as
  select id, hub_id, transport_type, label, start_time, end_time, days_of_week, crowd_estimate,
         demand_level, is_estimated, is_active, notes, updated_at,
         valid_from, valid_to, flight_no, origin, airline, is_domestic, source
    from public.ubzamch_transport_schedules;
revoke all on ubzamch_api.ubzamch_transport_schedules from anon, authenticated;
grant select on ubzamch_api.ubzamch_transport_schedules to anon, authenticated;

update public.ubzamch_transport_schedules
   set is_active = false,
       notes = 'Бодит улирлын хуваариар солигдсон (0020)',
       updated_at = now()
 where hub_id = 'airport'
   and source is null
   and is_estimated
   and label in ('Оройн олон улсын нислэгүүд (Сөүл / Токио)', 'Шөнийн олон улсын буулт (Сөүл / Бээжин)', 'Шөнө дундын олон улсын буулт');

insert into public.ubzamch_transport_schedules
  (hub_id, transport_type, label, start_time, end_time, days_of_week, crowd_estimate, demand_level, is_estimated,
   is_active, notes, valid_from, valid_to, flight_no, origin, airline, is_domestic, source)
select 'airport', 'flight', v.label, v.start_time, null, v.days, v.crowd, v.demand, false,
       true, 'Улирлын хуваарь · Чингис хаан ОУНБ', v.valid_from, v.valid_to, v.flight_no, v.origin, v.airline, v.is_domestic, 'ubn_seasonal'
  from (values
  ('IAE230 · Эрхүү', '00:20', '{2}'::smallint[], 150, 'high', '2026-10-26'::date, '2027-03-23'::date, 'IAE230', 'Эрхүү', 'IrAero', false),
  ('DKH1527 · Санья/Хайнань', '01:00', '{3}'::smallint[], 150, 'high', '2026-10-25'::date, '2027-03-27'::date, 'DKH1527', 'Санья/Хайнань', 'Juneyao Air', false),
  ('IAE230 · Эрхүү', '01:00', '{4,6}'::smallint[], 150, 'high', '2026-10-25'::date, '2027-03-27'::date, 'IAE230', 'Эрхүү', 'IrAero', false),
  ('MGL2972 · ХонгКонг', '01:10', '{2,4,7}'::smallint[], 150, 'high', '2026-10-26'::date, '2027-03-26'::date, 'MGL2972', 'ХонгКонг', 'МИАТ', false),
  ('MGL706 · Пукет', '01:15', '{1,3,5}'::smallint[], 150, 'high', '2026-12-01'::date, '2027-03-07'::date, 'MGL706', 'Пукет', 'МИАТ', false),
  ('SBI6341 · Эрхүү', '01:20', '{2,5}'::smallint[], 150, 'high', '2026-12-14'::date, '2027-03-26'::date, 'SBI6341', 'Эрхүү', 'S7 Airlines', false),
  ('MML816 · Санья/Хайнань', '02:05', '{5}'::smallint[], 150, 'high', '2026-11-04'::date, '2027-03-27'::date, 'MML816', 'Санья/Хайнань', 'Хүннү Эйр', false),
  ('MGL504 · Токио/Нарита', '02:35', '{7}'::smallint[], 230, 'high', '2026-10-31'::date, '2027-03-27'::date, 'MGL504', 'Токио/Нарита', 'МИАТ', false),
  ('MGL308 · Сөүл/Инчеон', '02:40', '{1,3,6,7}'::smallint[], 150, 'high', '2026-10-25'::date, '2027-03-27'::date, 'MGL308', 'Сөүл/Инчеон', 'МИАТ', false),
  ('MGL1724 · Сингапур/Чанги', '02:55', '{3,7}'::smallint[], 150, 'high', '2026-12-15'::date, '2027-02-13'::date, 'MGL1724', 'Сингапур/Чанги', 'МИАТ', false),
  ('MGL258 · Хөх хот', '03:15', '{1,4,6}'::smallint[], 150, 'high', '2026-10-25'::date, '2027-03-27'::date, 'MGL258', 'Хөх хот', 'МИАТ', false),
  ('VSV813 · Астана', '03:45', '{6}'::smallint[], 150, 'high', '2026-10-31'::date, '2027-03-27'::date, 'VSV813', 'Астана', 'SCAT', false),
  ('MGL138 · Франкфурт', '04:45', '{2,4,6}'::smallint[], 230, 'high', '2026-10-25'::date, '2027-03-26'::date, 'MGL138', 'Франкфурт', 'МИАТ', false),
  ('MGL138 · Франкфурт', '04:45', '{1}'::smallint[], 230, 'high', '2026-12-20'::date, '2027-02-14'::date, 'MGL138', 'Франкфурт', 'МИАТ', false),
  ('VSV813 · Астана', '05:05', '{3}'::smallint[], 150, 'high', '2026-10-28'::date, '2027-03-24'::date, 'VSV813', 'Астана', 'SCAT', false),
  ('MGL272 · Бээжин/Капитал', '05:20', '{2,4,6}'::smallint[], 150, 'high', '2026-10-26'::date, '2027-03-27'::date, 'MGL272', 'Бээжин/Капитал', 'МИАТ', false),
  ('MGL162 · Истанбул', '05:30', '{1,5}'::smallint[], 230, 'high', '2026-10-25'::date, '2027-03-25'::date, 'MGL162', 'Истанбул', 'МИАТ', false),
  ('MML802 · Бээжин/Дашин', '05:35', '{1,2,4,6}'::smallint[], 150, 'high', '2026-10-25'::date, '2026-11-30'::date, 'MML802', 'Бээжин/Дашин', 'Хүннү Эйр', false),
  ('THY236 · Истанбул', '07:25', '{2,4,6}'::smallint[], 150, 'high', '2026-10-26'::date, '2027-03-27'::date, 'THY236', 'Истанбул', 'Turkish Airlines', false),
  ('VJC5056 · Хо Ши Мин', '07:30', '{7}'::smallint[], 150, 'high', '2026-12-20'::date, '2027-01-17'::date, 'VJC5056', 'Хо Ши Мин', 'VietJet Air', false),
  ('MML812 · Хайкоу/Хайнань', '09:10', '{3}'::smallint[], 150, 'high', '2026-10-25'::date, '2027-03-27'::date, 'MML812', 'Хайкоу/Хайнань', 'Хүннү Эйр', false),
  ('MML818 · Санья/Хайнань', '09:10', '{7}'::smallint[], 150, 'high', '2026-10-25'::date, '2027-03-27'::date, 'MML818', 'Санья/Хайнань', 'Хүннү Эйр', false),
  ('MML212 · Ханбумбат', '10:00', '{2}'::smallint[], 60, 'medium', '2026-10-25'::date, '2027-03-27'::date, 'MML212', 'Ханбумбат', 'Хүннү Эйр', true),
  ('KAL2043 · Сөүл/Инчеон', '10:25', '{1,3,4,5,6,7}'::smallint[], 150, 'high', '2026-10-25'::date, '2026-12-16'::date, 'KAL2043', 'Сөүл/Инчеон', 'Korean Air', false),
  ('KAL2043 · Сөүл/Инчеон', '10:25', '{1,2,3,4,5,6,7}'::smallint[], 150, 'high', '2026-12-17'::date, '2027-03-27'::date, 'KAL2043', 'Сөүл/Инчеон', 'Korean Air', false),
  ('MGL082 · Мөрөн', '10:35', '{4,7}'::smallint[], 60, 'medium', '2026-10-25'::date, '2027-03-25'::date, 'MGL082', 'Мөрөн', 'МИАТ', true),
  ('CCA901 · Бээжин/Капитал', '10:40', '{1,2,3,4,5,6,7}'::smallint[], 150, 'high', '2026-10-25'::date, '2027-03-27'::date, 'CCA901', 'Бээжин/Капитал', 'Air China', false),
  ('MML212 · Ханбумбат', '10:50', '{4}'::smallint[], 60, 'medium', '2026-10-25'::date, '2027-03-27'::date, 'MML212', 'Ханбумбат', 'Хүннү Эйр', true),
  ('MML212 · Ханбумбат', '11:00', '{1}'::smallint[], 60, 'medium', '2026-10-25'::date, '2027-03-27'::date, 'MML212', 'Ханбумбат', 'Хүннү Эйр', true),
  ('MML212 · Ханбумбат', '11:00', '{5}'::smallint[], 60, 'medium', '2026-10-25'::date, '2027-03-27'::date, 'MML212', 'Ханбумбат', 'Хүннү Эйр', true),
  ('MNG802 · Хөх хот', '11:00', '{1}'::smallint[], 150, 'high', '2026-10-26'::date, '2027-03-24'::date, 'MNG802', 'Хөх хот', 'Аэро Монголиа', false),
  ('MNG802 · Хөх хот', '11:00', '{6}'::smallint[], 150, 'high', '2026-10-31'::date, '2027-03-27'::date, 'MNG802', 'Хөх хот', 'Аэро Монголиа', false),
  ('CCA757 · Хөх хот', '12:00', '{1,2,3,4,5,6,7}'::smallint[], 150, 'high', '2026-10-25'::date, '2027-03-27'::date, 'CCA757', 'Хөх хот', 'Air China', false),
  ('CQH6519 · Шанхай/Пудон', '12:00', '{2,4,6}'::smallint[], 150, 'high', '2026-10-25'::date, '2027-03-27'::date, 'CQH6519', 'Шанхай/Пудон', 'Spring Airlines', false),
  ('MML862 · Эрээн', '12:20', '{1,2,3,4,5,6,7}'::smallint[], 150, 'high', '2026-10-25'::date, '2027-03-27'::date, 'MML862', 'Эрээн', 'Хүннү Эйр', false),
  ('FOM7114 · Чойбалсан', '12:30', '{3,6}'::smallint[], 60, 'medium', '2026-10-26'::date, '2027-03-27'::date, 'FOM7114', 'Чойбалсан', 'FOM', true),
  ('FOM7118 · Мөрөн', '12:30', '{1}'::smallint[], 60, 'medium', '2026-10-26'::date, '2027-03-27'::date, 'FOM7118', 'Мөрөн', 'FOM', true),
  ('MGL032 · Ховд', '12:35', '{2,5}'::smallint[], 60, 'medium', '2026-10-27'::date, '2027-03-26'::date, 'MGL032', 'Ховд', 'МИАТ', true),
  ('MGL068 · Өлгий', '12:50', '{3,6}'::smallint[], 60, 'medium', '2026-10-28'::date, '2027-03-27'::date, 'MGL068', 'Өлгий', 'МИАТ', true),
  ('MGL224 · Бээжин/Капитал', '13:10', '{4}'::smallint[], 150, 'high', '2026-10-29'::date, '2027-03-25'::date, 'MGL224', 'Бээжин/Капитал', 'МИАТ', false),
  ('MGL224 · Бээжин/Капитал', '13:50', '{1,3,6}'::smallint[], 150, 'high', '2026-10-26'::date, '2027-03-27'::date, 'MGL224', 'Бээжин/Капитал', 'МИАТ', false),
  ('JJA5203 · Сөүл/Инчеон', '14:15', '{2,4,7}'::smallint[], 150, 'high', '2026-10-25'::date, '2027-03-27'::date, 'JJA5203', 'Сөүл/Инчеон', 'Jeju Air', false),
  ('CUA807 · Ордос', '15:00', '{2,4,6}'::smallint[], 150, 'high', '2026-10-25'::date, '2027-03-27'::date, 'CUA807', 'Ордос', 'China United', false),
  ('CCA955 · Бээжин/Капитал', '15:05', '{1,3,5,7}'::smallint[], 150, 'high', '2026-10-25'::date, '2027-03-27'::date, 'CCA955', 'Бээжин/Капитал', 'Air China', false),
  ('CCA955 · Бээжин/Капитал', '15:05', '{2,4,6}'::smallint[], 150, 'high', '2026-12-15'::date, '2027-01-30'::date, 'CCA955', 'Бээжин/Капитал', 'Air China', false),
  ('FOM7116 · Даланзадгад', '16:00', '{7}'::smallint[], 60, 'medium', '2026-10-26'::date, '2027-03-21'::date, 'FOM7116', 'Даланзадгад', 'FOM', true),
  ('MGL302 · Сөүл/Инчеон', '16:05', '{1,2,3,4,5,6,7}'::smallint[], 150, 'high', '2026-10-25'::date, '2027-03-27'::date, 'MGL302', 'Сөүл/Инчеон', 'МИАТ', false),
  ('MML302 · Шинэ Дели', '16:05', '{1}'::smallint[], 150, 'high', '2026-10-26'::date, '2027-03-27'::date, 'MML302', 'Шинэ Дели', 'Хүннү Эйр', false),
  ('FOM7116 · Даланзадгад', '16:30', '{3}'::smallint[], 60, 'medium', '2026-10-26'::date, '2027-03-27'::date, 'FOM7116', 'Даланзадгад', 'FOM', true),
  ('MGL032 · Ховд', '16:30', '{7}'::smallint[], 60, 'medium', '2026-10-25'::date, '2027-03-21'::date, 'MGL032', 'Ховд', 'МИАТ', true),
  ('IAE232 · Эрхүү', '16:40', '{7}'::smallint[], 150, 'high', '2026-10-25'::date, '2027-03-21'::date, 'IAE232', 'Эрхүү', 'IrAero', false),
  ('VJC5360 · На Транг', '17:00', '{2,5}'::smallint[], 150, 'high', '2026-12-18'::date, '2027-02-12'::date, 'VJC5360', 'На Транг', 'VietJet Air', false),
  ('VJC5360 · На Транг', '17:00', '{1}'::smallint[], 150, 'high', '2026-12-21'::date, '2027-01-25'::date, 'VJC5360', 'На Транг', 'VietJet Air', false),
  ('MGL042 · Алтай', '17:20', '{2,6}'::smallint[], 60, 'medium', '2026-11-07'::date, '2027-03-27'::date, 'MGL042', 'Алтай', 'МИАТ', true),
  ('MGL062 · Улаангом', '17:20', '{1,4}'::smallint[], 60, 'medium', '2026-10-26'::date, '2027-03-25'::date, 'MGL062', 'Улаангом', 'МИАТ', true),
  ('VJC5570 · Фукуок', '17:30', '{2}'::smallint[], 150, 'high', '2026-12-15'::date, '2027-02-09'::date, 'VJC5570', 'Фукуок', 'VietJet Air', false),
  ('MGL298 · ХонгКонг', '17:40', '{1,2,3,4,5,6,7}'::smallint[], 150, 'high', '2026-10-25'::date, '2027-03-27'::date, 'MGL298', 'ХонгКонг', 'МИАТ', false),
  ('MML852 · Хайлаар/Хөлөнбуйр', '17:40', '{1,5}'::smallint[], 150, 'high', '2026-10-25'::date, '2027-03-27'::date, 'MML852', 'Хайлаар/Хөлөнбуйр', 'Хүннү Эйр', false),
  ('MML882 · Манжуур', '17:40', '{3,6}'::smallint[], 150, 'high', '2026-10-25'::date, '2027-03-27'::date, 'MML882', 'Манжуур', 'Хүннү Эйр', false),
  ('MML412 · Алматы', '19:35', '{7}'::smallint[], 150, 'high', '2026-10-25'::date, '2027-03-27'::date, 'MML412', 'Алматы', 'Хүннү Эйр', false),
  ('MNG602 · Сөүл/Инчеон', '20:00', '{1}'::smallint[], 150, 'high', '2026-10-26'::date, '2027-03-22'::date, 'MNG602', 'Сөүл/Инчеон', 'Аэро Монголиа', false),
  ('MNG602 · Сөүл/Инчеон', '20:00', '{3,6}'::smallint[], 150, 'high', '2026-10-28'::date, '2027-03-27'::date, 'MNG602', 'Сөүл/Инчеон', 'Аэро Монголиа', false),
  ('MNG602 · Сөүл/Инчеон', '20:00', '{4}'::smallint[], 150, 'high', '2026-12-17'::date, '2027-03-25'::date, 'MNG602', 'Сөүл/Инчеон', 'Аэро Монголиа', false),
  ('MNG902 · Токио/Нарита', '20:30', '{2,5}'::smallint[], 150, 'high', '2026-10-25'::date, '2026-12-13'::date, 'MNG902', 'Токио/Нарита', 'Аэро Монголиа', false),
  ('MNG902 · Токио/Нарита', '20:30', '{4}'::smallint[], 150, 'high', '2026-12-17'::date, '2027-01-28'::date, 'MNG902', 'Токио/Нарита', 'Аэро Монголиа', false),
  ('MNG902 · Токио/Нарита', '20:30', '{4}'::smallint[], 150, 'high', '2027-03-04'::date, '2027-03-25'::date, 'MNG902', 'Токио/Нарита', 'Аэро Монголиа', false),
  ('MGL092 · Даланзадгад', '20:35', '{5,7}'::smallint[], 60, 'medium', '2026-10-25'::date, '2027-03-26'::date, 'MGL092', 'Даланзадгад', 'МИАТ', true),
  ('MGL502 · Токио/Нарита', '20:35', '{1,2,3,4,5,6,7}'::smallint[], 230, 'high', '2026-10-25'::date, '2027-03-27'::date, 'MGL502', 'Токио/Нарита', 'МИАТ', false),
  ('MML412 · Алматы', '20:55', '{2,4}'::smallint[], 150, 'high', '2026-10-25'::date, '2027-03-27'::date, 'MML412', 'Алматы', 'Хүннү Эйр', false),
  ('MML214 · Ханбумбат', '21:10', '{5}'::smallint[], 60, 'medium', '2026-10-25'::date, '2027-03-27'::date, 'MML214', 'Ханбумбат', 'Хүннү Эйр', true),
  ('MGL702 · Бангкок', '21:55', '{3,6}'::smallint[], 150, 'high', '2026-11-14'::date, '2027-03-27'::date, 'MGL702', 'Бангкок', 'МИАТ', false),
  ('MGL702 · Бангкок', '21:55', '{1}'::smallint[], 150, 'high', '2026-11-16'::date, '2027-02-22'::date, 'MGL702', 'Бангкок', 'МИАТ', false),
  ('MML212 · Ханбумбат', '22:40', '{3}'::smallint[], 60, 'medium', '2026-10-25'::date, '2027-03-27'::date, 'MML212', 'Ханбумбат', 'Хүннү Эйр', true),
  ('MML212 · Ханбумбат', '22:40', '{7}'::smallint[], 60, 'medium', '2026-10-25'::date, '2027-03-27'::date, 'MML212', 'Ханбумбат', 'Хүннү Эйр', true),
  ('MML214 · Ханбумбат', '22:40', '{1}'::smallint[], 60, 'medium', '2026-10-25'::date, '2027-03-27'::date, 'MML214', 'Ханбумбат', 'Хүннү Эйр', true),
  ('AAR567 · Сөүл/Инчеон', '23:05', '{1,3,6}'::smallint[], 150, 'high', '2026-10-26'::date, '2026-12-16'::date, 'AAR567', 'Сөүл/Инчеон', 'Asiana', false),
  ('KAL2045 · Сөүл/Инчеон', '23:05', '{1,6}'::smallint[], 150, 'high', '2026-12-17'::date, '2027-03-27'::date, 'KAL2045', 'Сөүл/Инчеон', 'Korean Air', false),
  ('MGL224 · Бээжин/Капитал', '23:05', '{2,5,7}'::smallint[], 150, 'high', '2026-10-25'::date, '2027-03-26'::date, 'MGL224', 'Бээжин/Капитал', 'МИАТ', false),
  ('MML216 · Ханбумбат', '23:10', '{5}'::smallint[], 60, 'medium', '2026-10-25'::date, '2027-03-27'::date, 'MML216', 'Ханбумбат', 'Хүннү Эйр', true)
  ) as v(label, start_time, days, crowd, demand, valid_from, valid_to, flight_no, origin, airline, is_domestic)
 where not exists (
   select 1 from public.ubzamch_transport_schedules t
    where t.source = 'ubn_seasonal' and t.flight_no = v.flight_no and t.start_time = v.start_time
      and t.valid_from = v.valid_from and t.days_of_week = v.days
 );

notify pgrst, 'reload schema';
