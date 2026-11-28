/**
 * Газарт суурилсан эрэлтийн радар: удахгүй болох эвентүүдийг газраар нь бүлэглэж, газар бүрийн
 * «тарах цаг»-аас радарын төлвийг тооцно. Эх сурвалжаас үл хамаарна (автомат синк, админы гар оруулга,
 * ирээдүйн feed — бүгд адилхан TaxiUrtuu-ийн эрэлтийн дохио).
 */
import { LANDMARKS, distanceMeters, landmarkOfVenue, matchVenue, type VenueCategory } from './venues.js';

export interface RadarEvent {
  id: string;
  title: string;
  venue: string;
  lat: number;
  lng: number;
  /** ms. Байхгүй бол зөвхөн тарах цаг мэдэгдэж байна. */
  startsAt?: number;
  endsAt: number;
  crowd: number | null;
}

/** peak = яг одоо тарж байна · surge = 60 минутын дотор тарна · idle = тайван / бүртгэлтэй. */
export type RadarState = 'peak' | 'surge' | 'idle';

export interface VenuePin {
  id: string;
  name: string;
  shortName: string;
  category: VenueCategory;
  lat: number;
  lng: number;
  /** Тооцоолсон үзэгчийн тоо: лавлахын багтаамж, эсвэл тухайн газрын эвентүүдийн хамгийн их нь. */
  crowd: number | null;
  /** Лавлахын албан ёсны газар уу, эсвэл эвентээс үүссэн түр цэг үү. */
  official: boolean;
  /** Удахгүй болох (тарж дуусаагүй) эвентүүд, тарах цагаар эрэмбэлсэн. */
  events: RadarEvent[];
  registeredCount: number;
  todayCount: number;
  /** Хамгийн ойрын тарах цаг (ms). Эвентгүй бол null. */
  nextEndAt: number | null;
  /** Тэр хүртэлх минут; дөнгөж тарсан бол сөрөг. Эвентгүй бол null. */
  minutesToEnd: number | null;
  state: RadarState;
  /** Сүүлийн 30 минутын «Үнэн байна» тоо; ≥ 2 бол тайван цэг ногоон болно (shared/liveSignals.ts). */
  confirmCount?: number;
  driverConfirmed?: boolean;
}

/**
 * Тарснаас хойш «Яг одоо тарж байна» хэвээр байх хугацаа. Үүнээс хойш эвент идэвхтэй жагсаалтаас хасагдана
 * (радар, Хуваарь → Эвент, дээд мөр — бүгд энэ нэг утгыг ашиглана).
 */
export const PEAK_WINDOW_MIN = 10;
/** Тарахаас өмнө радар асах хугацаа. */
export const SURGE_WINDOW_MIN = 60;
/** Лавлахад нэрээр таараагүй эвентийг хамгийн ойрын албан ёсны газарт нэгтгэх зай. */
export const NEAR_VENUE_M = 150;

const MIN = 60_000;
const UB_OFFSET_MS = 8 * 3_600_000;

/** Улаанбаатарын (+08:00) хуанлийн өдрийн дугаар — төхөөрөмжийн цагийн бүсээс үл хамаарна. */
export function ubDay(ms: number): number {
  return Math.floor((ms + UB_OFFSET_MS) / 86_400_000);
}

/** -10..0 → peak · 1..60 → surge · бусад (эсвэл эвентгүй) → idle. */
export function radarState(minutesToEnd: number | null): RadarState {
  if (minutesToEnd === null) return 'idle';
  if (minutesToEnd <= 0 && minutesToEnd >= -PEAK_WINDOW_MIN) return 'peak';
  if (minutesToEnd >= 1 && minutesToEnd <= SURGE_WINDOW_MIN) return 'surge';
  return 'idle';
}

export function minutesUntil(endsAt: number, now: number): number {
  const diff = (endsAt - now) / MIN;
  // 0.2 мин үлдсэн → 1 (удахгүй тарна); 0.3 мин өнгөрсөн → 0 (яг одоо тарж байна).
  const rounded = diff > 0 ? Math.ceil(diff) : Math.ceil(diff - 1e-9);
  return rounded === 0 ? 0 : rounded;
}

function summarize(pin: Omit<VenuePin, 'registeredCount' | 'todayCount' | 'nextEndAt' | 'minutesToEnd' | 'state'>, now: number): VenuePin {
  const events = [...pin.events].sort((a, b) => a.endsAt - b.endsAt);
  const today = ubDay(now);
  const next = events[0] ?? null;
  const minutesToEnd = next ? minutesUntil(next.endsAt, now) : null;
  return {
    ...pin,
    events,
    registeredCount: events.length,
    todayCount: events.filter((e) => ubDay(Math.min(e.startsAt ?? e.endsAt, e.endsAt)) <= today).length,
    nextEndAt: next?.endsAt ?? null,
    minutesToEnd,
    state: radarState(minutesToEnd),
  };
}

const STATE_ORDER: Record<RadarState, number> = { peak: 0, surge: 1, idle: 2 };

/**
 * Эвентүүдийг газраар нь бүлэглэнэ:
 *  1) газрын нэр лавлахад таарвал тэр газарт;
 *  2) үгүй бол ~150 м доторх хамгийн ойрын албан ёсны газарт;
 *  3) аль нь ч биш бол өөрийн гэсэн түр цэг (ижил нэр + ойролцоо координаттай эвентүүд нэг цэг).
 * Албан ёсны газар бүр эвентгүй байсан ч буцна (тайван цэг). Идэвхтэй нь түрүүнд эрэмбэлэгдэнэ.
 */
export function buildVenuePins(allEvents: RadarEvent[], now: number): VenuePin[] {
  // Тарж дуусаад 10 минут өнгөрсөн эвент радарт хамаагүй.
  const events = allEvents.filter((e) => e.endsAt >= now - PEAK_WINDOW_MIN * MIN);

  const official = new Map(LANDMARKS.map((l) => [l.id, { landmark: l, events: [] as RadarEvent[] }]));
  const custom = new Map<string, { name: string; lat: number; lng: number; events: RadarEvent[] }>();

  for (const e of events) {
    const known = matchVenue(e.venue);
    let landmark = known ? landmarkOfVenue(known.name) : null;
    if (!landmark) {
      let best: { id: string; d: number } | null = null;
      for (const l of LANDMARKS) {
        const d = distanceMeters(l, e);
        if (d <= NEAR_VENUE_M && (!best || d < best.d)) best = { id: l.id, d };
      }
      // Яг хотын төвийн fallback цэг дээрх («байршил шалгах») эвентийг ойрын газарт наахгүй.
      landmark = best ? (LANDMARKS.find((l) => l.id === best!.id) ?? null) : null;
    }
    if (landmark) {
      official.get(landmark.id)!.events.push(e);
      continue;
    }
    const key = `${e.venue.trim().toLowerCase()}@${e.lat.toFixed(3)},${e.lng.toFixed(3)}`;
    const group = custom.get(key) ?? { name: e.venue.trim() || 'Тодорхойгүй газар', lat: e.lat, lng: e.lng, events: [] };
    group.events.push(e);
    custom.set(key, group);
  }

  const pins: VenuePin[] = [];
  for (const { landmark, events: list } of official.values()) {
    pins.push(summarize({ id: landmark.id, name: landmark.name, shortName: landmark.shortName, category: landmark.category, lat: landmark.lat, lng: landmark.lng, crowd: landmark.crowd, official: true, events: list }, now));
  }
  for (const [key, g] of custom) {
    const crowd = g.events.reduce<number | null>((max, e) => (e.crowd !== null && (max === null || e.crowd > max) ? e.crowd : max), null);
    pins.push(summarize({ id: `custom:${key}`, name: g.name, shortName: g.name.length > 14 ? `${g.name.slice(0, 13)}…` : g.name, category: 'other', lat: g.lat, lng: g.lng, crowd, official: false, events: g.events }, now));
  }

  return pins.sort(
    (a, b) => STATE_ORDER[a.state] - STATE_ORDER[b.state] || (a.nextEndAt ?? Infinity) - (b.nextEndAt ?? Infinity) || b.registeredCount - a.registeredCount || a.name.localeCompare(b.name),
  );
}

const pad = (n: number) => String(n).padStart(2, '0');

/** УБ-ын цагаар HH:MM. */
export function ubClock(ms: number): string {
  const d = new Date(ms + UB_OFFSET_MS);
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/** «Өнөөдөр» / «Маргааш» / «12/05» — УБ-ын хуанлиар. */
export function ubDayLabel(ms: number, now: number): string {
  const diff = ubDay(ms) - ubDay(now);
  if (diff <= 0) return 'Өнөөдөр';
  if (diff === 1) return 'Маргааш';
  const d = new Date(ms + UB_OFFSET_MS);
  return `${d.getUTCMonth() + 1}/${pad(d.getUTCDate())}`;
}

/** Радарын үндсэн мөр: «Яг одоо тарж байна», «35 мин дараа тарна · 21:00», «Дараагийн тарах цаг: Өнөөдөр 21:00». */
export function radarStatusText(pin: Pick<VenuePin, 'state' | 'minutesToEnd' | 'nextEndAt' | 'driverConfirmed'>, now: number): string {
  if (pin.driverConfirmed) return 'Жолооч нар баталлаа · Хүн их байна';
  if (pin.nextEndAt === null || pin.minutesToEnd === null) return 'Ойрын хуваарь бүртгэгдээгүй';
  if (pin.state === 'peak') return 'Яг одоо тарж байна';
  if (pin.state === 'surge') return `${pin.minutesToEnd} мин дараа тарна · ${ubClock(pin.nextEndAt)}`;
  return `Дараагийн тарах цаг: ${ubDayLabel(pin.nextEndAt, now)} ${ubClock(pin.nextEndAt)}`;
}
