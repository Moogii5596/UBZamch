/**
 * «24ц жолоочийн үйлчилгээ»: 24 цагийн дугуй засвар ба шөнийн хоол / кофе.
 * Эрэлтийн радараас БҮРЭН ТУСДАА давхарга — зөвхөн «🛠️ 24ц» шүүлтүүрт харагдана. Цэвэр функцүүд.
 * (АЗС / газ, 00 ангилал хасагдсан: DB-д үлдсэн тийм мөрүүд нуугдсан бөгөөд энд танигдахгүй.)
 */
import { fmtKm, haversineKm, type LatLng } from './topBanner.js';

export type SpotCategory = 'tire' | 'food_coffee';
export const SPOT_CATEGORIES: SpotCategory[] = ['tire', 'food_coffee'];

export const SPOT_CATEGORY_META: Record<SpotCategory, { emoji: string; label: string; chip: string; defaultName: string; color: string }> = {
  tire: { emoji: '🔧', label: 'Дугуй засвар', chip: '🔧 Дугуй', defaultName: '24ц Дугуй засвар', color: '#38BDF8' },
  food_coffee: { emoji: '🍲', label: 'Хоол / Кофе', chip: '🍲 Хоол/Кофе', defaultName: '24ц Хоол, кофе', color: '#FBBF24' },
};

/** Өөрийн логотой сүлжээ: нэрийн эхлэл → `public/brands/`-ийн зураг. */
const BRAND_LOGOS: { prefix: string; logo: string }[] = [{ prefix: 'шөлөндө', logo: '/brands/shulundu.png' }];

/** Цэгийн брэндийн логоны зам (байвал) — газрын зургийн цэг, картад emoji-гийн оронд харагдана. */
export function spotLogo(name: string): string | null {
  const n = name.trim().toLowerCase();
  return BRAND_LOGOS.find((b) => n.startsWith(b.prefix))?.logo ?? null;
}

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
 * «Шөнө/Зах», «Эмнэлэг», «Түгжрэл») ХЭЗЭЭ Ч харагдахгүй — зөвхөн жолооч «🛠️ 24ц»-г сонгосон үед,
 * дэд шүүлтүүрээр (Бүгд | Дугуй | Хоол/Кофе). Нуусан (is_active = false) цэг хаана ч гарахгүй.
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

const real = (n: number, category: SpotCategory, name: string, note: string, lat: number, lng: number): DriverSpot => ({
  id: `default:${n}`, category, name, note, lat, lng, is24h: true, isVerified: true, isActive: true, openConfirmations: 0, closedReports: 0, lastConfirmedAt: null,
});

/**
 * Баталгаажсан 18 цэг (migration 0015-ын seed-тэй ижил): 24 цагийн дугуй засвар 2, Шөлөндөгийн 10 салбар,
 * 24 цагийн кофе / хоол 6. Supabase холбогдоогүй үед (демо горим) эдгээрийг харуулна.
 */
export const DEFAULT_DRIVER_SPOTS: DriverSpot[] = [
  real(1, 'tire', '24 цагийн дугуй засвар — Нарны зам (СБД 1)', '24 цаг нээлттэй · Утас: 9898-7117 (СБД 1-р хороо)', 47.9088, 106.9126),
  real(2, 'tire', 'Дугуй засвар 24 — Хасбаатарын гудамж (Хороолол)', '24 цаг нээлттэй · Утас: 9488-5785 (БГД 10-р хороо)', 47.925, 106.8705),
  real(3, 'food_coffee', 'Шөлөндө — Саппоро (СХД 12)', '24ц халуун шөл/хоол · Энхтайвны өргөн чөлөө · Утас: 7533-3004', 47.9131, 106.8533),
  real(4, 'food_coffee', 'Шөлөндө 7 — ТБД Андууд (БГД 2)', '24ц халуун шөл/хоол · ТБД Андууд · Утас: 7533-3007', 47.9151, 106.8861),
  real(5, 'food_coffee', 'Шөлөндө — СБД 8 (Хөгжим бүжиг орчим)', '24ц халуун шөл/хоол · СБД 8-р хороо · Утас: 7533-3011', 47.9293, 106.9226),
  real(6, 'food_coffee', 'Шөлөндө — 4-р хороолол (БГД 14)', '24ц халуун шөл/хоол · 4-р хороолол-7 · Утас: 7533-3001', 47.9235, 106.8768),
  real(7, 'food_coffee', 'Шөлөндө — Энхтайвны өргөн чөлөө 17 (ЧД 3)', '24ц халуун шөл/хоол · УИД орчим · Утас: 7533-3002', 47.9173, 106.9056),
  real(8, 'food_coffee', 'Шөлөндө 3 — Их тойруу (БЗД 7 / Сансар)', '24ц халуун шөл/хоол · Их тойруу, БЗД 7 · Утас: 7533-3003', 47.9278, 106.9355),
  real(9, 'food_coffee', 'Шөлөндө — Ж.Самбуугийн гудамж (СБД 8)', '24ц халуун шөл/хоол · Бээжингийн гудамж орчим · Утас: 7533-3005', 47.923, 106.9225),
  real(10, 'food_coffee', 'Шөлөндө — Их тойруу (БЗД 3)', '24ц халуун шөл/хоол · Их тойруу, БЗД 3 · Утас: 7533-3006', 47.9242, 106.9385),
  real(11, 'food_coffee', 'Шөлөндө — 1-р хороолол (СХД 16)', '24ц халуун шөл/хоол · СХД 16-р хороо · Утас: 7533-3009', 47.9152, 106.839),
  real(12, 'food_coffee', 'Шөлөндө — ХУД 3-р хороо', '24ц халуун шөл/хоол · ХУД 3-р хороо · Утас: 7533-3010', 47.9012, 106.8925),
  real(13, 'food_coffee', 'CU — СБД 1-р хороо (Төв)', '24 цагийн халуун кофе, бэлэн хоол', 47.916, 106.9164),
  real(14, 'food_coffee', 'CU — Тэнгис орчим (ЧД 5)', '24 цагийн халуун кофе, бэлэн хоол (ЧД 5-р хороо)', 47.9223, 106.9048),
  real(15, 'food_coffee', 'CU — Натур / Шангри-Ла орчим (СБД 1)', '24 цагийн халуун кофе, бэлэн хоол', 47.9125, 106.9295),
  real(16, 'food_coffee', 'CU Mongol 35 — Баянмонгол', '24 цагийн халуун кофе, бэлэн хоол (Хүннү гудамж, БЗД 36)', 47.9057, 106.9345),
  real(17, 'food_coffee', 'CU — Вокзал орчим (БГД 1)', '24 цагийн халуун кофе, бэлэн хоол (Төмөр зам чиглэл)', 47.9131, 106.8844),
  real(18, 'food_coffee', 'Manhattan Lounge (24ц хоол) — Энканто', '24 цагийн халуун хоол, кофе · Энканто спорт цогцолбор (БЗД 26)', 47.9019, 106.9311),
];
