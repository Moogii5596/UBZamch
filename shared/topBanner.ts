/**
 * Газрын зургийн зайн туслахууд (Haversine, км-ийн бичвэр). Радарын зөвлөмжийн эрэмбэ нэг л газар —
 * shared/topPicks.ts («Одоо очих шилдэг 3» ба доод самбар хоёулаа түүнийг ашиглана).
 */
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

export function fmtKm(km: number): string {
  if (km < 0.1) return '100 м дотор';
  return km < 10 ? `${km.toFixed(1)} км` : `${Math.round(km)} км`;
}
