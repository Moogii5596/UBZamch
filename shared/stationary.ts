/**
 * Жолооч зогссон эсэх — «Хүн байна уу?» асуултыг ЗӨВХӨН зогссон үед харуулахын тулд (жолоодлогын аюулгүй байдал).
 * Цэвэр функц: GPS-ийн дээжүүд (энэ төхөөрөмжийн санах ойд л, хаана ч илгээгдэхгүй) → зогссон / хөдөлж байна.
 *
 * Зогссон гэж үзэх (аль нэг нь):
 *   a) GPS хурд 10 секундийн турш < 8 км/ц (хурд мэдэгдэж байгаа бүх дээжинд);
 *   b) 15 секундийн турш мэдэгдэхүйц шилжилтгүй (≤ 25 м эсвэл GPS-ийн нарийвчлал — аль ихээр нь).
 * Хэзээ ч зогссон гэж үзэхгүй: хамгийн сүүлийн хурд ≥ 8 км/ц, GPS-гүй, эсвэл сүүлийн байршил 60 секундээс хуучин.
 * Зогссон үед утас байршил шинэчлэхээ больж болдог тул цонхны эхний байршлыг өмнөх хамгийн сүүлийн дээжээр авна.
 */

export interface GpsSample {
  /** ms */
  t: number;
  lat: number;
  lng: number;
  /** м/с; төхөөрөмж өгөхгүй бол null. */
  speed: number | null;
  /** м; мэдэгдэхгүй бол null. */
  accuracy: number | null;
}

export const STOP_SPEED_KMH = 8;
export const STOP_SPEED_MS = STOP_SPEED_KMH / 3.6;
export const SPEED_WINDOW_MS = 10_000;
export const STILL_WINDOW_MS = 15_000;
/** GPS-ийн хэлбэлзлээс илүү «мэдэгдэхүйц» шилжилт. */
export const STILL_RADIUS_M = 25;
/** Үүнээс хуучин сүүлийн байршилтай бол юу ч мэдэхгүй гэж үзнэ. */
export const MAX_FIX_AGE_MS = 60_000;
/** Санах ойд хадгалах дээжийн хугацаа. */
export const SAMPLE_BUFFER_MS = 60_000;

function metersBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = Math.PI / 180;
  const x = (b.lng - a.lng) * rad * Math.cos(((a.lat + b.lat) / 2) * rad);
  const y = (b.lat - a.lat) * rad;
  return Math.hypot(x, y) * 6_371_008.8;
}

/** Шинэ дээж нэмж, 60 секундээс хуучныг хаяна (цаг нь буцаж ирсэн дээжийг алгасна). */
export function addSample(buffer: GpsSample[], s: GpsSample): GpsSample[] {
  const last = buffer[buffer.length - 1];
  if (last && s.t < last.t) return buffer;
  return [...buffer, s].filter((x) => x.t >= s.t - SAMPLE_BUFFER_MS);
}

/** `from`-оос хойшхи дээжүүд ба түүний өмнөх хамгийн сүүлийн дээж (цонхны эхэнд хаана байсныг заана). */
function windowWithAnchor(samples: GpsSample[], from: number): { anchor: GpsSample | null; inside: GpsSample[] } {
  let anchor: GpsSample | null = null;
  const inside: GpsSample[] = [];
  for (const s of samples) {
    if (s.t <= from) anchor = s;
    else inside.push(s);
  }
  return { anchor, inside };
}

function stoppedBySpeed(samples: GpsSample[], now: number): boolean {
  const { anchor, inside } = windowWithAnchor(samples, now - SPEED_WINDOW_MS);
  if (!anchor || anchor.speed === null) return false;
  return [anchor, ...inside].every((s) => s.speed !== null && s.speed < STOP_SPEED_MS);
}

function stoppedByPosition(samples: GpsSample[], now: number): boolean {
  const { anchor, inside } = windowWithAnchor(samples, now - STILL_WINDOW_MS);
  if (!anchor) return false;
  const all = [anchor, ...inside];
  const radius = Math.max(STILL_RADIUS_M, ...all.map((s) => s.accuracy ?? 0));
  return all.every((s) => metersBetween(anchor, s) <= radius);
}

export function isStopped(samples: GpsSample[], now: number): boolean {
  const last = samples[samples.length - 1];
  if (!last || now - last.t > MAX_FIX_AGE_MS) return false;
  // Хурдтай явж байгаа үед хэзээ ч асуухгүй.
  if (last.speed !== null && last.speed >= STOP_SPEED_MS) return false;
  return stoppedBySpeed(samples, now) || stoppedByPosition(samples, now);
}
