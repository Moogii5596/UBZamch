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
}

/** Очих цэгээс энэ зайд ирвэл «хүрлээ». */
export const ARRIVE_KM = 0.05;
/** Сүүлд зам тооцсон цэгээс ингэж холдвол дахин тооцно. */
export const REROUTE_KM = 0.25;

const OSRM = 'https://router.project-osrm.org/route/v1/driving';
/** Шулуун зайг замын зай руу хөрвүүлэх хотын дундаж итгэлцүүр, хурд. */
const DETOUR = 1.35;
const CITY_KMH = 25;

const c6 = (n: number) => n.toFixed(6);

export function osrmRouteUrl(from: LatLng, to: LatLng): string {
  return `${OSRM}/${c6(from.lng)},${c6(from.lat)};${c6(to.lng)},${c6(to.lat)}?overview=full&geometries=geojson`;
}

/** OSRM-ийн хариуг задлана; хэлбэр буруу бол null. */
export function parseOsrmRoute(json: unknown): RouteInfo | null {
  const o = json as { code?: unknown; routes?: unknown } | null;
  if (!o || o.code !== 'Ok' || !Array.isArray(o.routes)) return null;
  const r = o.routes[0] as { distance?: unknown; duration?: unknown; geometry?: { coordinates?: unknown } } | undefined;
  const coords = r?.geometry?.coordinates;
  if (!r || typeof r.distance !== 'number' || typeof r.duration !== 'number' || !Array.isArray(coords)) return null;
  const path: [number, number][] = [];
  for (const c of coords) {
    if (!Array.isArray(c) || !Number.isFinite(c[0]) || !Number.isFinite(c[1])) return null;
    path.push([c[1] as number, c[0] as number]);
  }
  if (path.length < 2) return null;
  return { path, km: r.distance / 1000, minutes: r.duration / 60, approx: false };
}

/** Зам олдоогүй үед: шулуун шугам + ойролцоо зай, хугацаа. */
export function straightRoute(from: LatLng, to: LatLng): RouteInfo {
  const km = haversineKm(from, to) * DETOUR;
  return { path: [[from.lat, from.lng], [to.lat, to.lng]], km, minutes: (km / CITY_KMH) * 60, approx: true };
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
