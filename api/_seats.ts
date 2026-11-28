/**
 * Суудлын дүүргэлтээс үзэгчийн тоо, эрэлтийн түвшинг ТОЙМЛОН тооцох цэвэр функцүүд.
 *
 * Зарчим:
 *  - Зөвхөн нэвтрэлтгүй, нийтэд харагддаг суудлын төлөвийг уншина.
 *  - Яг «зарагдсан тасалбарын тоо»-г хадгалахгүй, харуулахгүй: хувийг 5%-иар, хүний тоог 10 / 50-аар
 *    тоймлоно (саарал суудалд захиалга, урилга, хаалттай суудал багтдаг тул тоо нь ойролцоо).
 *  - Суудлын зураглалгүй (mapless) эвентэд газрын лавлахын анхдагч тоо хэвээр үлдэнэ.
 */

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && /^\s*\d+(?:\.\d+)?\s*$/.test(v) ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};

export interface SeatStats {
  total: number;
  occupied: number;
}

export type DemandLevel = 'high' | 'medium' | 'low';

export interface Occupancy {
  /** Дүүргэлтийн хувь, 5-ын үржвэрээр. */
  fillPct: number;
  /** Тоймолсон үзэгчийн тоо. */
  crowd: number;
  demand: DemandLevel;
}

// ---------------------------------------------------------------------------
// Тооцоо
// ---------------------------------------------------------------------------

export const roundPct = (pct: number): number => Math.min(100, Math.max(0, Math.round(pct / 5) * 5));

/** Хүний тоог яг биш, тойм болгоно: 500-аас дээш бол 50-аар, доош бол 10-аар. */
export function roundCrowd(n: number): number {
  if (n <= 0) return 0;
  const step = n >= 500 ? 50 : 10;
  return Math.max(step, Math.round(n / step) * step);
}

/** Өндөр: ≥65% эсвэл ≥800 хүн · Дунд: 30–64% эсвэл 250–799 хүн · Бага: бусад. */
export function demandLevel(fillPct: number | null, crowd: number | null): DemandLevel {
  const pct = fillPct ?? 0;
  const people = crowd ?? 0;
  if (pct >= 65 || people >= 800) return 'high';
  if (pct >= 30 || people >= 250) return 'medium';
  return 'low';
}

/**
 * Суудлын тооноос дүүргэлт гаргана. Суудлын нийт тоо найдвартай бол үзэгчийн тоо = эзлэгдсэн суудал;
 * зөвхөн хувь мэдэгдэж байвал газрын багтаамж × хувь.
 */
export function occupancyFromStats(stats: SeatStats, venueCapacity: number | null): Occupancy | null {
  if (!(stats.total >= MIN_CREDIBLE_SEATS) || stats.occupied < 0) return null;
  const fillPct = roundPct((Math.min(stats.occupied, stats.total) / stats.total) * 100);
  const crowd = roundCrowd(Math.min(stats.occupied, stats.total));
  void venueCapacity;
  return { fillPct, crowd, demand: demandLevel(fillPct, crowd) };
}

export function occupancyFromPct(pct: number, venueCapacity: number | null): Occupancy | null {
  if (!(pct >= 0 && pct <= 100) || !venueCapacity) return null;
  const fillPct = roundPct(pct);
  const crowd = roundCrowd((venueCapacity * fillPct) / 100);
  return { fillPct, crowd, demand: demandLevel(fillPct, crowd) };
}

/** Үүнээс цөөн суудалтай хариуг бүрэн зураглал биш гэж үзнэ. */
const MIN_CREDIBLE_SEATS = 20;

/** `no_seatmap`, `no_scheme` зэрэг — суудлын зураглалгүй үзвэр. */
export function isMapless(seatmapType: unknown): boolean {
  return typeof seatmapType === 'string' && /no[_-]?(?:seat)?(?:map|scheme)|mapless|^none$|^general$|^ga$/i.test(seatmapType.trim());
}

// ---------------------------------------------------------------------------
// JSON-оос суудлын тоо унших
// ---------------------------------------------------------------------------

const TOTAL_KEY = /^(?:total|all|max)_?(?:seats?|count|tickets?|quantity|capacity)?$|^(?:seats?|tickets?)_?(?:total|count|all)$|^capacity$|^quantity$|^seat_?count$/i;
const AVAILABLE_KEY = /^(?:available|remaining|free|left|unsold|empty)(?:_?(?:seats?|count|tickets?|quantity))?$|^(?:seats?|tickets?)_?(?:available|remaining|free|left)$/i;
const SOLD_KEY = /^(?:sold|occupied|taken|booked|busy|reserved)(?:_?(?:seats?|count|tickets?|quantity))?$|^(?:seats?|tickets?)_?(?:sold|occupied|taken|booked)$/i;
const PCT_KEY = /^(?:fill|occupancy|occupied|sold)_?(?:pct|percent|percentage|rate)$/i;

/** Нэг объект дээрх нийт / үлдсэн / зарагдсан тоон талбаруудаас суудлын тоо. */
export function seatStatsFromObject(o: Json): SeatStats | null {
  let total: number | null = null;
  let available: number | null = null;
  let sold: number | null = null;
  for (const [k, v] of Object.entries(o)) {
    const n = num(v);
    if (n === null || n < 0) continue;
    if (TOTAL_KEY.test(k)) total ??= n;
    else if (AVAILABLE_KEY.test(k)) available ??= n;
    else if (SOLD_KEY.test(k)) sold ??= n;
  }
  if (total !== null && sold !== null && sold <= total) return { total, occupied: sold };
  if (total !== null && available !== null && available <= total) return { total, occupied: total - available };
  if (available !== null && sold !== null) return { total: available + sold, occupied: sold };
  return null;
}

export function fillPctFromObject(o: Json): number | null {
  for (const [k, v] of Object.entries(o)) {
    const n = num(v);
    if (n !== null && PCT_KEY.test(k) && n >= 0 && n <= 100) return n <= 1 && n > 0 ? n * 100 : n;
  }
  return null;
}

const STATUS_KEYS = ['status', 'state', 'seat_status', 'availability', 'available', 'is_available', 'free', 'is_free', 'sold', 'is_sold', 'occupied', 'is_occupied', 'busy', 'booked', 'reserved', 'disabled', 'closed', 'is_closed', 'blocked'];
const SEAT_HINT_KEYS = ['seat', 'seat_number', 'number', 'num', 'row', 'row_number', 'x', 'y', 'cx', 'cy', 'label', 'place', 'col', 'column'];
const AVAILABLE_BOOL = /^(?:available|is_available|free|is_free)$/;
const OCCUPIED_BOOL = /^(?:sold|is_sold|occupied|is_occupied|busy|booked|reserved|disabled|closed|is_closed|blocked)$/;
const AVAILABLE_WORD = /avail|free|open|empty|vacant|on_?sale|сул|чөлөөт/i;
const OCCUPIED_WORD = /sold|occup|taken|book|reserv|busy|hold|held|lock|close|disab|block|paid|unavail|зарагд|захиал|хаалт/i;

export interface SeatScan {
  stats: SeatStats | null;
  /** Суудал шиг объектын тоо (төлөвийг нь ангилж чадсан эсэхээс үл хамааран). */
  seatObjects: number;
  /** Төлөвийн утгуудын тархалт — ангилж чадаагүй үед оношилгоонд. */
  statusCounts: Record<string, number>;
  /** Нэг суудлын объектын жишээ. */
  sample: Json | null;
}

function classify(o: Json): { key: string; value: string; kind: 'available' | 'occupied' | 'unknown' } | null {
  for (const k of STATUS_KEYS) {
    if (!(k in o)) continue;
    const v = o[k];
    if (typeof v === 'boolean') {
      if (AVAILABLE_BOOL.test(k)) return { key: k, value: String(v), kind: v ? 'available' : 'occupied' };
      if (OCCUPIED_BOOL.test(k)) return { key: k, value: String(v), kind: v ? 'occupied' : 'available' };
    }
    if (typeof v === 'string' && v.trim() !== '') {
      // «unavailable» нь «avail» агуулдаг тул эхлээд эзлэгдсэн эсэхийг шалгана.
      const kind = OCCUPIED_WORD.test(v) ? 'occupied' : AVAILABLE_WORD.test(v) ? 'available' : 'unknown';
      return { key: k, value: v, kind };
    }
    if (typeof v === 'number') return { key: k, value: String(v), kind: 'unknown' };
  }
  return null;
}

/**
 * Суудлын зураглалын JSON-ийг гүйж суудлын тоог гаргана:
 *  - нийт / үлдсэн тоотой бүсийн объектуудыг нийлбэрлэнэ (тэр объектын дотогш орохгүй);
 *  - тус тусын суудлын объектуудыг (`status` + `row` / `seat` / `x` …) төлөвөөр нь тоолно.
 * Төлөв нь тоон код зэрэг тайлагдахгүй бол `stats = null`, тархалтыг нь буцаана.
 */
export function scanSeatJson(json: unknown, maxNodes = 80_000): SeatScan {
  const zone: SeatStats = { total: 0, occupied: 0 };
  let available = 0;
  let occupied = 0;
  let unknown = 0;
  let seatObjects = 0;
  let nodes = 0;
  let sample: Json | null = null;
  const statusCounts: Record<string, number> = {};

  const walk = (node: unknown, depth: number) => {
    if (nodes++ > maxNodes || depth > 8) return;
    if (Array.isArray(node)) {
      for (const el of node) walk(el, depth + 1);
      return;
    }
    if (!isObj(node)) return;

    const direct = seatStatsFromObject(node);
    if (direct && direct.total > 0) {
      zone.total += direct.total;
      zone.occupied += direct.occupied;
      return;
    }
    const hasChildren = Object.values(node).some((v) => Array.isArray(v) || isObj(v));
    if (!hasChildren || SEAT_HINT_KEYS.some((k) => k in node)) {
      const c = SEAT_HINT_KEYS.some((k) => k in node) ? classify(node) : null;
      if (c) {
        seatObjects++;
        sample ??= node;
        const label = `${c.key}=${c.value}`;
        statusCounts[label] = (statusCounts[label] ?? 0) + 1;
        if (c.kind === 'available') available++;
        else if (c.kind === 'occupied') occupied++;
        else unknown++;
        return;
      }
    }
    for (const v of Object.values(node)) if (Array.isArray(v) || isObj(v)) walk(v, depth + 1);
  };
  walk(json, 0);

  const seats = available + occupied;
  let stats: SeatStats | null = null;
  // Тайлагдаагүй төлөв 10%-иас их бол суудлын тооллогод найдахгүй.
  if (seats > 0 && unknown <= seats * 0.1) stats = { total: zone.total + seats, occupied: zone.occupied + occupied };
  else if (zone.total > 0 && seatObjects === 0) stats = { ...zone };
  if (stats && stats.total < MIN_CREDIBLE_SEATS) stats = null;
  return { stats, seatObjects, statusCounts, sample };
}

// ---------------------------------------------------------------------------
// Оношилгоо
// ---------------------------------------------------------------------------

export interface SeatProbe {
  url: string;
  status: number | string;
  keys?: string[];
  scan?: SeatScan;
  snippet?: string;
}

/** Суудлын endpoint тайлагдаагүй үед: нэг үзвэрийн оролдлого бүрийн статус, түлхүүр, нэг суудлын жишээ. */
export function formatSeatDiagnostic(eventdateId: string, probes: SeatProbe[], limit = 1800): string {
  const lines = [`[Суудлын оношилгоо] eventdate id=${eventdateId}`];
  for (const p of probes) {
    let line = `GET ${p.url.replace(/^https?:\/\//, '')} → ${p.status}`;
    if (p.keys) line += ` | keys: ${p.keys.slice(0, 16).join(',')}`;
    if (p.scan) {
      const counts = Object.entries(p.scan.statusCounts).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `${k}:${v}`).join(', ');
      line += ` | суудлын объект: ${p.scan.seatObjects}${counts ? ` (${counts})` : ''}`;
      if (p.scan.sample) line += `\n  нэг суудал: ${JSON.stringify(p.scan.sample).slice(0, 300)}`;
    }
    if (p.snippet && !p.scan?.sample) line += `\n  эхлэл: ${p.snippet.slice(0, 300)}`;
    lines.push(line);
  }
  return lines.join('\n').slice(0, limit);
}
