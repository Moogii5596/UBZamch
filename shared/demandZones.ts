/**
 * Давтагддаг эрэлтийн бүсүүд: шинэ жил / шөнийн цэнгээн, зах худалдаа, эмнэлэг, автобус зогссоны дараах
 * дамжин суух цэгүүд. Скрэйпинг огт байхгүй — зөвхөн Улаанбаатарын (+08:00) цаг, гараг, улирлын дүрэм
 * (дамжин суух цэгүүдэд нэмээд цаг агаар). Цэвэр функцүүд.
 *
 * Давхардалгүй байх дүрэм: `shared/venues.ts`-д аль хэдийн байгаа газар (Crocus, Шангри-Ла …) өөрийн
 * координатгүй — `venue` талбараар лавлахын цэгийг заана. Тиймээс нэг барилгад хоёр цэг үүсэхгүй.
 */
import { landmarkOfVenue, type Landmark } from './venues.js';
import { MIN_MS, SURGE_ORDER, fmtHHMM, ubDateOfDay, ubDayNumber, ubMinuteOfDay, type SurgeState, type UbDate } from './ubTime.js';
import { fmtTemp, isSevereCold, isSevereWeather, type UbWeather } from './weather.js';

export type ZoneCategory = 'night' | 'market' | 'medical' | 'transit_hub';
export type ZoneKind = 'banquet' | 'nightlife' | 'market' | 'emart' | 'hospital' | 'transit';

export const ZONE_CATEGORY_LABEL: Record<ZoneCategory, string> = {
  night: 'Шинэ жил & Шөнийн бүс',
  market: 'Зах & Худалдаа',
  medical: 'Эмнэлэг & Спорт',
  transit_hub: 'Дамжин суух цэг',
};

export const ZONE_KIND_META: Record<ZoneKind, { label: string; emoji: string }> = {
  banquet: { label: 'Хүлээн авалтын танхим', emoji: '🥂' },
  nightlife: { label: 'Шөнийн цэнгээний бүс', emoji: '🍸' },
  market: { label: 'Зах', emoji: '🛍️' },
  emart: { label: 'Emart', emoji: '🛒' },
  hospital: { label: 'Эмнэлэг', emoji: '🏥' },
  transit: { label: 'Автобусны дамжин суух цэг', emoji: '🚏' },
};

/** Улбар шар анхааруулга оргилоос хэдэн минутын өмнө асах. */
export const ZONE_PRE_SURGE_MIN = 30;

export interface ZoneWindow {
  /** Эхлэх / дуусах минут, тухайн «үндсэн өдрийн» 00:00-оос. 1440-аас их = дараа өдрийн шөнө (1530 = 01:30). */
  startMin: number;
  endMin: number;
  /** Энэ цонх тухайн үндсэн өдөр ажиллах эсэх (гараг, улирал). */
  runs: (d: UbDate) => boolean;
  peakText: (d: UbDate) => string;
}

export interface DemandZone {
  id: string;
  name: string;
  shortName: string;
  category: ZoneCategory;
  kind: ZoneKind;
  lat: number;
  lng: number;
  /** Оргил үеийн тооцоолсон хүний тоо. */
  crowd: number;
  /** `shared/venues.ts`-ийн газрын цэгийг дахин ашигласан бол түүний id. */
  landmarkId: string | null;
  windows: ZoneWindow[];
  /** Гарагийн тэмдэглэл: «Мягмарт амарна», «Даваа–Баасан» … */
  daysNote: string;
  /** Картын нэмэлт badge: «24/7 Яаралтай хүлээн авах». */
  badge: string | null;
}

// ---------------------------------------------------------------------------
// Гараг / улирлын дүрмүүд
// ---------------------------------------------------------------------------

const hm = (h: number, m: number) => h * 60 + m;
const isFriSat = (d: UbDate) => d.dow === 5 || d.dow === 6;

/** Шинэ жилийн цэнгүүний улирал: 12-р сарын 1 – 1-р сарын 5 (багтана). */
export function inBanquetSeason(d: UbDate): boolean {
  return d.month === 12 || (d.month === 1 && d.date <= 5);
}

/** Шөнийн цэнгээний нэмэлт өдрүүд: 12-р сарын 25–31. */
export function inNewYearWeek(d: UbDate): boolean {
  return d.month === 12 && d.date >= 25 && d.date <= 31;
}

const banquetRuns = (d: UbDate) => inBanquetSeason(d) || isFriSat(d);
const nightlifeRuns = (d: UbDate) => isFriSat(d) || inNewYearWeek(d);
const daily = () => true;
const exceptDow = (closed: number) => (d: UbDate) => d.dow !== closed;
const weekdays = (d: UbDate) => d.dow <= 5;

const BANQUET_WINDOWS: ZoneWindow[] = [
  { startMin: hm(22, 15), endMin: hm(25, 30), runs: banquetRuns, peakText: (d) => (inBanquetSeason(d) ? 'Шинэ жилийн цэнгүүн тарж байна' : 'Хүлээн авалт тарж байна') },
];
const NIGHTLIFE_WINDOWS: ZoneWindow[] = [
  { startMin: hm(23, 30), endMin: hm(24, 45), runs: nightlifeRuns, peakText: () => 'Шөнийн эхний давалгаа · Клуб, паб солигдож байна' },
  { startMin: hm(27, 30), endMin: hm(28, 45), runs: nightlifeRuns, peakText: () => 'Клуб хаах цаг · Гэр рүүгээ харьж байна' },
];
const marketWindow = (start: number, end: number, runs: ZoneWindow['runs']): ZoneWindow[] => [
  { startMin: start, endMin: end, runs, peakText: () => 'Зах тарж байна · Ачаатай зорчигч их' },
];
const EMART_WINDOWS: ZoneWindow[] = [
  { startMin: hm(19, 30), endMin: hm(22, 0), runs: daily, peakText: () => 'Оройн худалдан авалт · Ачаатай гарч байна' },
];
const HOSPITAL_WINDOWS: ZoneWindow[] = [
  { startMin: hm(15, 30), endMin: hm(17, 15), runs: weekdays, peakText: () => 'Амбулаторийн үзлэг тарж байна' },
];

const BANQUET_NOTE = '12/01–01/05 орой бүр · бусад үед Баасан, Бямба';
const NIGHTLIFE_NOTE = 'Баасан, Бямбын шөнө · 12/25–31 шөнө бүр';
export const ER_BADGE = '24/7 Яаралтай хүлээн авах';

type Place = { lat: number; lng: number } | { venue: string };

function zone(id: string, name: string, shortName: string, kind: ZoneKind, place: Place, crowd: number | null, windows: ZoneWindow[], daysNote: string, badge: string | null = null): DemandZone {
  const category: ZoneCategory = kind === 'banquet' || kind === 'nightlife' ? 'night' : kind === 'market' || kind === 'emart' ? 'market' : kind === 'hospital' ? 'medical' : 'transit_hub';
  let landmark: Landmark | null = null;
  if ('venue' in place) {
    landmark = landmarkOfVenue(place.venue);
    if (!landmark) throw new Error(`demandZones: "${place.venue}" лавлахад (shared/venues.ts) алга`);
  }
  const at = landmark ?? (place as { lat: number; lng: number });
  return { id, name, shortName, category, kind, lat: at.lat, lng: at.lng, crowd: crowd ?? landmark?.crowd ?? 300, landmarkId: landmark?.id ?? null, windows, daysNote, badge };
}

export const DEMAND_ZONES: DemandZone[] = [
  // a) Шинэ жил & Шөнийн бүс — хүлээн авалтын танхимууд (лавлахад байгаа нь координатаа тэндээс авна)
  zone('banquet-crocus', 'Crocus Event Hall', 'Crocus', 'banquet', { venue: 'Crocus Event Hall' }, null, BANQUET_WINDOWS, BANQUET_NOTE),
  zone('banquet-shangrila', 'Shangri-La Ballroom', 'Шангри-Ла', 'banquet', { venue: 'Шангри-Ла' }, null, BANQUET_WINDOWS, BANQUET_NOTE),
  zone('banquet-bluesky', 'Blue Sky Tower', 'Blue Sky', 'banquet', { lat: 47.9165, lng: 106.9187 }, 500, BANQUET_WINDOWS, BANQUET_NOTE),
  zone('banquet-corporate', 'Corporate Convention', 'Corporate', 'banquet', { venue: 'Corporate Hotel & Convention Centre' }, null, BANQUET_WINDOWS, BANQUET_NOTE),
  zone('banquet-ubpalace', 'UB Palace', 'UB Palace', 'banquet', { venue: 'UB Palace' }, null, BANQUET_WINDOWS, BANQUET_NOTE),
  zone('banquet-ugarena', 'UG Arena', 'UG Arena', 'banquet', { venue: 'UG Arena' }, null, BANQUET_WINDOWS, BANQUET_NOTE),
  zone('banquet-zaisanhill', 'Zaisan Hill', 'Zaisan Hill', 'banquet', { venue: 'Zaisan Hill' }, null, BANQUET_WINDOWS, BANQUET_NOTE),
  zone('banquet-riversounds', 'River Sounds', 'River Sounds', 'banquet', { lat: 47.9157, lng: 106.9202 }, 400, BANQUET_WINDOWS, BANQUET_NOTE),
  // a) Шөнийн цэнгээний бүсүүд
  zone('night-seoul', 'Сөүлийн гудамж', 'Сөүлийн гудамж', 'nightlife', { lat: 47.9145, lng: 106.9065 }, 600, NIGHTLIFE_WINDOWS, NIGHTLIFE_NOTE),
  zone('night-13', '13-р хороолол шөнийн бүс', '13-р хороолол', 'nightlife', { lat: 47.9163, lng: 106.9372 }, 400, NIGHTLIFE_WINDOWS, NIGHTLIFE_NOTE),
  zone('night-circus', 'Цирк орчим', 'Цирк орчим', 'nightlife', { lat: 47.9114, lng: 106.9096 }, 400, NIGHTLIFE_WINDOWS, NIGHTLIFE_NOTE),
  zone('night-zaisan', 'Зайсан паб / лоунж', 'Зайсан паб', 'nightlife', { lat: 47.8895, lng: 106.9122 }, 300, NIGHTLIFE_WINDOWS, NIGHTLIFE_NOTE),
  // b) Зах & Худалдаа
  zone('market-narantuul', 'Нарантуул зах', 'Нарантуул', 'market', { lat: 47.9086, lng: 106.9532 }, 3000, marketWindow(hm(17, 15), hm(19, 15), exceptDow(2)), 'Мягмарт амарна'),
  zone('market-dunjingarav', 'Дүнжингарав', 'Дүнжингарав', 'market', { lat: 47.906, lng: 106.9428 }, 1200, marketWindow(hm(17, 30), hm(19, 30), exceptDow(1)), 'Даваа гарагт амарна'),
  zone('market-bars', 'Барс зах', 'Барс', 'market', { lat: 47.9136, lng: 106.8732 }, 800, marketWindow(hm(17, 30), hm(19, 30), daily), 'Өдөр бүр'),
  zone('market-kharkhorin', 'Хархорин зах', 'Хархорин', 'market', { lat: 47.9148, lng: 106.8475 }, 1000, marketWindow(hm(17, 30), hm(19, 30), daily), 'Өдөр бүр'),
  zone('market-100ail', '100 айл', '100 айл', 'market', { lat: 47.9325, lng: 106.9212 }, 600, marketWindow(hm(17, 30), hm(19, 30), daily), 'Өдөр бүр'),
  zone('emart-chinggis', 'Emart Чингис', 'Emart Чингис', 'emart', { lat: 47.9215, lng: 106.9318 }, 500, EMART_WINDOWS, 'Өдөр бүр'),
  zone('emart-khoroolol', 'Emart Хороолол', 'Emart Хороолол', 'emart', { lat: 47.9238, lng: 106.8675 }, 500, EMART_WINDOWS, 'Өдөр бүр'),
  zone('emart-khanuul', 'Emart Хан-Уул', 'Emart Хан-Уул', 'emart', { lat: 47.8998, lng: 106.9182 }, 500, EMART_WINDOWS, 'Өдөр бүр'),
  zone('emart-dragon', 'Emart Драгон', 'Emart Драгон', 'emart', { lat: 47.9112, lng: 106.8315 }, 500, EMART_WINDOWS, 'Өдөр бүр'),
  // c) Эмнэлэг
  zone('med-gssut', 'ГССҮТ / Гэмтэл', 'Гэмтэл', 'hospital', { lat: 47.9255, lng: 106.8685 }, 600, HOSPITAL_WINDOWS, 'Даваа–Баасан', ER_BADGE),
  zone('med-ehemut', 'ЭХЭМҮТ / Эх нялхас', 'Эх нялхас', 'hospital', { lat: 47.9261, lng: 106.8931 }, 500, HOSPITAL_WINDOWS, 'Даваа–Баасан', ER_BADGE),
  zone('med-1', 'Улсын 1-р эмнэлэг', '1-р эмнэлэг', 'hospital', { lat: 47.9154, lng: 106.9235 }, 500, HOSPITAL_WINDOWS, 'Даваа–Баасан', ER_BADGE),
  zone('med-3', 'Улсын 3-р эмнэлэг', '3-р эмнэлэг', 'hospital', { lat: 47.9125, lng: 106.8698 }, 400, HOSPITAL_WINDOWS, 'Даваа–Баасан', ER_BADGE),
  zone('med-intermed', 'Интермед', 'Интермед', 'hospital', { lat: 47.8972, lng: 106.9035 }, 300, HOSPITAL_WINDOWS, 'Даваа–Баасан', ER_BADGE),
  // d) Автобус зогссоны дараах дамжин суух цэгүүд (цонхгүй — цаг ба цаг агаараар идэвхжинэ)
  zone('transit-sapporo', 'Саппоро', 'Саппоро', 'transit', { lat: 47.9144, lng: 106.8548 }, 300, [], 'Автобус зогссоны дараа · хүйтэн, цастай оргил цагт'),
  zone('transit-10', '10-р хороолол', '10-р хороолол', 'transit', { lat: 47.9146, lng: 106.8665 }, 300, [], 'Автобус зогссоны дараа · хүйтэн, цастай оргил цагт'),
  zone('transit-3-4', '3,4-р хороолол', '3,4-р хороолол', 'transit', { lat: 47.923, lng: 106.876 }, 300, [], 'Автобус зогссоны дараа · хүйтэн, цастай оргил цагт'),
  zone('transit-bagshiin', 'Багшийн дээд', 'Багшийн дээд', 'transit', { lat: 47.9195, lng: 106.9258 }, 300, [], 'Автобус зогссоны дараа · хүйтэн, цастай оргил цагт'),
  zone('transit-120', '120 мянгат', '120 мянгат', 'transit', { lat: 47.9016, lng: 106.9102 }, 300, [], 'Автобус зогссоны дараа · хүйтэн, цастай оргил цагт'),
  zone('transit-officer', 'Офицеруудын ордон', 'Офицер', 'transit', { lat: 47.9167, lng: 106.9735 }, 300, [], 'Автобус зогссоны дараа · хүйтэн, цастай оргил цагт'),
];

// ---------------------------------------------------------------------------
// Автобус зогсох цаг + цаг агаар
// ---------------------------------------------------------------------------

/** Нийтийн автобус зогссоны дараах цонх: 22:15–00:45 (хоёр зах багтана), УБ-ын цагаар. */
export function isPostBusCutoff(now: number): boolean {
  const m = ubMinuteOfDay(now);
  return m >= hm(22, 15) || m <= hm(0, 45);
}

/** Өглөө / оройн ажлын зорчилтын цаг: 07:30–09:30 ба 17:30–23:30 (багтана). */
export function isCommuteWindow(now: number): boolean {
  const m = ubMinuteOfDay(now);
  return (m >= hm(7, 30) && m <= hm(9, 30)) || (m >= hm(17, 30) && m <= hm(23, 30));
}

export interface TransitDemand {
  active: boolean;
  reason: 'bus_cutoff' | 'cold' | 'snow' | null;
  text: string;
}

/**
 * Дамжин суух 6 цэгийн идэвхжих дүрэм:
 * postBusCutoff ЭСВЭЛ (severeWeather БА зорчилтын цаг). Цаг агаар мэдэгдэхгүй (null) бол зөвхөн автобусны дүрэм.
 */
export function transitDemand(now: number, weather: UbWeather | null | undefined): TransitDemand {
  if (isPostBusCutoff(now)) return { active: true, reason: 'bus_cutoff', text: 'Автобус зогссон · Эрэлт өндөр' };
  if (weather && isSevereWeather(weather) && isCommuteWindow(now)) {
    return isSevereCold(weather.tempC)
      ? { active: true, reason: 'cold', text: `Хүйтний эрэлт · ${fmtTemp(weather.tempC)}` }
      : { active: true, reason: 'snow', text: `Цасны эрэлт · ${fmtTemp(weather.tempC)}` };
  }
  return { active: false, reason: null, text: 'Одоогоор тайван · автобус 22:15-д зогсоно' };
}

// ---------------------------------------------------------------------------
// Бүсийн төлөв
// ---------------------------------------------------------------------------

export interface ZonePin {
  id: string;
  zone: DemandZone;
  lat: number;
  lng: number;
  state: SurgeState;
  /** Картын үндсэн мөр (шалтгаан). */
  text: string;
  /** Идэвхтэй (эсвэл удахгүй эхлэх) цонх, ms. */
  window: { startAt: number; endAt: number } | null;
  /** Оргил эхлэх хүртэлх минут (улбар шар үед), бусад үед null. */
  minutesToStart: number | null;
  /** Дараагийн оргил эхлэх цаг (тайван үед), ms. */
  nextStartAt: number | null;
  /** «22:15–01:30», хэд хэдэн цонхтой бол таслалаар. */
  windowsText: string;
  /** Сүүлийн 30 минутын «Үнэн байна» тоо; ≥ 2 бол тайван цэг ногоон болно (shared/liveSignals.ts). */
  confirmCount?: number;
  driverConfirmed?: boolean;
}

const windowRange = (w: ZoneWindow) => `${fmtHHMM(w.startMin)}–${fmtHHMM(w.endMin)}`;

function dayLabel(ms: number, now: number): string {
  const diff = ubDayNumber(ms) - ubDayNumber(now);
  if (diff <= 0) return 'Өнөөдөр';
  if (diff === 1) return 'Маргааш';
  const d = ubDateOfDay(ubDayNumber(ms));
  return `${d.month}/${String(d.date).padStart(2, '0')}`;
}

/**
 * Нэг бүсийн одоогийн төлөв.
 *  surge (улбар шар) — оргил эхлэхээс 30 минутын өмнөөс;
 *  peak (ногоон)     — цонхны турш [эхлэх, дуусах);
 *  idle              — бусад үед (газрын зургийн «Бүгд»-д харагдахгүй).
 */
export function zoneStatus(zone: DemandZone, now: number, weather?: UbWeather | null): ZonePin {
  const base = { id: `zone:${zone.id}`, zone, lat: zone.lat, lng: zone.lng, windowsText: zone.windows.map(windowRange).join(', ') };

  if (zone.kind === 'transit') {
    const t = transitDemand(now, weather);
    return { ...base, state: t.active ? 'peak' : 'idle', text: t.text, window: null, minutesToStart: null, nextStartAt: null };
  }

  const today = ubDayNumber(now);
  let active: { state: SurgeState; startAt: number; endAt: number; text: string } | null = null;
  let nextStartAt: number | null = null;
  // Өчигдрийн үндсэн өдөр: шөнө дунд давсан цонх (22:15–01:30, 03:30–04:45) одоо ч үргэлжилж байж болно.
  for (let day = today - 1; day <= today + 7; day++) {
    const d = ubDateOfDay(day);
    for (const w of zone.windows) {
      if (!w.runs(d)) continue;
      const startAt = d.midnight + w.startMin * MIN_MS;
      const endAt = d.midnight + w.endMin * MIN_MS;
      if (startAt > now && (nextStartAt === null || startAt < nextStartAt)) nextStartAt = startAt;
      let state: SurgeState = 'idle';
      if (now >= startAt && now < endAt) state = 'peak';
      else if (now < startAt && now >= startAt - ZONE_PRE_SURGE_MIN * MIN_MS) state = 'surge';
      if (state === 'idle') continue;
      if (!active || SURGE_ORDER[state] < SURGE_ORDER[active.state]) {
        const range = windowRange(w);
        const text = state === 'peak' ? `${w.peakText(d)} · ${range}` : `${Math.max(1, Math.ceil((startAt - now) / MIN_MS))} мин дараа оргил эхэлнэ · ${range}`;
        active = { state, startAt, endAt, text };
      }
    }
    if (day >= today && (active || nextStartAt !== null)) break;
  }

  if (active) {
    return {
      ...base,
      state: active.state,
      text: active.text,
      window: { startAt: active.startAt, endAt: active.endAt },
      minutesToStart: active.state === 'surge' ? Math.max(1, Math.ceil((active.startAt - now) / MIN_MS)) : null,
      nextStartAt: null,
    };
  }
  return {
    ...base,
    state: 'idle',
    text: nextStartAt === null ? 'Ойрын оргил цаг алга' : `Дараагийн оргил: ${dayLabel(nextStartAt, now)} ${fmtHHMM(ubMinuteOfDay(nextStartAt))}`,
    window: null,
    minutesToStart: null,
    nextStartAt,
  };
}

/** Бүх бүсийн цэг; идэвхтэй нь түрүүнд. */
export function buildZonePins(now: number, weather?: UbWeather | null): ZonePin[] {
  return DEMAND_ZONES.map((z) => zoneStatus(z, now, weather)).sort((a, b) => SURGE_ORDER[a.state] - SURGE_ORDER[b.state]);
}

// ---------------------------------------------------------------------------
// Газрын зургийг цэгцтэй байлгах дүрэм
// ---------------------------------------------------------------------------

export type RadarFilter = 'all' | 'hot' | 'event' | 'hub' | 'night_market' | 'medical' | 'traffic' | 'utility';

const FILTER_CATEGORIES: Partial<Record<RadarFilter, ZoneCategory[]>> = {
  night_market: ['night', 'market'],
  medical: ['medical'],
  hub: ['transit_hub'],
};

/**
 * Шүүлтүүр бүрд харагдах бүсийн цэгүүд.
 *  «Бүгд»        — ЗӨВХӨН яг одоо улбар шар / ногоон болсон бүсүүд (тайван нь огт харагдахгүй).
 *  «Шөнө/Зах», «Эмнэлэг», «Буудал» — тухайн ангиллын бүх цэг (идэвхтэй нь дээр лугшина).
 *  бусад         — харагдахгүй.
 */
export function zonePinsForFilter(pins: ZonePin[], filter: RadarFilter): ZonePin[] {
  if (filter === 'all') return pins.filter((p) => p.state !== 'idle');
  const cats = FILTER_CATEGORIES[filter];
  return cats ? pins.filter((p) => cats.includes(p.zone.category)) : [];
}

/**
 * Лавлахын газрын цэг (venue) ба түүнийг дахин ашигласан бүсийн цэг нэг координатад давхцахгүй байх ёстой.
 *  — тухайн газарт эвент тарж байгаа (venue peak / surge) бол эвентийн цэг үлдэж, бүсийн цэг нуугдана;
 *  — үгүй бол бүсийн цэг үлдэж, тайван venue цэг нуугдана.
 * `venuesVisible` = false бол venue давхарга харагдахгүй тул бүсүүд хэвээр.
 */
export function reconcileWithVenues<V extends { id: string; state: SurgeState }>(zones: ZonePin[], venues: V[], venuesVisible: boolean): { zones: ZonePin[]; venues: V[] } {
  if (!venuesVisible) return { zones, venues: [] };
  const venueState = new Map(venues.map((v) => [v.id, v.state]));
  const hidden = new Set<string>();
  const kept = zones.filter((z) => {
    const id = z.zone.landmarkId;
    if (!id || !venueState.has(id)) return true;
    if (venueState.get(id) !== 'idle') return false;
    hidden.add(id);
    return true;
  });
  return { zones: kept, venues: venues.filter((v) => !hidden.has(v.id)) };
}
