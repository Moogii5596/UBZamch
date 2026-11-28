/**
 * «Ойрхон тарах гэж байна» — Радарын дээд мөрийн ганц banner.
 * Яг одоо ногоон (peak) эсвэл 35 минутын дотор эхлэх / тарах улбар шар (surge) давалгаануудаас
 * жолоочийн GPS-д хамгийн ойр, хамгийн яаралтай, хамгийн олон хүнтэйг нь сонгоно. Цэвэр функцүүд.
 */
import type { SurgeState } from './ubTime.js';

export interface LatLng {
  lat: number;
  lng: number;
}

const EARTH_KM = 6371.0088;
const rad = (deg: number) => (deg * Math.PI) / 180;

/** Хоёр цэгийн хоорондох их тойргийн зай (Haversine), км. */
export function haversineKm(a: LatLng, b: LatLng): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

export type BannerKind = 'venue' | 'hub' | 'zone' | 'signal';

export interface BannerCandidate extends LatLng {
  id: string;
  kind: BannerKind;
  name: string;
  state: SurgeState;
  /** Улбар шар үед: оргил эхлэх / тарах хүртэлх минут. Ногоон үед хамаагүй. */
  minutes: number | null;
  crowd: number | null;
  /** Ногоон үеийн богино бичвэр: «Яг тарж байна», «Зорчигчид гарч байна» … */
  peakLabel: string;
  /** Нэмэлт оноо — жолоочийн амьд дохио (бодит цагийн нотолгоо) болон түүний баталгаажуулалтад. */
  boost?: number;
}

/** Энэ зайн доторх давалгаа үргэлж холынхоос түрүүлнэ. */
export const NEAR_KM = 5;
/** Улбар шар давалгаа banner-т орох дээд хугацаа. */
export const IMMINENT_MIN = 35;

/** Banner-т орох эрхтэй эсэх: ногоон, эсвэл 35 минутын доторх улбар шар. Тайван цэг хэзээ ч орохгүй. */
export function isBannerCandidate(c: Pick<BannerCandidate, 'state' | 'minutes'>): boolean {
  if (c.state === 'peak') return true;
  return c.state === 'surge' && c.minutes !== null && c.minutes <= IMMINENT_MIN;
}

/** Яаралтай байдал: ногоон = 100; улбар шар = 1 мин → 98 … 35 мин → 30. */
export function urgencyScore(c: Pick<BannerCandidate, 'state' | 'minutes'>): number {
  if (c.state === 'peak') return 100;
  return 100 - Math.min(IMMINENT_MIN, Math.max(0, c.minutes ?? IMMINENT_MIN)) * 2;
}

/** Хүний тоо: 100 → 20, 1,000 → 30, 10,000 → 40 (тодорхойгүй бол 10). */
export function crowdScore(crowd: number | null): number {
  if (!crowd || crowd <= 0) return 10;
  return Math.min(40, Math.log10(crowd) * 10);
}

/** Ойр байдал: 0 км → 50, 5 км → 0; түүнээс хол бол км тутамд −2. */
export function proximityScore(km: number): number {
  return km <= NEAR_KM ? 50 * (1 - km / NEAR_KM) : -2 * (km - NEAR_KM);
}

export interface BannerPick {
  candidate: BannerCandidate;
  /** GPS-гүй бол null. */
  distanceKm: number | null;
  near: boolean;
  score: number;
}

/**
 * Хамгийн өндөр эрэмбэтэй давалгаа, эсвэл null.
 *  GPS-тэй: 5 км доторх нь эхэлж; дотроо яаралтай + ойр + олон хүн. 5 км-т юу ч байхгүй бол хотын хэмжээний шилдэг (зайтай нь).
 *  GPS-гүй: хотын хэмжээнд яаралтай + олон хүн (зай харуулахгүй).
 */
export function pickTopBanner(candidates: BannerCandidate[], gps: LatLng | null): BannerPick | null {
  let best: BannerPick | null = null;
  for (const candidate of candidates) {
    if (!isBannerCandidate(candidate)) continue;
    const distanceKm = gps ? haversineKm(gps, candidate) : null;
    const near = distanceKm !== null && distanceKm <= NEAR_KM;
    const score = urgencyScore(candidate) + crowdScore(candidate.crowd) + (candidate.boost ?? 0) + (distanceKm === null ? 0 : proximityScore(distanceKm));
    const pick: BannerPick = { candidate, distanceKm, near, score };
    if (!best || (pick.near !== best.near ? pick.near : pick.score > best.score)) best = pick;
  }
  return best;
}

export function fmtKm(km: number): string {
  if (km < 0.1) return '100 м дотор';
  return km < 10 ? `${km.toFixed(1)} км` : `${Math.round(km)} км`;
}

export interface BannerParts {
  /** «18 мин · Өргөө Хороолол» — нарийн дэлгэцэнд нэр нь таслагдаж болно. */
  head: string;
  /** «~240 хүн» */
  crowd: string | null;
  /** «1.9 км» — GPS-гүй бол null. Хэзээ ч таслагдахгүй. */
  distance: string | null;
}

export function bannerParts(pick: BannerPick): BannerParts {
  const c = pick.candidate;
  return {
    head: `${c.state === 'peak' ? c.peakLabel : `${c.minutes} мин`} · ${c.name}`,
    crowd: c.crowd ? `~${c.crowd.toLocaleString('en-US')} хүн` : null,
    distance: pick.distanceKm === null ? null : fmtKm(pick.distanceKm),
  };
}

/** «18 мин · Өргөө Хороолол · ~240 хүн · 1.9 км» / «Яг тарж байна · Бөхийн өргөө · 1.2 км». */
export function bannerText(pick: BannerPick): string {
  const p = bannerParts(pick);
  return [p.head, p.crowd, p.distance].filter(Boolean).join(' · ');
}

export interface DockParts {
  /** Газрын / бүсийн нэр — тод гарчиг. */
  title: string;
  /** Төлөв: «Яг тарж байна» эсвэл «14 мин» — утгат өнгөөр будагдана. */
  status: string;
  /** Нэмэлт: зай (GPS-тэй бол), хүний тоо — энэ дарааллаар. */
  details: string[];
}

/** Доод самбарын (эрхий хурууны бүс) бичвэр: «Бөхийн өргөө» + «Яг тарж байна · 1.9 км · ~240 хүн». */
export function dockParts(pick: BannerPick): DockParts {
  const c = pick.candidate;
  const p = bannerParts(pick);
  return {
    title: c.name,
    status: c.state === 'peak' ? c.peakLabel : `${c.minutes} мин`,
    details: [p.distance, p.crowd].filter((x): x is string => x !== null),
  };
}
