/**
 * Апп доторх чиглэл — «Очих» дарахад Google Maps руу үсрэхгүйгээр өөрийн газрын зураг дээр зам зурна.
 * Замыг OSRM-ийн (OpenStreetMap) нээлттэй серверээс авна; боломжгүй бол шулуун шугамаар ойролцоолно.
 * Цэвэр функцүүд — сүлжээний дуудлага `fetchRoute`-д л байна.
 */
import { fmtKm, haversineKm, type LatLng } from './topBanner.js';

export interface RouteInfo {
  /** Leaflet-ийн дараалал: [lat, lng]. */
  path: [number, number][];
  km: number;
  /** Түгжрэлгүй үеийн ойролцоо хугацаа. */
  minutes: number;
  /** true = зам олдоогүй, шулуун шугамын тооцоо. */
  approx: boolean;
  /** Эргэлт, уулзварын заавар — замын дагуух дарааллаар (эхлэл орохгүй, төгсгөл нь «хүрлээ»). */
  steps: RouteStep[];
}

export interface RouteStep {
  /** Замын эхнээс энэ маневр хүртэлх зай, км. */
  atKm: number;
  /** OSRM-ийн төрөл: turn, roundabout, arrive … */
  type: string;
  /** left, slight right, uturn … */
  modifier: string | null;
  /** Орох гудамжны нэр (байвал). */
  name: string;
  /** Тойргийн гарцын дугаар. */
  exit: number | null;
}

/** Очих цэгээс энэ зайд ирвэл «хүрлээ». */
export const ARRIVE_KM = 0.05;
/** Сүүлд зам тооцсон цэгээс ингэж холдвол дахин тооцно. */
export const REROUTE_KM = 0.25;
/** Замаас ингэж холдвол (эргэлт алдсан) шинээр тооцно. */
export const OFF_ROUTE_KM = 0.05;
/** Дахин тооцохын өмнө сүүлд тооцсон цэгээс доод тал нь ингэж хөдөлсөн байх (зогсоол дээр эргэлдэхгүй). */
export const REROUTE_MIN_MOVE_KM = 0.03;

const OSRM = 'https://router.project-osrm.org/route/v1/driving';
/** Шулуун зайг замын зай руу хөрвүүлэх хотын дундаж итгэлцүүр, хурд. */
const DETOUR = 1.35;
const CITY_KMH = 25;

const c6 = (n: number) => n.toFixed(6);

export function osrmRouteUrl(from: LatLng, to: LatLng): string {
  return `${OSRM}/${c6(from.lng)},${c6(from.lat)};${c6(to.lng)},${c6(to.lat)}?overview=full&geometries=geojson&steps=true`;
}

/** OSRM-ийн хариуг задлана; хэлбэр буруу бол null. */
export function parseOsrmRoute(json: unknown): RouteInfo | null {
  const o = json as { code?: unknown; routes?: unknown } | null;
  if (!o || o.code !== 'Ok' || !Array.isArray(o.routes)) return null;
  const r = o.routes[0] as { distance?: unknown; duration?: unknown; geometry?: { coordinates?: unknown }; legs?: unknown } | undefined;
  const coords = r?.geometry?.coordinates;
  if (!r || typeof r.distance !== 'number' || typeof r.duration !== 'number' || !Array.isArray(coords)) return null;
  const path: [number, number][] = [];
  for (const c of coords) {
    if (!Array.isArray(c) || !Number.isFinite(c[0]) || !Number.isFinite(c[1])) return null;
    path.push([c[1] as number, c[0] as number]);
  }
  if (path.length < 2) return null;
  return { path, km: r.distance / 1000, minutes: r.duration / 60, approx: false, steps: parseSteps(r.legs) };
}

/** Заавар шаардахгүй «чигээрээ» алхмууд (гудамжны нэр солигдох гэх мэт). */
function isNoise(type: string, modifier: string | null): boolean {
  if (type === 'depart' || type === 'notification') return true;
  return (type === 'new name' || type === 'continue') && (modifier === null || modifier === 'straight');
}

function parseSteps(legs: unknown): RouteStep[] {
  const out: RouteStep[] = [];
  if (!Array.isArray(legs)) return out;
  let acc = 0;
  for (const leg of legs) {
    const steps = (leg as { steps?: unknown } | null)?.steps;
    if (!Array.isArray(steps)) continue;
    for (const raw of steps) {
      const s = raw as { distance?: unknown; name?: unknown; maneuver?: { type?: unknown; modifier?: unknown; exit?: unknown } } | null;
      const type = typeof s?.maneuver?.type === 'string' ? s.maneuver.type : '';
      const modifier = typeof s?.maneuver?.modifier === 'string' ? s.maneuver.modifier : null;
      if (type && !isNoise(type, modifier)) {
        out.push({ atKm: acc / 1000, type, modifier, name: typeof s?.name === 'string' ? s.name : '', exit: typeof s?.maneuver?.exit === 'number' ? s.maneuver.exit : null });
      }
      if (typeof s?.distance === 'number') acc += s.distance;
    }
  }
  return out;
}

/** Зам олдоогүй үед: шулуун шугам + ойролцоо зай, хугацаа. */
export function straightRoute(from: LatLng, to: LatLng): RouteInfo {
  const km = haversineKm(from, to) * DETOUR;
  return { path: [[from.lat, from.lng], [to.lat, to.lng]], km, minutes: (km / CITY_KMH) * 60, approx: true, steps: [] };
}

/** Сүлжээнээс зам авна; алдаа, хугацаа хэтэрвэл шулуун шугамаар орлуулна. Цуцлагдвал null. */
export async function fetchRoute(from: LatLng, to: LatLng, signal?: AbortSignal): Promise<RouteInfo | null> {
  const timeout = AbortSignal.timeout(8000);
  try {
    const res = await fetch(osrmRouteUrl(from, to), { signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
    const route = res.ok ? parseOsrmRoute(await res.json()) : null;
    return route ?? straightRoute(from, to);
  } catch {
    return signal?.aborted ? null : straightRoute(from, to);
  }
}

/** «12 мин», «1 ц 05 мин». */
export function fmtEta(minutes: number): string {
  const m = Math.max(1, Math.round(minutes));
  return m < 60 ? `${m} мин` : `${Math.floor(m / 60)} ц ${String(m % 60).padStart(2, '0')} мин`;
}

/** Чиглэлийн самбарын хоёр дахь мөр: «4.2 км · ~11 мин». */
export function routeSummary(route: RouteInfo): string {
  return `${route.approx ? 'Ойролцоогоор ' : ''}${fmtKm(route.km)} · ~${fmtEta(route.minutes)}`;
}

// ───────────────────────── Явцын тооцоо (эргэлт бүрийн заавар) ─────────────────────────

const rad = (deg: number) => (deg * Math.PI) / 180;

/** a-аас b рүү харсан чиг, градус (0 = хойд, цагийн зүүний дагуу). */
export function bearingDeg(a: LatLng, b: LatLng): number {
  const y = Math.sin(rad(b.lng - a.lng)) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lng - a.lng));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

export interface RouteProgress {
  /** Замаас хазайсан зай, км. */
  offKm: number;
  remainingKm: number;
  remainingMin: number;
  /** Одоо явж буй хэсгийн чиг — машины тэмдгийг эргүүлнэ. */
  bearing: number;
  /** Үлдсэн зам: зам дээрх хамгийн ойр цэгээс төгсгөл хүртэл. */
  ahead: [number, number][];
  /** Дараагийн маневр, түүн хүртэлх зай. */
  next: RouteStep | null;
  nextInKm: number;
}

/** GPS цэгийг зам дээр буулгаж, үлдсэн зай / дараагийн эргэлтийг гаргана. */
export function routeProgress(pos: LatLng, route: RouteInfo): RouteProgress {
  const { path } = route;
  const kx = 111.32 * Math.cos(rad(pos.lat));
  const ky = 110.574;
  let best = { d2: Infinity, seg: 0, t: 0 };
  const segLen: number[] = [];
  let total = 0;
  for (let i = 0; i < path.length - 1; i++) {
    const ax = (path[i][1] - pos.lng) * kx;
    const ay = (path[i][0] - pos.lat) * ky;
    const bx = (path[i + 1][1] - pos.lng) * kx;
    const by = (path[i + 1][0] - pos.lat) * ky;
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.min(1, Math.max(0, -(ax * dx + ay * dy) / len2));
    const px = ax + t * dx;
    const py = ay + t * dy;
    const d2 = px * px + py * py;
    if (d2 < best.d2) best = { d2, seg: i, t };
    const len = Math.sqrt(len2);
    segLen.push(len);
    total += len;
  }
  let along = best.t * segLen[best.seg];
  for (let i = 0; i < best.seg; i++) along += segLen[i];
  // Маневрын зай OSRM-ийн хэмжээсээр — шугамын уртыг түүнд тааруулна.
  const scale = total > 0 ? route.km / total : 1;
  const alongKm = along * scale;
  const remainingKm = Math.max(0, route.km - alongKm);
  const a = path[best.seg];
  const b = path[best.seg + 1];
  const snap: [number, number] = [a[0] + (b[0] - a[0]) * best.t, a[1] + (b[1] - a[1]) * best.t];
  const next = route.steps.find((s) => s.atKm > alongKm) ?? null;
  return {
    offKm: Math.sqrt(best.d2),
    remainingKm,
    remainingMin: route.km > 0 ? (route.minutes * remainingKm) / route.km : 0,
    bearing: bearingDeg({ lat: a[0], lng: a[1] }, { lat: b[0], lng: b[1] }),
    ahead: [snap, ...path.slice(best.seg + 1)],
    next,
    nextInKm: next ? Math.max(0, next.atKm - alongKm) : remainingKm,
  };
}

/** Эргэлт хүртэлх зай: «150 м», «1.2 км». */
export function fmtTurnDistance(km: number): string {
  if (km < 0.02) return 'Одоо';
  if (km < 1) return `${Math.max(10, Math.round((km * 1000) / 10) * 10)} м`;
  return fmtKm(km);
}

export interface StepView {
  text: string;
  /** Сумны эргэлт, градус (0 = чигээрээ, −90 = зүүн); тойрог / хүрэх үед тусгай дүрс. */
  arrow: number | 'roundabout' | 'arrive';
}

const SIDE: Record<string, { word: string; deg: number }> = {
  left: { word: 'Зүүн', deg: -90 },
  right: { word: 'Баруун', deg: 90 },
  'slight left': { word: 'Зүүн', deg: -45 },
  'slight right': { word: 'Баруун', deg: 45 },
  'sharp left': { word: 'Зүүн', deg: -135 },
  'sharp right': { word: 'Баруун', deg: 135 },
};

/** Маневрыг монгол заавар, сум болгоно. */
export function stepView(step: RouteStep): StepView {
  const { type, modifier } = step;
  if (type === 'arrive') return { text: 'Очих цэгтээ хүрнэ', arrow: 'arrive' };
  if (type === 'roundabout' || type === 'rotary' || type === 'roundabout turn') {
    return { text: step.exit ? `Тойргоос ${step.exit}-р гарцаар гар` : 'Тойрогт ор', arrow: 'roundabout' };
  }
  if (modifier === 'uturn') return { text: 'Буцаж эргэ', arrow: 180 };
  const side = modifier ? SIDE[modifier] : undefined;
  if (!side) return { text: type === 'merge' ? 'Урсгалд нийл' : 'Чигээрээ яв', arrow: 0 };
  if (type === 'merge') return { text: `${side.word} талаас урсгалд нийл`, arrow: side.deg };
  if (type === 'fork' || type === 'on ramp' || type === 'off ramp') return { text: `${side.word} салаагаар яв`, arrow: side.deg };
  if (modifier!.startsWith('slight')) return { text: `${side.word} тийш хазай`, arrow: side.deg };
  if (modifier!.startsWith('sharp')) return { text: `${side.word} тийш огцом эргэ`, arrow: side.deg };
  return { text: `${side.word} эргэ`, arrow: side.deg };
}
