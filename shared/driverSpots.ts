/**
 * «24ц жолоочийн үйлчилгээ»: дугуй засвар, 24 цагийн АЗС / газ, шөнийн хоол / кофе, цэвэр 00.
 * Эрэлтийн радараас БҮРЭН ТУСДАА давхарга — зөвхөн «🛠️ 24ц / 00» шүүлтүүрт харагдана. Цэвэр функцүүд.
 */
import { fmtKm, haversineKm, type LatLng } from './topBanner.js';

export type SpotCategory = 'tire' | 'fuel_gas' | 'food_coffee' | 'restroom';
export const SPOT_CATEGORIES: SpotCategory[] = ['tire', 'fuel_gas', 'food_coffee', 'restroom'];

export const SPOT_CATEGORY_META: Record<SpotCategory, { emoji: string; label: string; chip: string; defaultName: string; color: string }> = {
  tire: { emoji: '🔧', label: 'Дугуй засвар', chip: '🔧 Дугуй', defaultName: '24ц Дугуй засвар', color: '#38BDF8' },
  fuel_gas: { emoji: '⛽', label: 'АЗС / Газ', chip: '⛽ АЗС/Газ', defaultName: '24ц АЗС / Газ', color: '#F472B6' },
  food_coffee: { emoji: '☕', label: 'Хоол / Кофе', chip: '☕ Хоол/Кофе', defaultName: '24ц Хоол, кофе', color: '#FBBF24' },
  restroom: { emoji: '🚻', label: '00', chip: '🚻 00', defaultName: '00', color: '#A78BFA' },
};

export interface DriverSpot {
  id: string;
  category: SpotCategory;
  name: string;
  note: string | null;
  lat: number;
  lng: number;
  is24h: boolean;
  /** true = админ баталгаажуулсан; false = жолооч нэмсэн эсвэл урьдчилсан. */
  isVerified: boolean;
  isActive: boolean;
  openConfirmations: number;
  closedReports: number;
  /** Жолооч хамгийн сүүлд «Нээлттэй байна» гэж баталсан цаг (ms). */
  lastConfirmedAt: number | null;
}

/** Улаанбаатарын хүрээ — migration 0014-ийн шалгалттай ижил. */
export const UB_SPOT_BOUNDS = { minLat: 47.6, maxLat: 48.1, minLng: 106.5, maxLng: 107.3 };

export function inUbSpotBounds(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) && Number.isFinite(lng) &&
    lat >= UB_SPOT_BOUNDS.minLat && lat <= UB_SPOT_BOUNDS.maxLat && lng >= UB_SPOT_BOUNDS.minLng && lng <= UB_SPOT_BOUNDS.maxLng
  );
}

export const NAME_MAX = 80;
export const NOTE_MAX = 140;
/** Нэг төхөөрөмж 24 цагт нэмэх дээд тоо. */
export const ADD_LIMIT_PER_DAY = 3;
/** Нэг төхөөрөмж нэг цэгт дахин санал өгөх хүртэлх хугацаа. */
export const VOTE_WINDOW_H = 12;
/** «Хаалттай байж магадгүй» анхааруулгын босго. */
export const CLOSED_WARNING_MIN = 3;
/** Сүүлийн баталгаажуулалт үүнээс шинэ бол «саяхан» (ногоон цэг). */
export const RECENT_CONFIRM_H = 24;

/** Шинэ цэгийн талбаруудыг шалгана. Алдааны мессеж, эсвэл null. */
export function validateNewSpot(s: { category: string; name: string; note?: string | null; lat: number; lng: number }): string | null {
  if (!SPOT_CATEGORIES.includes(s.category as SpotCategory)) return 'Төрлийг сонгоно уу';
  const name = s.name.trim();
  if (name.length < 2 || name.length > NAME_MAX) return `Нэр 2–${NAME_MAX} тэмдэгт байх ёстой`;
  if ((s.note ?? '').trim().length > NOTE_MAX) return `Тайлбар ${NOTE_MAX} тэмдэгтээс хэтрэхгүй`;
  if (!inUbSpotBounds(s.lat, s.lng)) return 'Байршил Улаанбаатарын хүрээнээс гадуур байна';
  return null;
}

/** «Хаалттай байж магадгүй»: ≥ 3 «хаасан» мэдээлэл, мөн «нээлттэй»-гээс олон. Цэг устахгүй — зөвхөн анхааруулга. */
export function isMaybeClosed(s: Pick<DriverSpot, 'openConfirmations' | 'closedReports'>): boolean {
  return s.closedReports >= CLOSED_WARNING_MIN && s.closedReports > s.openConfirmations;
}

export function isRecentlyConfirmed(s: Pick<DriverSpot, 'lastConfirmedAt'>, now: number): boolean {
  return s.lastConfirmedAt !== null && now - s.lastConfirmedAt < RECENT_CONFIRM_H * 3_600_000;
}

/** warning = хаалттай байж магадгүй · ok = баталгаажсан эсвэл саяхан нээлттэй гэж батлагдсан · provisional = бусад. */
export type SpotStatus = 'warning' | 'ok' | 'provisional';

export function spotStatus(s: DriverSpot, now: number): SpotStatus {
  if (isMaybeClosed(s)) return 'warning';
  return s.isVerified || isRecentlyConfirmed(s, now) ? 'ok' : 'provisional';
}

/** «Саяхан баталгаажсан» / «3 цагийн өмнө баталгаажсан» / «2 өдрийн өмнө баталгаажсан» / null. */
export function confirmedAgoText(lastConfirmedAt: number | null, now: number): string | null {
  if (lastConfirmedAt === null) return null;
  const min = Math.max(0, Math.floor((now - lastConfirmedAt) / 60_000));
  if (min < 60) return 'Саяхан баталгаажсан';
  if (min < 24 * 60) return `${Math.floor(min / 60)} цагийн өмнө баталгаажсан`;
  return `${Math.floor(min / 1440)} өдрийн өмнө баталгаажсан`;
}

// ---------------------------------------------------------------------------
// Газрын зургийг цэгцтэй байлгах дүрэм
// ---------------------------------------------------------------------------

/** Энэ давхаргыг нээдэг ганц шүүлтүүр. */
export const UTILITY_FILTER = 'utility';
export type SpotSubFilter = 'all' | SpotCategory;

/**
 * ЧУХАЛ: үйлчилгээний цэгүүд «Бүгд» болон эрэлтийн аль ч шүүлтүүрт («Дуудлага их», «Эвент», «Буудал»,
 * «Шөнө/Зах», «Эмнэлэг», «Түгжрэл») ХЭЗЭЭ Ч харагдахгүй — зөвхөн жолооч «🛠️ 24ц / 00»-г сонгосон үед,
 * дэд шүүлтүүрээр (Бүгд | Дугуй | АЗС/Газ | Хоол/Кофе | 00). Нуусан (is_active = false) цэг хаана ч гарахгүй.
 */
export function driverSpotsForFilter(spots: DriverSpot[], filter: string, sub: SpotSubFilter = 'all'): DriverSpot[] {
  if (filter !== UTILITY_FILTER) return [];
  return spots.filter((s) => s.isActive && (sub === 'all' || s.category === sub));
}

export interface SpotWithDistance {
  spot: DriverSpot;
  /** GPS-гүй бол null. */
  distanceKm: number | null;
}

/** GPS-тэй бол ойроос хол руу; GPS-гүй бол баталгаажсан нь түрүүнд, дараа нь нэрээр. */
export function sortSpotsByDistance(spots: DriverSpot[], gps: LatLng | null): SpotWithDistance[] {
  const list = spots.map((spot) => ({ spot, distanceKm: gps ? haversineKm(gps, spot) : null }));
  return list.sort((a, b) =>
    a.distanceKm !== null && b.distanceKm !== null
      ? a.distanceKm - b.distanceKm
      : Number(b.spot.isVerified) - Number(a.spot.isVerified) || a.spot.name.localeCompare(b.spot.name),
  );
}

/** Картын зайн бичвэр: «850 м», «1.9 км», «12 км»; GPS-гүй бол null. */
export function spotDistanceText(spot: LatLng, gps: LatLng | null): string | null {
  if (!gps) return null;
  const km = haversineKm(gps, spot);
  return km < 1 ? `${Math.max(10, Math.round((km * 1000) / 10) * 10)} м` : fmtKm(km);
}

// ---------------------------------------------------------------------------
// DB мөр ↔ DriverSpot
// ---------------------------------------------------------------------------

export interface DriverSpotRow {
  id: string;
  category: string;
  name: string;
  note: string | null;
  lat: number;
  lng: number;
  is_24h: boolean | null;
  is_verified: boolean | null;
  is_active: boolean | null;
  open_confirmations: number | null;
  closed_reports: number | null;
  last_confirmed_at: string | null;
}

export function rowToSpot(row: DriverSpotRow): DriverSpot | null {
  if (!SPOT_CATEGORIES.includes(row.category as SpotCategory) || !Number.isFinite(row.lat) || !Number.isFinite(row.lng)) return null;
  const confirmed = row.last_confirmed_at ? Date.parse(row.last_confirmed_at) : NaN;
  return {
    id: row.id,
    category: row.category as SpotCategory,
    name: row.name,
    note: row.note,
    lat: row.lat,
    lng: row.lng,
    is24h: row.is_24h ?? true,
    isVerified: row.is_verified ?? false,
    isActive: row.is_active ?? true,
    openConfirmations: Math.max(0, row.open_confirmations ?? 0),
    closedReports: Math.max(0, row.closed_reports ?? 0),
    lastConfirmedAt: Number.isFinite(confirmed) ? confirmed : null,
  };
}

export const PROVISIONAL_NOTE = 'Урьдчилсан байршил — баталгаажуулна уу';

const starter = (id: string, category: SpotCategory, name: string, note: string, lat: number, lng: number): DriverSpot => ({
  id: `default:${id}`, category, name, note: `${note}. ${PROVISIONAL_NOTE}`, lat, lng, is24h: true, isVerified: false, isActive: true, openConfirmations: 0, closedReports: 0, lastConfirmedAt: null,
});

/**
 * Эхлэлийн 8 УРЬДЧИЛСАН цэг (migration 0014-ийн seed-тэй ижил) — шөнийн таксины гол чиглэлүүд, төрөл бүрээс 2.
 * Координат нь бүсийн ойролцоо байршил, баталгаажсан газар биш.
 */
export const DEFAULT_DRIVER_SPOTS: DriverSpot[] = [
  starter('central-food', 'food_coffee', '24ц Хоол, кофе — Хотын төв', 'Халуун хоол, кофе', 47.9172, 106.912),
  starter('34-fuel', 'fuel_gas', '24ц АЗС / Газ — 3,4-р хороолол', '24 цаг, газтай', 47.9225, 106.879),
  starter('sapporo-tire', 'tire', '24ц Дугуй засвар — Саппоро / Драгон', 'Дугуй нөхөх, солих', 47.9152, 106.852),
  starter('13-food', 'food_coffee', '24ц Цайны газар — 13-р хороолол', 'Шөнийн хоол, халуун цай', 47.9172, 106.9392),
  starter('zaisan-wc', 'restroom', '00, амрах цэг — Зайсан', 'Цэвэр 00', 47.8902, 106.9152),
  starter('120-fuel', 'fuel_gas', '24ц АЗС / Газ — 120 мянгат', '24 цаг, газтай', 47.9022, 106.9122),
  starter('narny-tire', 'tire', '24ц Дугуй засвар — Нарны зам', 'Дугуй нөхөх, солих', 47.9098, 106.93),
  starter('officer-wc', 'restroom', '00 — Офицеруудын ордон', 'Цэвэр 00', 47.9172, 106.9722),
];
