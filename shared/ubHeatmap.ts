/**
 * Радарын «нягтаршлын тойм» — Улаанбаатарын цаг (+08:00), гарагаар жигнэсэн орон зайн загвар.
 * ЭНЭ НЬ АМЬД ЭРЭЛТ БИШ: газар ашиглалтын төрлөөр бүлэглэсэн ~55 цэгийг өдрийн цагаар жигнэсэн ерөнхий чиг.
 * Бодит давалгаа (ногоон / улбар шар цэг) үүний дээр тусдаа харагдана. Цэвэр функцүүд — сүлжээ, DB хэрэглэхгүй.
 *
 * Координат: боломжтой бүхнийг shared/venues.ts, shared/demandZones.ts, shared/ubZones.ts, shared/transportHubs.ts-ээс
 * дахин ашиглана. Тэнд байхгүй цөөн газар (`approx: true`) ойролцоо утгатай — 0.6–1.2 км-ийн бүдэг толбонд хангалттай.
 */
import { DEMAND_ZONES, inBanquetSeason, isPostBusCutoff } from './demandZones.js';
import { hubById } from './transportHubs.js';
import { ubDate, ubDateOfDay, ubMinuteOfDay } from './ubTime.js';
import { UB_ZONES } from './ubZones.js';
import { landmarkOfVenue } from './venues.js';
import { isSevereWeather, type UbWeather } from './weather.js';

export type LandUse = 'residential' | 'office_central' | 'markets_malls' | 'medical_service' | 'nightlife' | 'transit';
export type HeatPeriod = 'early' | 'morning' | 'day' | 'weekend_day' | 'evening' | 'night';

export const HEAT_PERIOD_LABEL: Record<HeatPeriod, string> = {
  early: 'Өглөө эрт · Вокзал ба буудал',
  morning: 'Өглөө · Хотхоноос гарах урсгал',
  day: 'Өдөр · Оффис ба үйлчилгээ',
  weekend_day: 'Амралтын өдөр · Зах ба молл',
  evening: 'Орой · Тарах ба худалдаа',
  night: 'Шөнө · Цэнгээний бүс',
};

export interface HeatSource {
  id: string;
  name: string;
  type: LandUse;
  lat: number;
  lng: number;
  /** Энэ цэгийн харьцангуй жин (0..1) — төрлийнхөө оргил үед. */
  base: number;
  /** Толбоны радиус, метр. */
  radiusM: number;
  /** Амардаг гараг (1 = Даваа … 7 = Ням) — тэр өдөр жин 0. */
  closedDow?: number;
  /** Шинэ жилийн гол танхим: зөвхөн 12/01–01/05 эсвэл Баасан, Бямбын шөнө идэвхтэй. */
  banquet?: boolean;
  /** Лавлахад байхгүй, ойролцоо координат. */
  approx?: boolean;
}

const at = (pos: { lat: number; lng: number }) => ({ lat: pos.lat, lng: pos.lng });

function venue(name: string): { lat: number; lng: number } {
  const lm = landmarkOfVenue(name);
  if (!lm) throw new Error(`ubHeatmap: "${name}" лавлахад алга`);
  return at(lm);
}
function dz(id: string): { lat: number; lng: number } {
  const z = DEMAND_ZONES.find((x) => x.id === id);
  if (!z) throw new Error(`ubHeatmap: demand zone "${id}" алга`);
  return at(z);
}
function uz(id: string): { lat: number; lng: number } {
  const z = UB_ZONES.find((x) => x.id === id);
  if (!z) throw new Error(`ubHeatmap: UB zone "${id}" алга`);
  return { lat: z.centerLat, lng: z.centerLng };
}
function hub(id: string): { lat: number; lng: number } {
  const h = hubById(id);
  if (!h) throw new Error(`ubHeatmap: hub "${id}" алга`);
  return at(h);
}

const src = (id: string, name: string, type: LandUse, pos: { lat: number; lng: number }, base: number, radiusM: number, extra: Partial<HeatSource> = {}): HeatSource => ({
  id, name, type, ...pos, base, radiusM, ...extra,
});

export const HEAT_SOURCES: HeatSource[] = [
  // --- residential: өглөө гарах, орой буцах хотхонууд ---
  src('res-yarmag', 'Яармаг / Хүннү', 'residential', uz('yarmag'), 0.9, 1500),
  src('res-zaisan', 'Зайсан', 'residential', uz('zaisan'), 0.85, 1100),
  src('res-bayanmongol', 'Баянмонгол / Энканто', 'residential', uz('bayanmongol'), 0.8, 900),
  src('res-34', '3,4-р хороолол', 'residential', uz('khoroolol_34'), 1, 1000),
  src('res-1kh', '1-р хороолол', 'residential', { lat: 47.9152, lng: 106.839 }, 0.9, 1000, { approx: true }),
  src('res-13', '13-р хороолол', 'residential', uz('sansar_13'), 0.9, 900),
  src('res-sansar', 'Сансар', 'residential', { lat: 47.9265, lng: 106.939 }, 0.8, 800, { approx: true }),
  src('res-10', '10-р хороолол', 'residential', dz('transit-10'), 0.85, 800),
  src('res-5shar', '5 шар / Толгойт', 'residential', uz('tavanshar'), 0.75, 1500),
  src('res-officer', 'Офицерууд / Ботаник', 'residential', uz('officer_botanic'), 0.8, 1300),

  // --- office_central: оффис, их сургуулийн төв зурвас ---
  src('off-square', 'Сүхбаатарын талбай', 'office_central', uz('center'), 1, 800),
  src('off-central-tower', 'Central Tower', 'office_central', { lat: 47.9178, lng: 106.9203 }, 0.9, 500, { approx: true }),
  src('off-shangrila', 'Шангри-Ла зурвас', 'office_central', venue('Шангри-Ла'), 0.9, 600),
  src('off-bluesky', 'Blue Sky / Энхтайвны өргөн чөлөө', 'office_central', dz('banquet-bluesky'), 0.85, 500),
  src('off-seoul', 'Сөүлийн гудамж', 'office_central', dz('night-seoul'), 0.75, 600),
  src('off-peace-uid', 'Энхтайвны өргөн чөлөө (УИД)', 'office_central', { lat: 47.9173, lng: 106.9056 }, 0.85, 600, { approx: true }),
  src('off-peace-bagshiin', 'Энхтайвны өргөн чөлөө (Багшийн дээд)', 'office_central', dz('transit-bagshiin'), 0.8, 600),
  src('off-num', 'МУИС / ШУТИС', 'office_central', { lat: 47.9228, lng: 106.9205 }, 0.75, 600, { approx: true }),
  src('off-mubis', 'МУБИС', 'office_central', venue('МУБИС'), 0.65, 500),
  src('off-120', '120 мянгат', 'office_central', dz('transit-120'), 0.7, 700),

  // --- markets_malls ---
  src('mkt-narantuul', 'Нарантуул', 'markets_malls', dz('market-narantuul'), 1, 900, { closedDow: 2 }),
  src('mkt-dunjingarav', 'Дүнжингарав', 'markets_malls', dz('market-dunjingarav'), 0.8, 700, { closedDow: 1 }),
  src('mkt-bars', 'Барс', 'markets_malls', dz('market-bars'), 0.7, 600),
  src('mkt-kharkhorin', 'Хархорин', 'markets_malls', dz('market-kharkhorin'), 0.75, 700),
  src('mkt-100ail', '100 айл', 'markets_malls', dz('market-100ail'), 0.65, 700),
  src('mkt-misheel', 'Мишээл Экспо', 'markets_malls', { lat: 47.892, lng: 106.884 }, 0.7, 700, { approx: true }),
  src('mkt-shangrila-mall', 'Шангри-Ла Молл', 'markets_malls', venue('Шангри-Ла'), 0.85, 500),
  src('mkt-uid', 'УИД', 'markets_malls', { lat: 47.9173, lng: 106.9056 }, 0.9, 500, { approx: true }),
  src('mkt-sunday', 'Sunday Plaza / 3,4-р хороолол худалдаа', 'markets_malls', dz('transit-3-4'), 0.75, 600),
  src('mkt-hunnu', 'Хүннү Молл', 'markets_malls', { lat: 47.869, lng: 106.848 }, 0.75, 700, { approx: true }),
  src('mkt-emart-chinggis', 'Emart Чингис', 'markets_malls', dz('emart-chinggis'), 0.7, 500),
  src('mkt-emart-khoroolol', 'Emart Хороолол', 'markets_malls', dz('emart-khoroolol'), 0.7, 500),
  src('mkt-emart-khanuul', 'Emart Хан-Уул', 'markets_malls', dz('emart-khanuul'), 0.7, 500),
  src('mkt-emart-dragon', 'Emart Драгон', 'markets_malls', dz('emart-dragon'), 0.65, 500),

  // --- medical_service ---
  src('med-gssut', 'ГССҮТ', 'medical_service', dz('med-gssut'), 0.9, 500),
  src('med-ehemut', 'ЭХЭМҮТ', 'medical_service', dz('med-ehemut'), 0.85, 500),
  src('med-1', 'Улсын 1-р эмнэлэг', 'medical_service', dz('med-1'), 0.9, 500),
  src('med-3', 'Улсын 3-р эмнэлэг', 'medical_service', dz('med-3'), 0.8, 500),
  src('med-intermed', 'Интермед', 'medical_service', dz('med-intermed'), 0.7, 500),
  src('svc-dragon', 'Драгон төрийн нэг цэг', 'medical_service', hub('dragon_bus'), 0.6, 600),
  src('svc-misheel', 'Мишээл төрийн нэг цэг', 'medical_service', { lat: 47.892, lng: 106.884 }, 0.6, 600, { approx: true }),

  // --- nightlife ---
  src('ngt-seoul', 'Сөүлийн гудамж', 'nightlife', dz('night-seoul'), 1, 600),
  src('ngt-circus', 'Цирк орчим', 'nightlife', dz('night-circus'), 0.85, 550),
  src('ngt-13', '13-р хороолол шөнийн бүс', 'nightlife', dz('night-13'), 0.8, 600),
  src('ngt-zaisan', 'Зайсан паб / лоунж', 'nightlife', dz('night-zaisan'), 0.75, 600),
  src('ngt-34-karaoke', '3,4-р хороолол караоке', 'nightlife', dz('transit-3-4'), 0.7, 600),
  src('ngt-crocus', 'Crocus Event Hall', 'nightlife', venue('Crocus Event Hall'), 0.9, 500, { banquet: true }),
  src('ngt-shangrila', 'Shangri-La Ballroom', 'nightlife', venue('Шангри-Ла'), 0.9, 500, { banquet: true }),
  src('ngt-bluesky', 'Blue Sky Tower', 'nightlife', dz('banquet-bluesky'), 0.8, 450, { banquet: true }),
  src('ngt-corporate', 'Corporate Convention', 'nightlife', venue('Corporate Hotel & Convention Centre'), 0.85, 500, { banquet: true }),
  src('ngt-ubpalace', 'UB Palace', 'nightlife', venue('UB Palace'), 0.9, 500, { banquet: true }),
  src('ngt-ugarena', 'UG Arena', 'nightlife', venue('UG Arena'), 0.8, 500, { banquet: true }),

  // --- transit ---
  src('trn-vokzal', 'Вокзал', 'transit', hub('vokzal'), 1, 600),
  src('trn-dragon', 'Драгон авто вокзал', 'transit', hub('dragon_bus'), 0.9, 650),
  src('trn-tenger', 'Тэнгэр плаза авто вокзал', 'transit', hub('tenger_bus'), 0.8, 600),
  src('trn-sapporo', 'Саппоро', 'transit', dz('transit-sapporo'), 0.75, 500),
  src('trn-10', '10-р хороолол', 'transit', dz('transit-10'), 0.7, 500),
  src('trn-34', '3,4-р хороолол', 'transit', dz('transit-3-4'), 0.75, 500),
  src('trn-bagshiin', 'Багшийн дээд', 'transit', dz('transit-bagshiin'), 0.7, 500),
  src('trn-120', '120 мянгат', 'transit', dz('transit-120'), 0.7, 500),
  src('trn-officer', 'Офицеруудын ордон', 'transit', dz('transit-officer'), 0.7, 500),
];

/** Үе бүрд төрөл тус бүрийн жин: 1 = хүчтэй, 0.5–0.7 = дунд, 0 = харагдахгүй. */
export const PERIOD_MIX: Record<HeatPeriod, Record<LandUse, number>> = {
  early: { residential: 0.1, office_central: 0, markets_malls: 0, medical_service: 0.05, nightlife: 0, transit: 0.5 },
  morning: { residential: 1, office_central: 0.25, markets_malls: 0.1, medical_service: 0.3, nightlife: 0, transit: 0.6 },
  day: { residential: 0.15, office_central: 1, markets_malls: 0.6, medical_service: 0.95, nightlife: 0, transit: 0.35 },
  weekend_day: { residential: 0.25, office_central: 0.3, markets_malls: 1, medical_service: 0.5, nightlife: 0, transit: 0.3 },
  evening: { residential: 0.3, office_central: 0.9, markets_malls: 0.9, medical_service: 0.25, nightlife: 0.35, transit: 0.85 },
  night: { residential: 0.1, office_central: 0, markets_malls: 0, medical_service: 0.1, nightlife: 0.8, transit: 0.35 },
};

const hm = (h: number, m = 0) => h * 60 + m;

/**
 * УБ-ын цаг, гарагаар үеийг тодорхойлно:
 *  шөнө 21:30–04:59 · өглөө эрт 05:00–06:59 · амралтын өдөр (Бя, Ня) 11:00–19:30 ·
 *  өглөө 07:00–09:59 (амралтын өдөр 10:59 хүртэл) · өдөр (ажлын) 10:00–16:59 · орой 17:00–21:29.
 */
export function heatPeriod(now: number): HeatPeriod {
  const m = ubMinuteOfDay(now);
  const weekend = ubDate(now).dow >= 6;
  if (m >= hm(21, 30) || m < hm(5)) return 'night';
  if (m < hm(7)) return 'early';
  if (weekend && m >= hm(11) && m <= hm(19, 30)) return 'weekend_day';
  if (m < hm(10) || (weekend && m < hm(11))) return 'morning';
  if (m < hm(17)) return 'day';
  return 'evening';
}

export interface HeatPoint {
  id: string;
  name: string;
  type: LandUse;
  lat: number;
  lng: number;
  /** 0..1 */
  weight: number;
  radiusM: number;
}

export interface UbHeatmap {
  period: HeatPeriod;
  periodLabel: string;
  points: HeatPoint[];
}

/** Үүнээс бага жинтэй цэг зурагдахгүй. */
export const MIN_HEAT_WEIGHT = 0.05;
const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/**
 * Одоогийн цагийн нягтаршлын тойм.
 *  — Нарантуул Мягмарт, Дүнжингарав Даваад жин 0;
 *  — шөнийн цэнгээн Баасан, Бямбын шөнө болон 12/01–01/05-нд хүчтэй; шинэ жилийн танхимууд зөвхөн тэр үед;
 *  — дамжин суух / буудлын цэгүүд автобус зогссоны дараа (22:15–00:45) эсвэл хүйтэн (≤ −25°C) / цастай үед хүчтэй.
 */
export function ubHeatmap(now: number, weather?: UbWeather | null): UbHeatmap {
  const period = heatPeriod(now);
  const mix = PERIOD_MIX[period];
  const today = ubDate(now);
  // Шөнө дундаас хойших цаг өмнөх оройн «шөнө»-д хамаарна (Баасны шөнө = Бямбын 02:00).
  const nightAnchor = period === 'night' && ubMinuteOfDay(now) < hm(5) ? ubDateOfDay(today.day - 1) : today;
  const friSat = nightAnchor.dow === 5 || nightAnchor.dow === 6;
  const season = inBanquetSeason(nightAnchor);
  const transitBoost = isPostBusCutoff(now) || isSevereWeather(weather);

  const points: HeatPoint[] = [];
  for (const s of HEAT_SOURCES) {
    let weight = s.base * mix[s.type];
    if (s.closedDow === today.dow) weight = 0;
    if (s.type === 'nightlife') {
      if (s.banquet && !(season || friSat)) weight = 0;
      else if (friSat || season) weight *= 1.25;
    }
    if (s.type === 'transit' && transitBoost) weight = Math.max(weight, s.base * 0.75) * 1.25;
    weight = clamp01(weight);
    if (weight < MIN_HEAT_WEIGHT) continue;
    points.push({ id: s.id, name: s.name, type: s.type, lat: s.lat, lng: s.lng, weight: Math.round(weight * 1000) / 1000, radiusM: s.radiusM });
  }
  return { period, periodLabel: HEAT_PERIOD_LABEL[period], points };
}

/** Радарын тайлбар: «Тойм · Өдөр · Оффис ба үйлчилгээ». */
export function heatLegend(h: Pick<UbHeatmap, 'periodLabel'>): string {
  return `Тойм · ${h.periodLabel}`;
}

// ---------------------------------------------------------------------------
// Дулааны өнгө (CanvasHeatLayer ашиглана)
// ---------------------------------------------------------------------------

/** Харанхуй газрын зурагт тохирсон палитр: зөөлөн шар → дулаан улбар шар → шүрэн улаан. */
export const THERMAL_STOPS: { t: number; rgb: [number, number, number] }[] = [
  { t: 0, rgb: [251, 191, 36] },
  { t: 0.5, rgb: [249, 115, 22] },
  { t: 1, rgb: [239, 68, 68] },
];

/** 0..1 эрчим → RGB. */
export function thermalColor(t: number): [number, number, number] {
  const x = clamp01(t);
  for (let i = 1; i < THERMAL_STOPS.length; i++) {
    const a = THERMAL_STOPS[i - 1];
    const b = THERMAL_STOPS[i];
    if (x <= b.t) {
      const k = (x - a.t) / (b.t - a.t);
      return [0, 1, 2].map((c) => Math.round(a.rgb[c] + (b.rgb[c] - a.rgb[c]) * k)) as [number, number, number];
    }
  }
  return THERMAL_STOPS[THERMAL_STOPS.length - 1].rgb;
}
