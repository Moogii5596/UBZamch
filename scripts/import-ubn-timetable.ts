/**
 * Чингис хаан ОУНБ-ын улирлын ирэх нислэгийн хүснэгтийг (Layer A) НЭГ УДАА импортлох скрипт.
 * Сүлжээнд хандахгүй — урьдчилан татаж хадгалсан HTML-ээс уншина (tests/fixtures/ubn/).
 *
 * Ажиллуулах:
 *   node --experimental-strip-types --import ./scripts/ts-resolve.mjs scripts/import-ubn-timetable.ts \
 *     tests/fixtures/ubn/seasonal-arr-intl-2026-11-28.html tests/fixtures/ubn/seasonal-arr-dom-2026-11-28.html
 *
 * Гаралт (хоёуланг нь commit хийнэ):
 *   supabase/migrations/0020_ubzamch_ubn_seasonal_arrivals.sql — шинэ багана, 3 тооцоолсон давалгааг идэвхгүй
 *     болгох UPDATE, бодит нислэгүүдийн INSERT (DELETE байхгүй, дахин ажиллуулахад давхардахгүй).
 *   shared/data/ubnSeasonalArrivals.ts — Supabase хүрэхгүй үеийн офлайн хуулбар.
 * Дараагийн улирал: шинэ HTML татаж, шинэ дугаартай migration болгож гаргана.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { parseSeasonalArrivals, toScheduleRows, type SeasonalArrival, type SeasonalScheduleRow } from '../shared/ubnTimetable.ts';

const [intlPath, domPath] = process.argv.slice(2);
if (!intlPath || !domPath) {
  console.error('Хэрэглээ: import-ubn-timetable.ts <олон улсын HTML> <дотоодын HTML>');
  process.exit(1);
}

function load(path: string, domestic: boolean): SeasonalArrival[] {
  const r = parseSeasonalArrivals(readFileSync(path, 'utf8'), { domestic });
  if (!r.ok) throw new Error(`${path}: ${r.error}`);
  for (const s of r.skipped) console.warn(`алгассан · ${path}: ${s}`);
  return r.flights;
}

const rows = toScheduleRows([...load(intlPath, false), ...load(domPath, true)]);
const q = (s: string) => `'${s.replace(/'/g, "''")}'`;
const label = (r: SeasonalScheduleRow) => `${r.flightNo} · ${r.origin}`.slice(0, 120);
const NOTE = 'Улирлын хуваарь · Чингис хаан ОУНБ';
const OLD_WAVES = ['Оройн олон улсын нислэгүүд (Сөүл / Токио)', 'Шөнийн олон улсын буулт (Сөүл / Бээжин)', 'Шөнө дундын олон улсын буулт'];
const seasonFrom = rows.reduce((m, r) => (r.validFrom < m ? r.validFrom : m), rows[0].validFrom);
const seasonTo = rows.reduce((m, r) => (r.validTo > m ? r.validTo : m), rows[0].validTo);

const values = rows
  .map(
    (r) =>
      `  (${q(label(r))}, ${q(r.startTime)}, '{${r.daysOfWeek.join(',')}}'::smallint[], ${r.crowd}, ${q(r.domestic ? 'medium' : 'high')}, ` +
      `${q(r.validFrom)}::date, ${q(r.validTo)}::date, ${q(r.flightNo)}, ${q(r.origin)}, ${q(r.airline)}, ${r.domestic})`,
  )
  .join(',\n');

const sql = `-- TaxiUrtuu: Чингис хаан ОУНБ-ын улирлын ирэх нислэг (Layer A, ${seasonFrom} – ${seasonTo}).
-- scripts/import-ubn-timetable.ts-ээр timetable.ulaanbaatar-airport.mn/seasonalflight?d=arr (олон улсын + дотоод)
-- хүснэгтээс үүсгэсэн. Гараар засахгүй. Зөвхөн CREATE / ALTER / INSERT / UPDATE — DELETE байхгүй.
--  1) Нислэгийн багана: valid_from / valid_to (хоёулаа багтана), flight_no, origin, airline, is_domestic, source.
--  2) 0012-ын 3 тооцоолсон давалгааг идэвхгүй болгоно (устгахгүй).
--  3) ${rows.length} мөр: нэг нислэг × нэг буух цаг × тэр цагтай гарагууд. Хүний тоо тооцоолол (хүснэгтэд суудал алга).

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
   and label in (${OLD_WAVES.map(q).join(', ')});

insert into public.ubzamch_transport_schedules
  (hub_id, transport_type, label, start_time, end_time, days_of_week, crowd_estimate, demand_level, is_estimated,
   is_active, notes, valid_from, valid_to, flight_no, origin, airline, is_domestic, source)
select 'airport', 'flight', v.label, v.start_time, null, v.days, v.crowd, v.demand, false,
       true, ${q(NOTE)}, v.valid_from, v.valid_to, v.flight_no, v.origin, v.airline, v.is_domestic, 'ubn_seasonal'
  from (values
${values}
  ) as v(label, start_time, days, crowd, demand, valid_from, valid_to, flight_no, origin, airline, is_domestic)
 where not exists (
   select 1 from public.ubzamch_transport_schedules t
    where t.source = 'ubn_seasonal' and t.flight_no = v.flight_no and t.start_time = v.start_time
      and t.valid_from = v.valid_from and t.days_of_week = v.days
 );

notify pgrst, 'reload schema';
`;

writeFileSync('supabase/migrations/0020_ubzamch_ubn_seasonal_arrivals.sql', sql);

const ts = `/**
 * Чингис хаан ОУНБ-ын улирлын ирэх нислэг (${seasonFrom} – ${seasonTo}) — migration 0020-ын офлайн хуулбар.
 * scripts/import-ubn-timetable.ts үүсгэсэн; гараар засахгүй.
 */
import type { SeasonalScheduleRow } from '../ubnTimetable.js';

export const UBN_SEASON = { from: ${JSON.stringify(seasonFrom)}, to: ${JSON.stringify(seasonTo)} } as const;

export const UBN_SEASONAL_ARRIVALS: SeasonalScheduleRow[] = ${JSON.stringify(rows, null, 2)};
`;
mkdirSync('shared/data', { recursive: true });
writeFileSync('shared/data/ubnSeasonalArrivals.ts', ts);
console.log(`${rows.length} мөр · ${seasonFrom} – ${seasonTo} · migration 0020 + shared/data/ubnSeasonalArrivals.ts`);
