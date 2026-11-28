/**
 * Газрын зургийн цэгийн бөөгнөрөл (cluster). Цэвэр функц (Leaflet-гүй), тухайн zoom-ын дэлгэцийн
 * пикселийн зайгаар шийднэ:
 *  - Бие биеэсээ `radiusPx`-ээс ойр цэгүүд нэг бөөгнөрөл болж, тоогоороо харагдана.
 *  - Томруулахад (zoom) пикселийн зай өсөж, бөөгнөрөл задарна; `disableAtZoom`-оос эхлэн огт нэгтгэхгүй.
 *  - Сонгосон цэг хэзээ ч нэгтгэгдэхгүй.
 *  - Оргил (ногоон) цэг агуулсан бөөгнөрөл `peak` = true — «ОРГИЛ» шошгоо хадгална.
 * Гаралт оролтын дарааллаас хамаарахгүй (эрэмбэ тэнцвэл id-аар).
 */
import { projectToPixels } from './pinLabels.js';
import type { SurgeState } from './ubTime.js';

/** Энэ хүртэлх дэлгэцийн зайтай (px) цэгүүд нэгтгэгдэнэ. 30px цэг + 48px товших талбайтай таарна. */
export const CLUSTER_RADIUS_PX = 44;
/** Энэ zoom-оос эхлэн (гудамжны ойрын түвшин) бөөгнөрөлгүй. */
export const CLUSTER_DISABLE_ZOOM = 17;

/** Бөөгнөрлийн өнгө: ногоон > амьд дохио (улаан) > улбар шар > тайван. */
export type ClusterTone = SurgeState | 'live';

export interface ClusterItem {
  id: string;
  lat: number;
  lng: number;
  tone: ClusterTone;
  /** Сонгосон цэг — үргэлж тусдаа. */
  pinned?: boolean;
  /** Тооцоолсон хүний тоо (мэдэгдэхгүй бол null). */
  crowd?: number | null;
}

export interface MapCluster {
  /** Тогтвортой түлхүүр: гишүүдийн id-ийн хамгийн эхнийх. */
  id: string;
  lat: number;
  lng: number;
  count: number;
  ids: string[];
  tone: ClusterTone;
  /** Оргил цэг агуулсан — «ОРГИЛ» шошго харагдана. */
  peak: boolean;
  /** Оргил гишүүдийн тооцоолсон хүний нийлбэр — «ОРГИЛ» шошгыг хязгаарлахад эрэмбэлнэ. */
  peakCrowd: number;
  bounds: { south: number; west: number; north: number; east: number };
}

export interface ClusterResult {
  /** Тусдаа зурагдах цэгүүдийн id. */
  singles: Set<string>;
  clusters: MapCluster[];
}

const TONE_RANK: Record<ClusterTone, number> = { peak: 3, live: 2, surge: 1, idle: 0 };

export function clusterLabel(c: Pick<MapCluster, 'peak'>): string {
  return c.peak ? 'ОРГИЛ' : '';
}

/** «99+» хүртэл. */
export function clusterCountText(count: number): string {
  return count > 99 ? '99+' : String(count);
}

/**
 * Шуналтай (greedy) бөөгнөрүүлэлт: эрэмбээр нь (оргил түрүүнд) цэг бүр «үр» болж,
 * өөрөөс нь `radiusPx` дотор байгаа, хараахан хуваарилагдаагүй цэгүүдийг өөртөө нэгтгэнэ.
 */
export function clusterItems(
  items: ClusterItem[],
  zoom: number,
  opts: { radiusPx?: number; disableAtZoom?: number } = {},
): ClusterResult {
  const radius = opts.radiusPx ?? CLUSTER_RADIUS_PX;
  const disableAt = opts.disableAtZoom ?? CLUSTER_DISABLE_ZOOM;
  const singles = new Set<string>();
  const clusters: MapCluster[] = [];

  if (zoom >= disableAt) {
    for (const it of items) singles.add(it.id);
    return { singles, clusters };
  }

  const pool = items
    .filter((it) => {
      if (it.pinned) singles.add(it.id);
      return !it.pinned;
    })
    .map((it) => ({ it, p: projectToPixels(it.lat, it.lng, zoom) }))
    .sort((a, b) => TONE_RANK[b.it.tone] - TONE_RANK[a.it.tone] || (a.it.id < b.it.id ? -1 : a.it.id > b.it.id ? 1 : 0));

  const taken = new Set<string>();
  for (const seed of pool) {
    if (taken.has(seed.it.id)) continue;
    taken.add(seed.it.id);
    const members = [seed];
    for (const other of pool) {
      if (taken.has(other.it.id)) continue;
      if (Math.hypot(other.p.x - seed.p.x, other.p.y - seed.p.y) <= radius) {
        taken.add(other.it.id);
        members.push(other);
      }
    }
    if (members.length === 1) {
      singles.add(seed.it.id);
      continue;
    }
    let lat = 0;
    let lng = 0;
    let tone: ClusterTone = 'idle';
    const bounds = { south: Infinity, west: Infinity, north: -Infinity, east: -Infinity };
    for (const { it } of members) {
      lat += it.lat;
      lng += it.lng;
      if (TONE_RANK[it.tone] > TONE_RANK[tone]) tone = it.tone;
      bounds.south = Math.min(bounds.south, it.lat);
      bounds.north = Math.max(bounds.north, it.lat);
      bounds.west = Math.min(bounds.west, it.lng);
      bounds.east = Math.max(bounds.east, it.lng);
    }
    const ids = members.map((m) => m.it.id).sort();
    clusters.push({
      id: ids[0],
      lat: lat / members.length,
      lng: lng / members.length,
      count: members.length,
      ids,
      tone,
      peak: members.some((m) => m.it.tone === 'peak'),
      peakCrowd: members.reduce((sum, m) => sum + (m.it.tone === 'peak' ? Math.max(0, m.it.crowd ?? 0) : 0), 0),
      bounds,
    });
  }
  clusters.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return { singles, clusters };
}

/** «ОРГИЛ» шошготой бөөгнөрөл харагдаж буйн энэ хувиас их бол хязгаарлана. */
export const PEAK_LABEL_MAX_SHARE = 1 / 3;
/** Хязгаарласан үед шошгоо хадгалах бөөгнөрлийн тоо. */
export const PEAK_LABEL_TOP_N = 3;

export interface PeakLabelPick {
  /** «ОРГИЛ» шошго харагдах бөөгнөрлийн id. */
  labeled: Set<string>;
  /** Оргил цэг агуулсан харагдаж буй бөөгнөрлийн тоо (хязгаарлахаас өмнө). */
  peakCount: number;
  visibleCount: number;
  limited: boolean;
}

/**
 * Харагдаж буй бөөгнөрлийн гуравны нэгээс илүү нь оргил бол шошго утгаа алдана — тэр үед зөвхөн
 * тооцоолсон хүний тоогоор эхний 3-т л «ОРГИЛ» үлдээнэ (тэнцвэл id-аар).
 */
export function pickPeakLabels(visible: MapCluster[]): PeakLabelPick {
  const peaks = visible.filter((c) => c.peak);
  const limited = peaks.length > visible.length * PEAK_LABEL_MAX_SHARE;
  const chosen = limited
    ? [...peaks].sort((a, b) => b.peakCrowd - a.peakCrowd || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)).slice(0, PEAK_LABEL_TOP_N)
    : peaks;
  return { labeled: new Set(chosen.map((c) => c.id)), peakCount: peaks.length, visibleCount: visible.length, limited };
}
