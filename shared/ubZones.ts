/**
 * Улаанбаатарын бүдүүн бүсчлэл — /admin → Хэрэглэгчид самбарт «хаана байна» гэдгийг ерөнхий бүсээр харуулна.
 * НУУЦЛАЛ: ангилал зөвхөн төхөөрөмж (browser) дээр хийгдэнэ. Серверт зөвхөн бүсийн id, нэр очно —
 * яг координат хэзээ ч илгээгдэхгүй, хадгалагдахгүй.
 */
import { haversineKm } from './topBanner.js';

export interface UbZone {
  id: string;
  label: string;
  centerLat: number;
  centerLng: number;
  /** Төвөөс энэ зайн доторх цэг энэ бүсэд тооцогдоно. */
  maxRadiusKm: number;
}

export const UB_ZONES: UbZone[] = [
  { id: 'center', label: 'Төв / Сүхбаатарын талбай', centerLat: 47.9188, centerLng: 106.9176, maxRadiusKm: 1.8 },
  { id: 'khoroolol_34', label: '3,4-р хороолол', centerLat: 47.9235, centerLng: 106.876, maxRadiusKm: 1.8 },
  { id: 'sapporo_10', label: 'Саппоро / 10-р хороолол', centerLat: 47.9145, centerLng: 106.8605, maxRadiusKm: 1.8 },
  { id: 'dragon_1kh', label: 'Драгон / 1-р хороолол', centerLat: 47.9125, centerLng: 106.827, maxRadiusKm: 2.5 },
  { id: 'vokzal', label: 'Вокзал / Төмөр зам', centerLat: 47.9095, centerLng: 106.8855, maxRadiusKm: 1.5 },
  { id: 'zaisan', label: 'Зайсан', centerLat: 47.8885, centerLng: 106.912, maxRadiusKm: 2.2 },
  { id: 'khanuul_120', label: '120 мянгат / ХУД', centerLat: 47.9015, centerLng: 106.906, maxRadiusKm: 1.8 },
  { id: 'yarmag', label: 'Яармаг / Нисэх чиглэл', centerLat: 47.868, centerLng: 106.825, maxRadiusKm: 4.5 },
  { id: 'bayanmongol', label: 'Баянмонгол / Энканто', centerLat: 47.9045, centerLng: 106.9345, maxRadiusKm: 1.6 },
  { id: 'sansar_13', label: '13-р хороолол / Сансар', centerLat: 47.9215, centerLng: 106.938, maxRadiusKm: 2.0 },
  { id: 'narantuul', label: 'Нарантуул / Дүнжингарав', centerLat: 47.9075, centerLng: 106.949, maxRadiusKm: 2.0 },
  { id: 'officer_botanic', label: 'Офицерууд / Ботаник', centerLat: 47.9165, centerLng: 106.982, maxRadiusKm: 3.0 },
  { id: 'zuun_ail_32', label: '100 айл / 32-ын тойрог', centerLat: 47.9335, centerLng: 106.919, maxRadiusKm: 2.2 },
  { id: 'tavanshar', label: '5 шар / Толгойт', centerLat: 47.915, centerLng: 106.765, maxRadiusKm: 4.0 },
  { id: 'airport_khushig', label: 'Хөшигийн хөндий / Нисэх', centerLat: 47.6469, centerLng: 106.8198, maxRadiusKm: 6.0 },
];

/** Аль ч бүсийн радиуст багтаагүй ч Улаанбаатарын хүрээнд байгаа цэг. */
export const UB_OTHER_ZONE = { id: 'ub_other', label: 'УБ бусад бүс' } as const;

export const UB_ZONE_BOUNDS = { minLat: 47.55, maxLat: 48.15, minLng: 106.45, maxLng: 107.35 };

export interface ZoneRef {
  id: string;
  label: string;
}

/**
 * Цэгийг бүсэд ангилна:
 *  — өөрийн радиуст багтаасан бүсүүдээс төв нь хамгийн ойр нь;
 *  — аль нь ч биш боловч УБ-ын хүрээнд (47.55..48.15, 106.45..107.35) бол «УБ бусад бүс»;
 *  — УБ-аас гадуур, эсвэл буруу координат бол null.
 * Буцаах утгад координат ОРОХГҮЙ — зөвхөн id, нэр.
 */
export function classifyUbZone(lat: number, lng: number): ZoneRef | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  let best: { zone: UbZone; km: number } | null = null;
  for (const zone of UB_ZONES) {
    const km = haversineKm({ lat, lng }, { lat: zone.centerLat, lng: zone.centerLng });
    if (km <= zone.maxRadiusKm && (!best || km < best.km)) best = { zone, km };
  }
  if (best) return { id: best.zone.id, label: best.zone.label };
  const b = UB_ZONE_BOUNDS;
  if (lat >= b.minLat && lat <= b.maxLat && lng >= b.minLng && lng <= b.maxLng) return { ...UB_OTHER_ZONE };
  return null;
}

// ---------------------------------------------------------------------------
// /admin → Хэрэглэгчид: бүсийн дулааны зураг
// ---------------------------------------------------------------------------

export interface ZoneCount {
  zone_id: string;
  count: number;
}

export interface ZoneHeatPoint {
  zoneId: string;
  label: string;
  lat: number;
  lng: number;
  count: number;
  /** 0..1 — хамгийн олон жолоочтой бүс = 1; идэвхтэй бүс дор хаяж 0.25. */
  weight: number;
  radiusM: number;
}

/**
 * Бүсийн тоонуудыг (түүхэн давхардаагүй жолооч, эсвэл одоо онлайн) газрын зургийн цэг болгоно.
 * Цэг нь бүсийн ТӨВ дээр — хэн нэгний бодит байршил биш. 15 бүсэд хамаарахгүй id («ub_other» гэх мэт),
 * 0 тоотой бүс алгасагдана. Олон жолоочтой нь түрүүнд.
 */
export function zoneHeatPoints(rows: ZoneCount[]): ZoneHeatPoint[] {
  const counts = new Map<string, number>();
  for (const r of rows) {
    if (r.count > 0) counts.set(r.zone_id, (counts.get(r.zone_id) ?? 0) + r.count);
  }
  const max = Math.max(0, ...UB_ZONES.map((z) => counts.get(z.id) ?? 0));
  if (max === 0) return [];
  return UB_ZONES.filter((z) => (counts.get(z.id) ?? 0) > 0)
    .map((z) => {
      const count = counts.get(z.id)!;
      return {
        zoneId: z.id,
        label: z.label,
        lat: z.centerLat,
        lng: z.centerLng,
        count,
        weight: Math.max(0.25, Math.round((count / max) * 100) / 100),
        // Толбо бүсийн бүтэн радиусыг хамарна (хотын хэмжээний zoom-д ч тод харагдахын тулд).
        radiusM: Math.round(z.maxRadiusKm * 1000),
      };
    })
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}
