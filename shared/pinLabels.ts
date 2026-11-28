/**
 * Газрын зургийн цэгийн бичил шошго ба давхцлын шүүлтүүр. Цэвэр функцүүд (Leaflet-гүй).
 *
 *  Шошго: «ОДОО» (тарж байна), «14м» (үлдсэн минут), «ОРГИЛ» (эрэлтийн бүс), «БУУЖ БН» (тээвэр ирсэн).
 *  Хотын хэмжээнд (zoom < 14): зөвхөн хамгийн чухал, бие биеэсээ ≥ 70px зайтай 5 хүртэл шошго.
 *  Гудамжны хэмжээнд (zoom ≥ 14): шошгоны хайрцаг давхцахгүй л бол бүгд харагдана.
 * Бусад цэг шошгогүй, цэвэр дүрс хэвээр — дарж болно.
 */
import type { SurgeState } from './ubTime.js';

export type LabelKind = 'venue' | 'zone' | 'hub';

/** Энэ zoom-оос эхлэн «гудамжны» горим. */
export const STREET_ZOOM = 14;
/** Хотын хэмжээнд шошготой цэгүүдийн хамгийн бага зай, px (zoom 13-т ≈ 900 м). */
export const CITY_MIN_SEPARATION_PX = 70;
/** Хотын хэмжээнд нэг дор харагдах шошгоны дээд тоо. */
export const CITY_MAX_LABELS = 5;
/** Гудамжны хэмжээнд шошгоны хайрцаг (өргөн × өндөр, цэгийн дүрстэй хамт), px. */
export const STREET_BOX_PX = { w: 60, h: 34 };

export interface MicroLabelInput {
  kind: LabelKind;
  state: SurgeState;
  /** Улбар шар үед: оргил / тарах хүртэлх минут. */
  minutes?: number | null;
  /** Буудал: нислэг бол «ГАРЧ БН» (зорчигчид гарч байна). */
  flight?: boolean;
  /** Жолооч нар «Үнэн байна» гэж баталсан — төрлөөс үл хамааран «ОДОО». */
  driverConfirmed?: boolean;
}

/** Цэгийн доорх хэт товч шошго; тайван цэгт хоосон. */
export function microLabel(p: MicroLabelInput): string {
  if (p.state === 'idle') return '';
  if (p.state === 'peak') {
    if (p.driverConfirmed || p.kind === 'venue') return 'ОДОО';
    if (p.kind === 'zone') return 'ОРГИЛ';
    return p.flight ? 'ГАРЧ БН' : 'БУУЖ БН';
  }
  return typeof p.minutes === 'number' && Number.isFinite(p.minutes) ? `${Math.max(0, Math.round(p.minutes))}м` : '';
}

/**
 * Шошгоны эрэмбэ: сонгосон цэг > ногоон (яг одоо) > улбар шар (цөөн минут үлдсэн нь түрүүлнэ).
 * Тайван цэг 0 — хэзээ ч шошго авахгүй.
 */
export function labelPriority(p: { state: SurgeState; minutes?: number | null; selected?: boolean; crowd?: number | null }): number {
  if (p.state === 'idle') return p.selected ? 1000 : 0;
  // Хүний тоо зөвхөн тэнцсэн үед шийднэ (0..0.99 — нэг минутын зөрүүг хэзээ ч давахгүй).
  const crowd = p.crowd && p.crowd > 0 ? Math.min(0.99, Math.log10(p.crowd) / 10) : 0;
  const base = p.state === 'peak' ? 300 : 200 - Math.min(99, Math.max(0, p.minutes ?? 99));
  return (p.selected ? 1000 : 0) + base + crowd;
}

/** Web-Mercator: өргөрөг / уртрагийг тухайн zoom-ын дэлхийн пиксел рүү (256px tile). */
export function projectToPixels(lat: number, lng: number, zoom: number): { x: number; y: number } {
  const scale = 256 * 2 ** zoom;
  const clamped = Math.max(-85.0511, Math.min(85.0511, lat));
  const sin = Math.sin((clamped * Math.PI) / 180);
  return {
    x: ((lng + 180) / 360) * scale,
    y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale,
  };
}

export interface LabelCandidate {
  id: string;
  lat: number;
  lng: number;
  /** Хоосон бол хэзээ ч сонгогдохгүй. */
  label: string;
  priority: number;
}

/**
 * Тухайн zoom-д шошго нь харагдах цэгүүдийн id. Эрэмбээр нь шуналтайгаар сонгоно:
 * өндөр эрэмбэтэй нь эхэлж байраа авч, түүнтэй давхцах дараагийнх нь шошгогүй үлдэнэ.
 * Гаралт оролтын дарааллаас хамаарахгүй (тэнцвэл id-аар).
 */
export function pickVisibleLabels(candidates: LabelCandidate[], zoom: number): Set<string> {
  const street = zoom >= STREET_ZOOM;
  const ranked = candidates
    .filter((c) => c.label !== '' && c.priority > 0)
    .sort((a, b) => b.priority - a.priority || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const placed: { x: number; y: number }[] = [];
  const visible = new Set<string>();
  for (const c of ranked) {
    if (!street && visible.size >= CITY_MAX_LABELS) break;
    const p = projectToPixels(c.lat, c.lng, zoom);
    const clash = placed.some((q) =>
      street
        ? Math.abs(p.x - q.x) < STREET_BOX_PX.w && Math.abs(p.y - q.y) < STREET_BOX_PX.h
        : Math.hypot(p.x - q.x, p.y - q.y) < CITY_MIN_SEPARATION_PX,
    );
    if (clash) continue;
    placed.push(p);
    visible.add(c.id);
  }
  return visible;
}
