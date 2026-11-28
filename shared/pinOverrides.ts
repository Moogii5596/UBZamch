/**
 * Газрын зургийн цэгийн байршлын гар засвар (ubzamch_pin_overrides).
 * Админ /admin → «Байршил» хэсэгт цэгийг чирж зөв орц, зогсоол дээр тавихад энд хадгалагдсан координат
 * кодын (venues.ts, demandZones.ts, transportHubs.ts) болон driver_spots-ын координатыг ДАРЖ харагдана.
 * Цэвэр функцүүд: Радар, /admin, тест бүгд ашиглана.
 */
import { LANDMARKS, landmarkOfVenue, matchVenue } from './venues.js';
import { DEMAND_ZONES } from './demandZones.js';
import { TRANSPORT_HUBS } from './transportHubs.js';

export type PinOverrideCategory = 'venue' | 'hub' | 'zone' | 'spot';
export const PIN_OVERRIDE_CATEGORIES: PinOverrideCategory[] = ['venue', 'hub', 'zone', 'spot'];
export const PIN_OVERRIDE_CATEGORY_LABEL: Record<PinOverrideCategory, string> = {
  venue: 'Эвентийн газар',
  hub: 'Буудал',
  zone: 'Эрэлтийн бүс',
  spot: '24ц цэг',
};

/** Засварын зөвшөөрөгдөх хүрээ (нисэх буудал, Налайх орно) — migration 0018-ын check-тэй ижил. */
export const OVERRIDE_BOUNDS = { minLat: 47.6, maxLat: 48.1, minLng: 106.5, maxLng: 107.3 };

export function inOverrideBounds(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= OVERRIDE_BOUNDS.minLat &&
    lat <= OVERRIDE_BOUNDS.maxLat &&
    lng >= OVERRIDE_BOUNDS.minLng &&
    lng <= OVERRIDE_BOUNDS.maxLng
  );
}

export interface PinOverride {
  /** Радарын цэгийн id: `lm:…` (газар), `hub:…`, `zone:…`, эсвэл driver_spots-ын uuid. */
  targetId: string;
  category: PinOverrideCategory;
  name: string;
  lat: number;
  lng: number;
  updatedAt: number | null;
}

/** Supabase-ийн мөр (ubzamch_api.ubzamch_pin_overrides). */
export interface PinOverrideRow {
  target_id: string;
  category: string;
  name: string;
  overridden_lat: number | string;
  overridden_lng: number | string;
  updated_at?: string | null;
}

/** Мөрийг шалгаж хөрвүүлнэ; буруу ангилал / хүрээнээс гадуур координат бол null (кодын байршил хэвээр үлдэнэ). */
export function rowToOverride(row: PinOverrideRow): PinOverride | null {
  const lat = Number(row.overridden_lat);
  const lng = Number(row.overridden_lng);
  if (!row.target_id || !PIN_OVERRIDE_CATEGORIES.includes(row.category as PinOverrideCategory) || !inOverrideBounds(lat, lng)) return null;
  const at = row.updated_at ? Date.parse(row.updated_at) : NaN;
  return { targetId: row.target_id, category: row.category as PinOverrideCategory, name: row.name ?? '', lat, lng, updatedAt: Number.isFinite(at) ? at : null };
}

export type PinOverrideMap = ReadonlyMap<string, PinOverride>;

export function overrideMap(list: PinOverride[]): Map<string, PinOverride> {
  return new Map(list.map((o) => [o.targetId, o]));
}

/** Хадгалсан засварыг жагсаалтад нэмж / сольж шинэ жагсаалт буцаана. */
export function upsertOverride(list: PinOverride[], next: PinOverride): PinOverride[] {
  return [...list.filter((o) => o.targetId !== next.targetId), next];
}

/** `{ id, lat, lng }` хэлбэрийн цэгүүд (газар, 24ц цэг): засвар байвал координатыг нь дарна. Засваргүй бол ижил объект. */
export function applyPinOverrides<T extends { id: string; lat: number; lng: number }>(pins: T[], overrides: PinOverrideMap): T[] {
  if (overrides.size === 0) return pins;
  return pins.map((p) => {
    const o = overrides.get(p.id);
    return o ? { ...p, lat: o.lat, lng: o.lng } : p;
  });
}

/** Буудлын цэг: координат нь `hub` дотор. */
export function applyHubOverrides<T extends { id: string; hub: { lat: number; lng: number } }>(pins: T[], overrides: PinOverrideMap): T[] {
  if (overrides.size === 0) return pins;
  return pins.map((p) => {
    const o = overrides.get(p.id);
    return o ? { ...p, hub: { ...p.hub, lat: o.lat, lng: o.lng } } : p;
  });
}

/**
 * Эрэлтийн бүс: өөрийн засвар > лавлахын газрынх (бүс тухайн барилгыг дахин ашигладаг бол) > кодын координат.
 * Ингэснээр газрыг зөөхөд түүн дээрх бүсийн цэг хамт зөөгдөж, давхар цэг үүсэхгүй.
 */
export function applyZoneOverrides<T extends { id: string; lat: number; lng: number; zone: { landmarkId: string | null } }>(pins: T[], overrides: PinOverrideMap): T[] {
  if (overrides.size === 0) return pins;
  return pins.map((p) => {
    const o = overrides.get(p.id) ?? (p.zone.landmarkId ? overrides.get(p.zone.landmarkId) : undefined);
    return o ? { ...p, lat: o.lat, lng: o.lng } : p;
  });
}

/**
 * Хуулж тавьсан бичвэрээс координат уншина:
 *  «47.9184, 106.9177» · «47.9184 106.9177» · Google Maps-ийн холбоос (`@47.9184,106.9177,17z`, `?q=47.9184,106.9177`, `!3d47.9184!4d106.9177`).
 * Хүрээнээс гадуур эсвэл уншигдахгүй бол null.
 */
export function parseLatLng(text: string): { lat: number; lng: number } | null {
  const s = text.trim();
  if (!s) return null;
  const num = '(-?\\d{1,3}(?:\\.\\d+)?)';
  const patterns = [
    new RegExp(`!3d${num}!4d${num}`),
    new RegExp(`[?&](?:q|query|ll|destination)=${num}(?:,|%2C)\\s*${num}`, 'i'),
    new RegExp(`@${num},${num}`),
    new RegExp(`^\\(?\\s*${num}\\s*[,;\\s]\\s*${num}\\s*\\)?$`),
  ];
  for (const re of patterns) {
    const m = s.match(re);
    if (!m) continue;
    const lat = Number(m[1]);
    const lng = Number(m[2]);
    return inOverrideBounds(lat, lng) ? { lat, lng } : null;
  }
  return null;
}

/** «47.91840, 106.91770» — хуулах, харуулахад (5 орон ≈ 1 м). */
export function fmtLatLng(lat: number, lng: number): string {
  return `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
}

export function googleMapsUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
}

/** /admin → «Байршил»-ын лавлахын нэг мөр. */
export interface PinDirectoryEntry {
  targetId: string;
  category: PinOverrideCategory;
  name: string;
  /** Кодын / хүснэгтийн анхны координат. */
  baseLat: number;
  baseLng: number;
  /** Одоо Радарт харагдаж буй координат (засвар байвал тэр). */
  lat: number;
  lng: number;
  overridden: boolean;
}

/**
 * Бүх ангиллын цэгийн лавлах: эвентийн газар (LANDMARKS), буудал, эрэлтийн бүс, 24ц цэг.
 * Лавлахын газрыг дахин ашигладаг бүс тусдаа мөр болохгүй — газрынх нь засвар түүнд мөн үйлчилнэ.
 */
export function buildPinDirectory(spots: { id: string; name: string; lat: number; lng: number }[], overrides: PinOverrideMap): PinDirectoryEntry[] {
  const base: Omit<PinDirectoryEntry, 'lat' | 'lng' | 'overridden'>[] = [
    ...LANDMARKS.map((l) => ({ targetId: l.id, category: 'venue' as const, name: l.name, baseLat: l.lat, baseLng: l.lng })),
    ...TRANSPORT_HUBS.map((h) => ({ targetId: `hub:${h.id}`, category: 'hub' as const, name: h.name, baseLat: h.lat, baseLng: h.lng })),
    ...DEMAND_ZONES.filter((z) => !z.landmarkId).map((z) => ({ targetId: `zone:${z.id}`, category: 'zone' as const, name: z.name, baseLat: z.lat, baseLng: z.lng })),
    ...spots.map((s) => ({ targetId: s.id, category: 'spot' as const, name: s.name, baseLat: s.lat, baseLng: s.lng })),
  ];
  return base.map((e) => {
    const o = overrides.get(e.targetId);
    return { ...e, lat: o?.lat ?? e.baseLat, lng: o?.lng ?? e.baseLng, overridden: Boolean(o) };
  });
}

/** Нэр, ангиллаар хайна (том / жижиг үсэг хамаагүй). Хоосон хайлт — бүгд. */
export function searchPinDirectory(entries: PinDirectoryEntry[], query: string, category: PinOverrideCategory | 'all' = 'all'): PinDirectoryEntry[] {
  const q = query.trim().toLowerCase();
  return entries.filter((e) => (category === 'all' || e.category === category) && (q === '' || e.name.toLowerCase().includes(q)));
}

/**
 * Амьд эвент: газрын нэр нь лавлахын газартай таарч, тэр газарт засвар байвал эвентийн координатыг мөн дарна —
 * хуваарийн «Чиглүүлэх» болон Радарын цэг хоёул ижил, зассан байршлыг заана.
 */
export function applyEventOverrides<T extends { venue: string; lat: number; lng: number }>(events: T[], overrides: PinOverrideMap): T[] {
  if (overrides.size === 0) return events;
  return events.map((e) => {
    const known = matchVenue(e.venue);
    const landmark = known ? landmarkOfVenue(known.name) : null;
    const o = landmark ? overrides.get(landmark.id) : undefined;
    return o ? { ...e, lat: o.lat, lng: o.lng } : e;
  });
}
