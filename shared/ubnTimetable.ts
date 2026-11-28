/**
 * Чингис хаан ОУНБ-ын улирлын ирэх нислэгийн хүснэгтийн (timetable.ulaanbaatar-airport.mn/seasonalflight?d=arr)
 * задлагч. Цэвэр функц — сүлжээ, DOM хэрэглэхгүй; серверт (импортын скрипт) болон тестэд ашиглана.
 *
 * Хүснэгтийн бүтэц (2026-11-28-ны байдлаар):
 *   Аялалын дугаар | Хаанаас | Авиа компани (лого зураг) | Даваа … Ням (буух цаг) | Хүчинтэй хугацаа
 * HTML нь бүрэн зөв биш (илүү `</th>`), тиймээс зөвхөн `<tr>` / `<td>`-ээр задлана.
 * Бүтэц өөрчлөгдвөл алдаа (`ok: false`) буцаана — хагас буруу өгөгдөл импортлохгүй.
 */

export interface SeasonalArrival {
  /** Эх сурвалжид бичигдсэнээр: «MGL138», «KAL197». */
  flightNo: string;
  /** «Франкфурт», «Сөүл/Инчеон». */
  origin: string;
  airline: string;
  /** Логоны код («om», «ke») — авиа компанийг танихын нөөц. */
  logo: string | null;
  /** Гараг бүрийн буух цаг: 1 = Даваа … 7 = Ням. */
  times: { dow: number; time: string }[];
  /** YYYY-MM-DD (хоёулаа багтана). */
  validFrom: string;
  validTo: string;
  domestic: boolean;
}

export type ParseResult = { ok: true; flights: SeasonalArrival[]; skipped: string[] } | { ok: false; error: string };

const WEEKDAYS = ['Даваа', 'Мягмар', 'Лхагва', 'Пүрэв', 'Баасан', 'Бямба', 'Ням'];
const REQUIRED_HEADERS = ['Аялалын', 'Хаанаас', 'Авиа компани', 'Хүчинтэй', ...WEEKDAYS];
const FLIGHT_RE = /^[A-Z0-9]{2,3}\d{1,4}[A-Z]?$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const RANGE_RE = /^(\d{4}-\d{2}-\d{2})\s*-\s*(\d{4}-\d{2}-\d{2})$/;

/** ICAO угтвар → авиа компанийн нэр (жолоочид танил нэрээр). Танихгүй бол угтвар өөрөө харагдана. */
export const AIRLINE_BY_PREFIX: Record<string, string> = {
  MGL: 'МИАТ',
  MML: 'Хүннү Эйр',
  MNG: 'Аэро Монголиа',
  KAL: 'Korean Air',
  AAR: 'Asiana',
  JJA: 'Jeju Air',
  CCA: 'Air China',
  CQH: 'Spring Airlines',
  CUA: 'China United',
  DKH: 'Juneyao Air',
  THY: 'Turkish Airlines',
  IAE: 'IrAero',
  SBI: 'S7 Airlines',
  VSV: 'SCAT',
  VJC: 'VietJet Air',
};

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };

/** Шошго хасаж, entity задалж, зай шахна. */
export function cellText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
      const k = e.toLowerCase();
      if (k in ENTITIES) return ENTITIES[k];
      if (k.startsWith('#x')) return String.fromCodePoint(parseInt(k.slice(2), 16));
      if (k.startsWith('#')) return String.fromCodePoint(Number(k.slice(1)));
      return m;
    })
    .replace(/\s+/g, ' ')
    .trim();
}

export function airlineName(flightNo: string, logo: string | null): string {
  const prefix = /^[A-Z]{2,3}/.exec(flightNo)?.[0] ?? '';
  return AIRLINE_BY_PREFIX[prefix] ?? (prefix || (logo ? logo.toUpperCase() : 'Тодорхойгүй'));
}

/**
 * Хүснэгтийг задлана. Толгой мөр таарахгүй, эсвэл нэг ч зөв мөр олдохгүй бол `ok: false`.
 * Буруу мөрийг (дугаар / цаг / хугацаа таарахгүй) алгасаж, шалтгааныг `skipped`-д бичнэ.
 */
export function parseSeasonalArrivals(html: string, opts: { domestic: boolean }): ParseResult {
  const start = html.indexOf('<table');
  const end = html.indexOf('</table>', start);
  if (start < 0 || end < 0) return { ok: false, error: 'Хүснэгт олдсонгүй' };
  const table = html.slice(start, end);
  const theadEnd = table.indexOf('</thead>');
  if (theadEnd < 0) return { ok: false, error: 'Хүснэгтийн толгой (thead) олдсонгүй' };

  const header = cellText(table.slice(0, theadEnd));
  const missing = REQUIRED_HEADERS.filter((h) => !header.includes(h));
  if (missing.length > 0) return { ok: false, error: `Хүснэгтийн бүтэц өөрчлөгдсөн: «${missing.join('», «')}» багана алга` };
  if (WEEKDAYS.some((d, i) => i > 0 && header.indexOf(d) < header.indexOf(WEEKDAYS[i - 1]))) {
    return { ok: false, error: 'Хүснэгтийн бүтэц өөрчлөгдсөн: гарагийн дараалал өөр' };
  }

  const flights: SeasonalArrival[] = [];
  const skipped: string[] = [];
  const rows = table.slice(theadEnd).match(/<tr[^>]*>[\s\S]*?<\/tr>/gi) ?? [];
  for (const row of rows) {
    const cells = row.match(/<td[^>]*>[\s\S]*?<\/td>/gi) ?? [];
    if (cells.length === 0) continue;
    const text = cells.map(cellText);
    const label = text[0] || '(хоосон мөр)';
    if (cells.length !== 11) {
      skipped.push(`${label}: ${cells.length} нүд (11 байх ёстой)`);
      continue;
    }
    const flightNo = text[0].replace(/\s+/g, '').toUpperCase();
    if (!FLIGHT_RE.test(flightNo)) {
      skipped.push(`${label}: нислэгийн дугаар танигдсангүй`);
      continue;
    }
    const range = RANGE_RE.exec(text[10]);
    if (!range || range[1] > range[2]) {
      skipped.push(`${flightNo}: хүчинтэй хугацаа танигдсангүй («${text[10]}»)`);
      continue;
    }
    const times: SeasonalArrival['times'] = [];
    let badTime = '';
    for (let i = 0; i < 7; i++) {
      const t = text[3 + i];
      if (t === '') continue;
      if (!TIME_RE.test(t)) badTime = t;
      else times.push({ dow: i + 1, time: t });
    }
    if (badTime || times.length === 0) {
      skipped.push(`${flightNo}: ${badTime ? `цаг танигдсангүй («${badTime}»)` : 'нэг ч гарагт цаггүй'}`);
      continue;
    }
    const logo = /logo\/([a-z0-9]+?)(?:_fids)?\.\w+/i.exec(cells[2])?.[1]?.toLowerCase() ?? null;
    flights.push({
      flightNo,
      origin: text[1] || 'Тодорхойгүй',
      airline: airlineName(flightNo, logo),
      logo,
      times,
      validFrom: range[1],
      validTo: range[2],
      domestic: opts.domestic,
    });
  }
  if (flights.length === 0) return { ok: false, error: `Нэг ч зөв мөр олдсонгүй (${skipped.length} алгассан)` };
  return { ok: true, flights, skipped };
}

/** Хуваарийн нэг мөр (`ubzamch_transport_schedules`): нэг нислэг × нэг буух цаг × тэр цагтай гарагууд. */
export interface SeasonalScheduleRow {
  flightNo: string;
  origin: string;
  airline: string;
  startTime: string;
  daysOfWeek: number[];
  validFrom: string;
  validTo: string;
  domestic: boolean;
  crowd: number;
}

/** Тооцоолсон зорчигч (хүснэгтэд суудлын тоо байхгүй): дотоод ~60, олон улсын ~150, МИАТ-ын холын ~230. */
export const CROWD_DOMESTIC = 60;
export const CROWD_INTERNATIONAL = 150;
export const CROWD_LONG_HAUL = 230;
const LONG_HAUL_ORIGINS = ['Франкфурт', 'Истанбул', 'Токио'];

export function estimateCrowd(f: Pick<SeasonalArrival, 'domestic' | 'flightNo' | 'origin'>): number {
  if (f.domestic) return CROWD_DOMESTIC;
  if (f.flightNo.startsWith('MGL') && LONG_HAUL_ORIGINS.some((o) => f.origin.startsWith(o))) return CROWD_LONG_HAUL;
  return CROWD_INTERNATIONAL;
}

/** Гараг бүрийн цагийг нэг цагтай гарагуудаар бүлэглэнэ. Эрэмбэ: цаг, дугаар. */
export function toScheduleRows(flights: SeasonalArrival[]): SeasonalScheduleRow[] {
  const rows: SeasonalScheduleRow[] = [];
  for (const f of flights) {
    const byTime = new Map<string, number[]>();
    for (const { dow, time } of f.times) byTime.set(time, [...(byTime.get(time) ?? []), dow]);
    for (const [startTime, days] of byTime) {
      rows.push({
        flightNo: f.flightNo,
        origin: f.origin,
        airline: f.airline,
        startTime,
        daysOfWeek: [...days].sort((a, b) => a - b),
        validFrom: f.validFrom,
        validTo: f.validTo,
        domestic: f.domestic,
        crowd: estimateCrowd(f),
      });
    }
  }
  return rows.sort((a, b) => a.startTime.localeCompare(b.startTime) || a.flightNo.localeCompare(b.flightNo) || a.validFrom.localeCompare(b.validFrom));
}
