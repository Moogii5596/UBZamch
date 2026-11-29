/**
 * Тээврийн зангилааны ирэлтийн радар: вокзал, хот хоорондын автобусны буудлууд, Хөшигийн хөндийн нисэх буудал.
 * Скрэйпинг байхгүй — админы засдаг `ubzamch_transport_schedules`-ийн мөрүүдийг Улаанбаатарын (+08:00) цагаар
 * радарын төлөв болгоно. Цэвэр функцүүд (сүлжээ, DOM хэрэглэхгүй).
 */
import { DAY_MS, MIN_MS, SURGE_ORDER, fmtHHMM, parseHHMM, ubDateOfDay, ubDayNumber, type SurgeState, type UbDate } from './ubTime.js';
import { UBN_SEASONAL_ARRIVALS } from './data/ubnSeasonalArrivals.js';
import { estimateFlightCrowd } from './crowdEstimates.js';

export type HubId = 'vokzal' | 'dragon_bus' | 'tenger_bus' | 'airport';
export type TransportType = 'train' | 'bus' | 'flight';

export interface TransportHub {
  id: HubId;
  name: string;
  shortName: string;
  /** Энэ зангилаанд анхдагчаар сонгогдох тээврийн төрөл. */
  defaultType: TransportType;
  lat: number;
  lng: number;
}

export const TRANSPORT_HUBS: TransportHub[] = [
  { id: 'vokzal', name: 'Улаанбаатар өртөө (Вокзал)', shortName: 'Вокзал', defaultType: 'train', lat: 47.9073, lng: 106.8838 },
  { id: 'dragon_bus', name: 'Драгон авто вокзал', shortName: 'Драгон', defaultType: 'bus', lat: 47.9112, lng: 106.8217 },
  { id: 'tenger_bus', name: 'Тэнгэр плаза авто вокзал', shortName: 'Тэнгэр', defaultType: 'bus', lat: 47.9131, lng: 106.9785 },
  { id: 'airport', name: 'Чингис хаан ОУНБ (Хөшигийн хөндий)', shortName: 'Нисэх', defaultType: 'flight', lat: 47.6469, lng: 106.8198 },
];

export const HUB_IDS: HubId[] = TRANSPORT_HUBS.map((h) => h.id);
export const TRANSPORT_TYPES: TransportType[] = ['train', 'bus', 'flight'];
export const TRANSPORT_TYPE_LABEL: Record<TransportType, string> = { train: 'Галт тэрэг', bus: 'Автобус', flight: 'Нислэг' };

export function hubById(id: string): TransportHub | null {
  return TRANSPORT_HUBS.find((h) => h.id === id) ?? null;
}

export interface TransportSchedule {
  id: string;
  hubId: HubId;
  transportType: TransportType;
  label: string;
  /** "HH:MM", УБ-ын цаг. */
  startTime: string;
  /** null = яг ирэх цаг (галт тэрэг, нислэг); утгатай = ирэлтийн цонх (автобус). */
  endTime: string | null;
  /** 1 = Даваа … 7 = Ням */
  daysOfWeek: number[];
  crowd: number;
  demand: 'high' | 'medium';
  isEstimated: boolean;
  isActive: boolean;
  notes: string | null;
  /** Хүчинтэй хугацаа (YYYY-MM-DD, хоёулаа багтана). Байхгүй бол хугацаагүй. */
  validFrom?: string | null;
  validTo?: string | null;
  /** Нислэг: «MGL138», хаанаас, авиа компани, дотоод эсэх. */
  flightNo?: string | null;
  origin?: string | null;
  airline?: string | null;
  domestic?: boolean;
}

/** УБ-ын хуанлийн өдөр «YYYY-MM-DD». */
export function ubIsoDate(d: Pick<UbDate, 'year' | 'month' | 'date'>): string {
  return `${d.year}-${String(d.month).padStart(2, '0')}-${String(d.date).padStart(2, '0')}`;
}

/** Тухайн өдөр энэ мөр явах уу: гараг + хүчинтэй хугацаа. */
export function runsOn(s: Pick<TransportSchedule, 'daysOfWeek' | 'validFrom' | 'validTo'>, d: UbDate): boolean {
  if (!s.daysOfWeek.includes(d.dow)) return false;
  const iso = ubIsoDate(d);
  if (s.validFrom && iso < s.validFrom) return false;
  if (s.validTo && iso > s.validTo) return false;
  return true;
}

/** Буухаас хэдэн минутын өмнө улбар шар асах · буусны дараа хэдэн минут «гааль» · оргил хэдэн минут үргэлжлэх. */
export interface WaveTiming {
  preMin: number;
  bufferMin: number;
  peakMin: number;
}

/** Зорчигчид буусны дараа 30–45 минутад гаалиар гарч ирнэ. */
export const FLIGHT_EXIT_FROM_MIN = 30;
export const FLIGHT_EXIT_TO_MIN = 45;
/** @deprecated FLIGHT_EXIT_FROM_MIN-ийн хуучин нэр. */
export const FLIGHT_BUFFER_MIN = FLIGHT_EXIT_FROM_MIN;
export const WAVE_TIMING: Record<TransportType, WaveTiming> = {
  flight: { preMin: 5, bufferMin: FLIGHT_EXIT_FROM_MIN, peakMin: FLIGHT_EXIT_TO_MIN - FLIGHT_EXIT_FROM_MIN },
  train: { preMin: 30, bufferMin: 0, peakMin: 25 },
  bus: { preMin: 30, bufferMin: 0, peakMin: 25 },
};

export interface WaveStatus {
  state: SurgeState;
  /** Ирэх / буух цаг (ms). */
  arrivalAt: number;
  peakFrom: number;
  /** Оргилын сүүлийн минут (багтана). */
  peakTo: number;
  /** Буух цагаас хойших минут (өмнө бол сөрөг). */
  minutesSinceArrival: number;
  /** Оргил эхлэх хүртэлх минут (оргил үед 0). */
  minutesToPeak: number;
  text: string;
}

function windowOf(s: TransportSchedule, midnight: number): { arrivalAt: number; peakFrom: number; peakTo: number; surgeFrom: number } | null {
  const start = parseHHMM(s.startTime);
  if (start === null) return null;
  let end = parseHHMM(s.endTime);
  if (end !== null && end <= start) end += 1440; // шөнө дунд давсан цонх
  const t = WAVE_TIMING[s.transportType];
  const arrivalAt = midnight + start * MIN_MS;
  const peakFromMin = start + t.bufferMin;
  // Цонхтой бол цонхны турш (нислэгт сүүлийн буултын дараах гааль + гарах хугацаа нэмэгдэнэ); үгүй бол тогтмол хугацаа.
  const peakToMin = end === null ? peakFromMin + t.peakMin : end + t.bufferMin + (t.bufferMin > 0 ? t.peakMin : 0);
  return {
    arrivalAt,
    surgeFrom: midnight + (start - t.preMin) * MIN_MS,
    peakFrom: midnight + peakFromMin * MIN_MS,
    peakTo: midnight + peakToMin * MIN_MS,
  };
}

function waveText(s: TransportSchedule, state: SurgeState, sinceArrival: number): string {
  const range = s.endTime ? `${s.startTime}–${s.endTime}` : s.startTime;
  if (s.transportType === 'flight') {
    const who = s.flightNo ? `${s.flightNo}${s.origin ? ` ${s.origin}` : ''} · ` : '';
    if (state === 'peak') return `${who}Зорчигчид гарч ирж байна · Холын дуудлага`;
    return who + (sinceArrival < 0 ? `${-sinceArrival} мин дараа бууна · ${s.startTime}` : 'Буусан · гаалиар гарч байна');
  }
  if (s.transportType === 'train') {
    if (state === 'peak') return 'Галт тэрэг ирлээ · Зорчигчид бууж байна';
    return `${-sinceArrival} мин дараа ирнэ · ${s.startTime}`;
  }
  if (state === 'peak') return s.endTime ? `Автобус бууж байна · ${range}` : 'Автобус ирлээ · Зорчигчид бууж байна';
  return `${-sinceArrival} мин дараа буулт эхэлнэ · ${s.startTime}`;
}

/**
 * Нэг мөрийн одоогийн төлөв. Өчигдөр / өнөөдөр / маргаашийн давталтыг шалгана (01:15-ын буултын оргил,
 * 23:50-д ирэх галт тэрэгний өмнөх анхааруулга зэрэг шөнө дунд давсан тохиолдлууд).
 * Идэвхгүй мөр, тухайн гарагт явдаггүй давталт → null.
 */
export function waveStatus(s: TransportSchedule, now: number): WaveStatus | null {
  if (!s.isActive) return null;
  const today = ubDayNumber(now);
  let best: WaveStatus | null = null;
  for (const day of [today - 1, today, today + 1]) {
    const d = ubDateOfDay(day);
    if (!runsOn(s, d)) continue;
    const w = windowOf(s, d.midnight);
    if (!w) return null;
    const since = Math.floor((now - w.arrivalAt) / MIN_MS);
    const sincePeak = Math.floor((now - w.peakFrom) / MIN_MS);
    let state: SurgeState = 'idle';
    if (sincePeak >= 0 && now < w.peakTo + MIN_MS) state = 'peak';
    else if (now >= w.surgeFrom && sincePeak < 0) state = 'surge';
    if (state === 'idle') continue;
    const status: WaveStatus = {
      state,
      arrivalAt: w.arrivalAt,
      peakFrom: w.peakFrom,
      peakTo: w.peakTo,
      minutesSinceArrival: since,
      minutesToPeak: state === 'peak' ? 0 : Math.max(1, Math.ceil((w.peakFrom - now) / MIN_MS)),
      text: waveText(s, state, since),
    };
    if (!best || SURGE_ORDER[status.state] < SURGE_ORDER[best.state]) best = status;
  }
  return best;
}

/** Мөрийн дараагийн ирэх цаг (одооноос хойш), 8 хоногийн дотор. */
export function nextArrival(s: TransportSchedule, now: number): number | null {
  const start = parseHHMM(s.startTime);
  if (!s.isActive || start === null) return null;
  const today = ubDayNumber(now);
  for (let day = today; day <= today + 7; day++) {
    const d = ubDateOfDay(day);
    if (!runsOn(s, d)) continue;
    const at = d.midnight + start * MIN_MS;
    if (at > now) return at;
  }
  return null;
}

export interface HubArrival {
  schedule: TransportSchedule;
  at: number;
}

export interface HubPin {
  id: string;
  hub: TransportHub;
  state: SurgeState;
  /** Картын үндсэн мөр. */
  text: string;
  /** Одоо идэвхтэй (улбар шар / ногоон) давалгаа. */
  active: { schedule: TransportSchedule; status: WaveStatus } | null;
  /** Удахгүй ирэх давалгаанууд, цагаар эрэмбэлсэн. */
  upcoming: HubArrival[];
  /** Идэвхтэй давалгааны, эсвэл дараагийн ирэлтийн хүний тоо. */
  crowd: number | null;
  scheduleCount: number;
  /** Сүүлийн 30 минутын «Үнэн байна» тоо; ≥ 2 бол тайван цэг ногоон болно (shared/liveSignals.ts). */
  confirmCount?: number;
  driverConfirmed?: boolean;
}

function ubDayLabel(ms: number, now: number): string {
  const diff = ubDayNumber(ms) - ubDayNumber(now);
  if (diff <= 0) return 'Өнөөдөр';
  if (diff === 1) return 'Маргааш';
  const d = ubDateOfDay(ubDayNumber(ms));
  return `${d.month}/${String(d.date).padStart(2, '0')}`;
}

export function arrivalLabel(a: HubArrival, now: number): string {
  const day = ubDayLabel(a.at, now);
  const end = a.schedule.endTime ? `–${a.schedule.endTime}` : '';
  return `${day} · ${fmtHHMM((a.at - ubDateOfDay(ubDayNumber(a.at)).midnight) / MIN_MS)}${end}`;
}

/**
 * Зангилаа бүрийн радарын цэг. Идэвхтэй мөргүй зангилаа буцахгүй (газрын зурагт хоосон цэг гаргахгүй).
 * Идэвхтэй нь түрүүнд эрэмбэлэгдэнэ.
 */
export function buildHubPins(schedules: TransportSchedule[], now: number): HubPin[] {
  const pins: HubPin[] = [];
  for (const hub of TRANSPORT_HUBS) {
    const rows = schedules.filter((s) => s.hubId === hub.id && s.isActive);
    if (rows.length === 0) continue;
    let active: HubPin['active'] = null;
    for (const schedule of rows) {
      const status = waveStatus(schedule, now);
      if (!status) continue;
      const better =
        !active ||
        SURGE_ORDER[status.state] < SURGE_ORDER[active.status.state] ||
        (status.state === active.status.state && schedule.crowd > active.schedule.crowd);
      if (better) active = { schedule, status };
    }
    const upcoming = rows
      .map((schedule) => ({ schedule, at: nextArrival(schedule, now) }))
      .filter((a): a is HubArrival => a.at !== null && a.at - now <= 2 * DAY_MS)
      .sort((a, b) => a.at - b.at);
    const next = upcoming[0] ?? null;
    pins.push({
      id: `hub:${hub.id}`,
      hub,
      state: active?.status.state ?? 'idle',
      text: active ? active.status.text : next ? `Дараагийн ирэлт: ${arrivalLabel(next, now)}` : 'Ойрын хуваарь бүртгэгдээгүй',
      active,
      upcoming,
      crowd: active?.schedule.crowd ?? next?.schedule.crowd ?? null,
      scheduleCount: rows.length,
    });
  }
  return pins.sort((a, b) => SURGE_ORDER[a.state] - SURGE_ORDER[b.state]);
}

// ---------------------------------------------------------------------------
// DB мөр ↔ TransportSchedule
// ---------------------------------------------------------------------------

export interface TransportRow {
  id: string;
  hub_id: string;
  transport_type: string;
  label: string;
  start_time: string;
  end_time: string | null;
  days_of_week: number[] | null;
  crowd_estimate: number | null;
  demand_level: string | null;
  is_estimated: boolean | null;
  is_active: boolean | null;
  notes: string | null;
  valid_from?: string | null;
  valid_to?: string | null;
  flight_no?: string | null;
  origin?: string | null;
  airline?: string | null;
  is_domestic?: boolean | null;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const isoOrNull = (v: string | null | undefined) => (v && ISO_DATE.test(v.slice(0, 10)) ? v.slice(0, 10) : null);

/** Танигдахгүй зангилаа / төрөл / цагтай мөрийг алгасна (null). */
export function rowToSchedule(row: TransportRow): TransportSchedule | null {
  if (!HUB_IDS.includes(row.hub_id as HubId) || !TRANSPORT_TYPES.includes(row.transport_type as TransportType)) return null;
  if (parseHHMM(row.start_time) === null) return null;
  const days = (row.days_of_week ?? []).filter((d) => Number.isInteger(d) && d >= 1 && d <= 7);
  return {
    id: row.id,
    hubId: row.hub_id as HubId,
    transportType: row.transport_type as TransportType,
    label: row.label,
    startTime: row.start_time,
    endTime: parseHHMM(row.end_time) === null ? null : row.end_time,
    daysOfWeek: days.length > 0 ? days : [1, 2, 3, 4, 5, 6, 7],
    // Нислэгийн хүний тоо нэг тохиргооноос (shared/crowdEstimates.ts); бусад нь сангийн утга.
    crowd: row.flight_no ? estimateFlightCrowd({ flightNo: row.flight_no, origin: row.origin ?? '', domestic: row.is_domestic ?? false }) : (row.crowd_estimate ?? 300),
    demand: row.demand_level === 'medium' ? 'medium' : 'high',
    isEstimated: row.is_estimated ?? true,
    isActive: row.is_active ?? true,
    notes: row.notes,
    validFrom: isoOrNull(row.valid_from),
    validTo: isoOrNull(row.valid_to),
    flightNo: row.flight_no ?? null,
    origin: row.origin ?? null,
    airline: row.airline ?? null,
    domestic: row.is_domestic ?? false,
  };
}

const ALL_DAYS = [1, 2, 3, 4, 5, 6, 7];
const seed = (id: string, hubId: HubId, transportType: TransportType, label: string, startTime: string, endTime: string | null, crowd: number, demand: 'high' | 'medium', notes: string | null = null, isEstimated = true): TransportSchedule => ({
  id: `default:${id}`, hubId, transportType, label, startTime, endTime, daysOfWeek: ALL_DAYS, crowd, demand, isEstimated, isActive: true, notes,
});

/**
 * Чингис хаан ОУНБ-ын улирлын бодит ирэх нислэг (Layer A) — migration 0020-той ижил өгөгдөл, Supabase хүрэхгүй үед.
 * Тооцоолсон 3 давалгааг сольсон.
 */
export const DEFAULT_AIRPORT_FLIGHTS: TransportSchedule[] = UBN_SEASONAL_ARRIVALS.map((r) => ({
  id: `ubn:${r.flightNo}:${r.startTime}:${r.validFrom}:${r.daysOfWeek.join('')}`,
  hubId: 'airport',
  transportType: 'flight',
  label: `${r.flightNo} · ${r.origin}`,
  startTime: r.startTime,
  endTime: null,
  daysOfWeek: r.daysOfWeek,
  crowd: estimateFlightCrowd(r),
  demand: r.domestic ? 'medium' : 'high',
  isEstimated: false,
  isActive: true,
  notes: 'Улирлын хуваарь · Чингис хаан ОУНБ',
  validFrom: r.validFrom,
  validTo: r.validTo,
  flightNo: r.flightNo,
  origin: r.origin,
  airline: r.airline,
  domestic: r.domestic,
}));

/**
 * Сангаас ирсэн хуваарьт бодит нислэгийн мөр (flight_no-той) нэг ч байхгүй бол (migration 0020 хэрэгжээгүй)
 * нисэх буудлын хуучин тооцоолсон мөрүүдийг улирлын бодит хуваариар орлуулна — тооцоог нислэг мэт харуулахгүй.
 */
export function withSeasonalAirport(schedules: TransportSchedule[]): TransportSchedule[] {
  if (schedules.some((s) => s.hubId === 'airport' && s.flightNo)) return schedules;
  return [...schedules.filter((s) => s.hubId !== 'airport'), ...DEFAULT_AIRPORT_FLIGHTS];
}

/** Нислэгийн нэг буулт: хуваарийн цаг ба зорчигч гарах цонх (буусны дараа 30–45 мин). */
export interface FlightArrival {
  schedule: TransportSchedule;
  /** Хуваарийн буух цаг (ms). */
  scheduledAt: number;
  exitFrom: number;
  exitTo: number;
}

/**
 * Нисэх буудлын ирэх нислэгүүд: зорчигч гарах цонх нь хараахан дуусаагүй (буугаад 45 мин болоогүй),
 * `aheadMin` минутын дотор буух. Хуваарийн цагаар эрэмбэлсэн.
 */
export function upcomingFlights(schedules: TransportSchedule[], now: number, aheadMin = 12 * 60): FlightArrival[] {
  const out: FlightArrival[] = [];
  const today = ubDayNumber(now);
  for (const s of schedules) {
    if (!s.isActive || s.hubId !== 'airport' || s.transportType !== 'flight') continue;
    const start = parseHHMM(s.startTime);
    if (start === null) continue;
    for (const day of [today - 1, today, today + 1]) {
      const d = ubDateOfDay(day);
      if (!runsOn(s, d)) continue;
      const scheduledAt = d.midnight + start * MIN_MS;
      const exitTo = scheduledAt + FLIGHT_EXIT_TO_MIN * MIN_MS;
      if (exitTo <= now || scheduledAt - now > aheadMin * MIN_MS) continue;
      out.push({ schedule: s, scheduledAt, exitFrom: scheduledAt + FLIGHT_EXIT_FROM_MIN * MIN_MS, exitTo });
    }
  }
  return out.sort((a, b) => a.scheduledAt - b.scheduledAt || (a.schedule.flightNo ?? '').localeCompare(b.schedule.flightNo ?? ''));
}

/** Тэнгэр плаза авто вокзалын анхдагч 2 цонх (тооцоолсон; migration 0013-ийн seed-тэй ижил). */
export const DEFAULT_TENGER_WINDOWS: TransportSchedule[] = [
  seed('tenger-1', 'tenger_bus', 'bus', 'Зүүн ба говийн шөнийн автобус', '06:00', '09:00', 250, 'high'),
  seed('tenger-2', 'tenger_bus', 'bus', 'Хэнтий, Дорнод, говийн оройн буулт', '18:00', '21:30', 250, 'high'),
];

/**
 * Улаанбаатар өртөөнд ирэх зорчигчийн галт тэрэг — УБТЗ eticket-ээс татсан бодит хуваарь
 * (scripts/scrape-ubtz.mjs → scripts/ubtz-report.md, 2026-11-29). Бүгд өдөр бүр явдаг.
 * №264 ба №311 Дарханд нийлж 06:15-д хамт ирнэ. Migration 0025-ийн seed-тэй ижил.
 */
export const DEFAULT_VOKZAL_TRAINS: TransportSchedule[] = [
  seed('vokzal-264', 'vokzal', 'train', '№264 Сүхбаатар → УБ', '06:15', null, 300, 'high', 'Дарханаар; №311-тэй нийлж ирнэ', false),
  seed('vokzal-311', 'vokzal', 'train', '№311 Эрдэнэт → УБ', '06:15', null, 300, 'high', 'Дарханаар; №264-тэй нийлж ирнэ', false),
  seed('vokzal-285', 'vokzal', 'train', '№285 Сайншанд → УБ', '07:05', null, 250, 'medium', 'Чойр, Баянаар', false),
  seed('vokzal-275', 'vokzal', 'train', '№275 Замын-Үүд → УБ', '09:20', null, 450, 'high', 'Сайншанд, Чойроор', false),
  seed('vokzal-272', 'vokzal', 'train', '№272 Сүхбаатар → УБ', '15:20', null, 350, 'medium', 'Дарханаар, өдрийн галт тэрэг', false),
];

/**
 * Вокзалд ирэх олон улсын галт тэрэг — УБТЗ-ын албан ёсны PDF хуваарь (ubtz.mn/file/14.pdf). Migration 0026-тай ижил.
 * №21/№33: Эрээнээс даваа, баасан гарч УБ-т мягмар, бямба 10:25-д; №23: Бээжингээс бямба гарч УБ-т ням 14:35-д.
 */
export const DEFAULT_VOKZAL_INTERNATIONAL: TransportSchedule[] = [
  { ...seed('vokzal-21', 'vokzal', 'train', '№21 Эрээн → УБ', '10:25', null, 200, 'medium', 'Олон улсын; Замын-Үүдээр', false), daysOfWeek: [2, 6] },
  { ...seed('vokzal-33', 'vokzal', 'train', '№33 Хөххот → УБ', '10:25', null, 200, 'medium', 'Олон улсын; Эрээнээс №21-тэй хамт', false), daysOfWeek: [2, 6] },
  { ...seed('vokzal-23', 'vokzal', 'train', '№23 Бээжин → УБ', '14:35', null, 250, 'medium', 'Олон улсын; Бээжингээс бямба гарагт гарна', false), daysOfWeek: [7] },
];

/** Хуваарь табын галт тэрэгний мөр: «№264 Сүхбаатар → УБ» label-аас дугаар, гарах өртөөг салгана. */
export interface VokzalTrain {
  id: string;
  trainNo: string;
  from: string;
  /** Дараагийн ирэх цаг (ms). */
  eta: number;
}

const TRAIN_LABEL_RE = /^(№\s*\d+)\s+(.+?)\s*→/;

/** Вокзалын идэвхтэй галт тэрэгний мөрүүд → ирэх дарааллаар эрэмбэлсэн дараагийн ирэлтүүд. */
export function vokzalTrains(schedules: TransportSchedule[], now: number): VokzalTrain[] {
  const out: VokzalTrain[] = [];
  for (const s of schedules) {
    if (s.hubId !== 'vokzal' || s.transportType !== 'train' || !s.isActive) continue;
    const eta = nextArrival(s, now);
    if (eta === null) continue;
    const m = s.label.match(TRAIN_LABEL_RE);
    out.push({ id: s.id, trainNo: m ? m[1].replace(/\s+/g, '') : '', from: m ? m[2] : s.label, eta });
  }
  return out.sort((a, b) => a.eta - b.eta || a.trainNo.localeCompare(b.trainNo));
}

/** Supabase холбогдоогүй үед (демо горим) ашиглах анхдагч хуваарь — migration-ийн seed-тэй ижил. */
export const DEFAULT_TRANSPORT_SCHEDULES: TransportSchedule[] = [
  ...DEFAULT_VOKZAL_TRAINS,
  ...DEFAULT_VOKZAL_INTERNATIONAL,
  seed('dragon-1', 'dragon_bus', 'bus', 'Баруун аймгуудын шөнийн автобус', '06:00', '09:00', 300, 'high', 'Даваа өглөө ачаалал өндөр'),
  seed('dragon-2', 'dragon_bus', 'bus', 'Ойрын аймгуудын өдрийн буулт', '13:00', '16:00', 200, 'medium'),
  seed('dragon-3', 'dragon_bus', 'bus', 'Дархан, Эрдэнэт, Булган оройн буулт', '18:30', '22:00', 350, 'high'),
  ...DEFAULT_TENGER_WINDOWS,
  ...DEFAULT_AIRPORT_FLIGHTS,
];
