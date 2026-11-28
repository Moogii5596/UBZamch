/**
 * ticket.mn-ийн нийтийн `GET /v1/upcoming_v3/` хариуг `ubzamch_events`-ийн мөрүүд болгоно.
 *
 * Хариуны бүтэц (сайтын өөрийн frontend-ийн нийлүүлэлттэй ижил):
 *   events[]      — эвент (id, name, duration, duration_by, category …)
 *   eventdates[]  — үзвэрийн өдөр (id, event_id, hall_id, date, palace, palace_en, w3w, map_url …)
 *   hall[]        — танхим (id, name …)
 *   categories[]  — ангилал (id, name …)
 *   museums, museums_eds — ашиглахгүй (музей үзвэр тарах үеийн дуудлагын оргил үүсгэдэггүй)
 *
 * Байршил үзвэрийн өдөр бүр дээр байдаг тул олон газар болдог эвентийн үзвэр бүр өөрийн газартай.
 * Цэвэр функц — сүлжээний дуудлагагүй.
 */
import { fillPctFromObject, isMapless, occupancyFromPct, occupancyFromStats, seatStatsFromObject } from './_seats.js';
import { UB_CENTER_FALLBACK, inUbBounds, matchVenue, overseasInVenue, provinceInTitle, provinceInVenue } from './_venues.js';

export type EventCategory = 'Концерт' | 'Жүжиг' | 'Бөхийн барилдаан' | 'Спорт' | 'Цирк' | 'Бусад';

export interface SyncEventRow {
  external_id: string;
  title: string;
  venue: string;
  lat: number;
  lng: number;
  crowd_estimate: number | null;
  starts_at: string;
  duration_minutes: number;
  category: EventCategory;
  ticket_url: string;
  needs_review: boolean;
  /** Суудлын дүүргэлт (5-ын үржвэр). Мэдэгдэхгүй бол null. */
  fill_pct: number | null;
}

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const pad = (n: number | string) => String(n).padStart(2, '0');

const str = (v: unknown): string | null => {
  if (typeof v !== 'string') return null;
  const t = v.replace(/\s+/g, ' ').trim();
  return t || null;
};
const idOf = (v: unknown): string | null =>
  typeof v === 'number' && Number.isFinite(v) ? String(v) : typeof v === 'string' && v.trim() !== '' ? v.trim() : isObj(v) ? idOf(v.id) : null;
const num = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};

/** Массив эсвэл `{ "12": {...} }` маягийн map-ийг объектын жагсаалт болгоно (map-ийн түлхүүр → id). */
function toList(v: unknown): Json[] {
  if (Array.isArray(v)) return v.filter(isObj);
  if (isObj(v)) {
    return Object.entries(v)
      .filter(([, x]) => isObj(x))
      .map(([k, x]) => ((x as Json).id === undefined ? { ...(x as Json), id: k } : (x as Json)));
  }
  return [];
}

function indexById(v: unknown): Map<string, Json> {
  const map = new Map<string, Json>();
  for (const o of toList(v)) {
    const id = idOf(o.id);
    if (id) map.set(id, o);
  }
  return map;
}

// ---------------------------------------------------------------------------
// Цаг, хугацаа, ангилал
// ---------------------------------------------------------------------------

function fmtUb(ms: number): string {
  const d = new Date(ms + 8 * 3_600_000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:00+08:00`;
}

const DT_RE = /^(\d{4})[-./](\d{1,2})[-./](\d{1,2})(?:[T\s]+(\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?)?\s*(Z|[+-]\d{2}:?\d{2})?$/i;

/**
 * Огноо/цагийг Улаанбаатарын (+08:00) ISO болгоно.
 *  - offset / Z-тэй бол тэр мөчийг УБ-ын цаг руу хөрвүүлнэ
 *  - offset-гүй бол УБ-ын орон нутгийн цаг гэж үзнэ
 *  - зөвхөн огноо (цаггүй) бол null
 */
export function toUbIso(v: unknown): string | null {
  if (typeof v === 'number' && Number.isFinite(v)) {
    if (v > 1e12) return fmtUb(v);
    if (v > 1e9) return fmtUb(v * 1000);
    return null;
  }
  if (typeof v !== 'string') return null;
  const m = DT_RE.exec(v.trim());
  if (!m || m[4] === undefined) return null;
  const [, y, mo, d, hh, mm, tz] = m;
  if (+mo < 1 || +mo > 12 || +d < 1 || +d > 31 || +hh > 23 || +mm > 59) return null;
  const local = `${y}-${pad(mo)}-${pad(d)}T${pad(hh)}:${pad(mm)}:00`;
  if (!tz) return `${local}+08:00`;
  const offset = /^z$/i.test(tz) ? 'Z' : tz.includes(':') ? tz : `${tz.slice(0, 3)}:${tz.slice(3)}`;
  const ms = Date.parse(`${local}${offset}`);
  return Number.isFinite(ms) ? fmtUb(ms) : null;
}

/** "8 Цаг", "1 цаг 30 минут", "2ц 30м", "90 минут", "120 мин" → минут. */
export function parseDuration(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const s = raw.toLowerCase().replace(/,/g, '.');
  const h = /(\d+(?:\.\d+)?)\s*(?:цаг|ц(?![а-яөү])|hours?|hrs?|h(?![a-z]))/.exec(s);
  const m = /(\d+)\s*(?:минут|мин|м(?![а-яөү])|minutes?|mins?|m(?![a-z]))/.exec(s);
  if (!h && !m) return null;
  const total = Math.round((h ? parseFloat(h[1]) * 60 : 0) + (m ? Number(m[1]) : 0));
  return total >= 15 && total <= 1440 ? total : null;
}

const KNOWN_UNIT = /^(?:m|м|min|mins|minute|minutes|мин|минут|h|hr|hrs|hour|hours|ц|цаг|d|day|days|өдөр|хоног)\.?$/i;

/** `duration` (тоо) + `duration_by` (нэгж: цаг/минут/өдөр, монгол эсвэл англи) → минут. */
export function durationWithUnit(value: unknown, unit: unknown): number | null {
  const n = num(value);
  if (n === null || unit === null || unit === undefined) return null;
  const u = String(unit).trim().toLowerCase();
  let minutes: number | null = null;
  if (/^(?:m|м|min|mins|minute|minutes|мин|минут)\.?$/.test(u)) minutes = n;
  else if (/^(?:h|hr|hrs|hour|hours|ц|цаг)\.?$/.test(u)) minutes = n * 60;
  else if (/^(?:d|day|days|өдөр|хоног)\.?$/.test(u)) minutes = Math.min(n * 1440, 1440);
  return minutes !== null && minutes >= 15 && minutes <= 1440 ? Math.round(minutes) : null;
}

export const DEFAULT_DURATION: Record<EventCategory, number> = {
  'Бөхийн барилдаан': 240,
  Спорт: 240,
  Концерт: 150,
  Жүжиг: 120,
  Цирк: 120,
  Бусад: 150,
};

export function normalizeCategory(rawType: string | null, title: string | null): EventCategory {
  const s = `${rawType ?? ''} ${rawType ? '' : (title ?? '')}`.toLowerCase();
  if (/бөх|барилдаан|wrestling/.test(s)) return 'Бөхийн барилдаан';
  if (/цирк|circus/.test(s)) return 'Цирк';
  if (/спорт|тэмцээн|сагс|хөл бөмбөг|волейбол|бокс|ммa|mma|лиг|sport/.test(s)) return 'Спорт';
  if (/жүжиг|театр|дуурь|бүжиг|балет|мюзикл|стэнд ?ап|stand ?up|инээдэм|theat|opera|ballet|comedy/.test(s)) return 'Жүжиг';
  if (/концерт|тоглолт|хөгжим|шоу|наадам|фестивал|live|concert|music|festival/.test(s)) return 'Концерт';
  return 'Бусад';
}

/** Эвентийн үргэлжлэх хугацаа (минут): нэгжтэй хос → текст → тооны таамаг → ангиллын default. */
export function eventDuration(ev: Json, category: EventCategory): number {
  const unit = ev.duration_by ?? ev.duration_unit;
  const explicit = durationWithUnit(ev.duration, unit);
  if (explicit !== null) return explicit;
  // Нэгж нь тодорхой атлаа утга нь боломжгүй (30 цаг) бол таамаглахгүй.
  const unitKnown = typeof unit === 'string' && KNOWN_UNIT.test(unit.trim());
  if (!unitKnown) {
    if (typeof ev.duration === 'string') {
      const parsed = parseDuration(ev.duration);
      if (parsed !== null) return parsed;
    }
    const n = num(ev.duration);
    if (n !== null) {
      const minutes = n > 24 ? n : n * 60;
      if (minutes >= 15 && minutes <= 1440) return Math.round(minutes);
    }
  }
  return DEFAULT_DURATION[category];
}

// ---------------------------------------------------------------------------
// Байршил
// ---------------------------------------------------------------------------

/** Google Maps / My Maps холбоосоос координат (хязгааргүй — УБ-ын хүрээг дуудагч шалгана). */
export function coordsFromMapUrl(url: unknown): { lat: number; lng: number } | null {
  const u = str(url)?.replace(/&amp;/g, '&');
  if (!u) return null;
  const patterns: [RegExp, 'latlng' | 'lnglat'][] = [
    [/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/, 'latlng'],
    [/!2d(-?\d+\.\d+)!3d(-?\d+\.\d+)/, 'lnglat'],
    [/[?&](?:q|ll|center|query|destination|daddr)=(?:loc:)?(-?\d+\.\d+)(?:,|%2C)\s*(-?\d+\.\d+)/i, 'latlng'],
    [/@(-?\d+\.\d+),(-?\d+\.\d+)/, 'latlng'],
  ];
  for (const [re, order] of patterns) {
    const m = re.exec(u);
    if (!m) continue;
    const lat = Number(order === 'latlng' ? m[1] : m[2]);
    const lng = Number(order === 'latlng' ? m[2] : m[1]);
    if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng };
  }
  return null;
}

function latLngOf(o: Json | undefined): { lat: number; lng: number } | null {
  if (!o) return null;
  const lat = num(o.lat ?? o.latitude);
  const lng = num(o.lng ?? o.lon ?? o.long ?? o.longitude);
  return lat !== null && lng !== null && (lat !== 0 || lng !== 0) ? { lat, lng } : null;
}

// ---------------------------------------------------------------------------
// upcoming_v3 → мөрүүд
// ---------------------------------------------------------------------------

/** Үзвэр бүрийн суудлын шалгалтад хэрэгтэй мэдээлэл (DB-д бичигдэхгүй). */
export interface SessionMeta {
  externalId: string;
  eventdateId: string;
  startMs: number;
  endMs: number;
  /** Суудлын зураглалгүй (`no_seatmap`, `no_scheme`) эсэх. */
  mapless: boolean;
  /** Газрын багтаамж: лавлах эсвэл танхимын `capacity`. */
  capacity: number | null;
}

export interface UpcomingResult {
  rows: SyncEventRow[];
  /** `rows`-той ижил дараалалтай биш — `externalId`-аар холбоно. */
  sessions: SessionMeta[];
  stats: {
    events: number;
    eventdates: number;
    /** Улаанбаатараас гадуур (орон нутаг эсвэл гадаад) гэж алгассан үзвэр. */
    outside: number;
    past: number;
    /** Эвент нь олдоогүй, эсвэл огноо/цаг/нэргүй тул алгассан. */
    invalid: number;
  };
  /** Лавлахад таараагүй, координатгүй УБ-ын газрын нэрс (хотын төв дээр, «Байршил шалгах»). */
  unmapped: string[];
  /** Алгассан орон нутаг / гадаадын газрын нэрс (лог-д). */
  outsideVenues: string[];
}

/** Хариу нь хүлээгдсэн бүтэцтэй эсэх (events + eventdates). */
export function isUpcomingPayload(json: unknown): json is Json {
  return isObj(json) && (Array.isArray(json.events) || isObj(json.events)) && (Array.isArray(json.eventdates) || isObj(json.eventdates));
}

export function mapUpcomingV3(payload: Json, nowMs: number): UpcomingResult {
  const events = indexById(payload.events);
  const halls = indexById(payload.hall ?? payload.halls);
  const categories = indexById(payload.categories);
  const eventdates = toList(payload.eventdates);

  const rows = new Map<string, SyncEventRow>();
  const sessions = new Map<string, SessionMeta>();
  const unmapped = new Set<string>();
  const outsideVenues = new Set<string>();
  const stats = { events: events.size, eventdates: eventdates.length, outside: 0, past: 0, invalid: 0 };

  for (const ed of eventdates) {
    const eventId = idOf(ed.event_id ?? ed.event);
    const ev = eventId ? events.get(eventId) : undefined;
    const title = ev ? str(ev.name ?? ev.title) : null;
    const start = toUbIso(ed.date ?? ed.start_date ?? ed.starts_at ?? ed.datetime);
    if (!ev || !eventId || !title || !start || ed.is_upcoming === false) {
      stats.invalid++;
      continue;
    }

    // Ангилал: эвент дээрх нэр, эсвэл categories-ээс ID-аар.
    const catRef = ev.category ?? ev.category_id;
    const catFromList = categories.get(idOf(catRef) ?? '');
    const catName = (catFromList ? str(catFromList.name ?? catFromList.title) : null) ?? (typeof catRef === 'string' && !/^\d+$/.test(catRef) ? str(catRef) : null) ?? str(ev.category_en);
    const category = normalizeCategory(catName, title);
    const duration = eventDuration(ed.duration !== undefined && ed.duration !== null ? { ...ev, ...ed } : ev, category);
    if (Date.parse(start) + duration * 60_000 < nowMs) {
      stats.past++;
      continue;
    }

    // Байршил: үзвэрийн өдөр дээрх palace → hall. Лавлах → map_url → танхимын координат.
    const hall = halls.get(idOf(ed.hall_id ?? ed.hall) ?? '');
    const palace = str(ed.palace) ?? str(ev.palace);
    const palaceEn = str(ed.palace_en) ?? str(ev.palace_en);
    const hallName = hall ? str(hall.name ?? hall.title) : null;
    const hallPalace = hall ? str(hall.palace) : null;
    const known = matchVenue(palace) ?? matchVenue(palaceEn) ?? matchVenue(hallPalace) ?? matchVenue(hallName);
    const point = coordsFromMapUrl(ed.map_url) ?? coordsFromMapUrl(ev.map_url) ?? latLngOf(ed) ?? latLngOf(hall);
    const venueName = known?.name ?? palace ?? hallPalace ?? hallName ?? palaceEn;

    // Улаанбаатараас гадуурх: мэдэгдэж буй УБ-ын газар бол хэзээ ч шүүхгүй; координат байвал тэр нь шийднэ.
    if (!known) {
      // Гадаад улс / хотыг зөвхөн газрын нэрээс шалгана (гарчгаас биш).
      const outside = point
        ? !inUbBounds(point.lat, point.lng)
        : Boolean(provinceInVenue(palace, palaceEn, hallPalace, hallName) ?? overseasInVenue(palace, palaceEn, hallPalace, hallName) ?? provinceInTitle(title));
      if (outside) {
        stats.outside++;
        outsideVenues.add(venueName ?? title);
        continue;
      }
    }

    const coords = known ?? point ?? UB_CENTER_FALLBACK;
    const needsReview = !known && !point;
    if (needsReview) unmapped.add(venueName ?? `«${title}» (газаргүй)`);

    // Багтаамж: лавлах → танхимын өөрийн талбар. Хариунд суудлын тоо / хувь шууд байвал ашиглана.
    const hallCapacity = hall ? num(hall.capacity ?? hall.seat_count ?? hall.seats_count ?? hall.total_seats) : null;
    const capacity = known?.crowd ?? (hallCapacity && hallCapacity > 0 ? Math.round(hallCapacity) : null);
    const inlineStats = seatStatsFromObject(ed);
    const inlinePct = fillPctFromObject(ed);
    const inline = inlineStats ? occupancyFromStats(inlineStats, capacity) : inlinePct !== null ? occupancyFromPct(inlinePct, capacity) : null;

    const externalId = `ticketmn:${eventId}:${start.slice(0, 16)}+08:00`;
    const edId = idOf(ed.id);
    if (edId) {
      sessions.set(externalId, {
        externalId,
        eventdateId: edId,
        startMs: Date.parse(start),
        endMs: Date.parse(start) + duration * 60_000,
        mapless: isMapless(ed.seatmap_type ?? ev.seatmap_type),
        capacity,
      });
    }
    rows.set(externalId, {
      external_id: externalId,
      title,
      venue: venueName ?? 'Тодорхойгүй газар',
      lat: coords.lat,
      lng: coords.lng,
      crowd_estimate: inline?.crowd ?? capacity,
      starts_at: start,
      duration_minutes: duration,
      category,
      ticket_url: `https://ticket.mn/event/${eventId}`,
      needs_review: needsReview,
      fill_pct: inline?.fillPct ?? null,
    });
  }

  return { rows: [...rows.values()].sort((a, b) => a.starts_at.localeCompare(b.starts_at)), sessions: [...sessions.values()], stats, unmapped: [...unmapped], outsideVenues: [...outsideVenues] };
}
