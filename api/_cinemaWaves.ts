/**
 * Кино театрын «тарах давалгаа»-ны нийтлэг хөдөлгүүр (tengis.mn, urgoo.mn … бүгд үүнийг хэрэглэнэ).
 *
 * Радарт кино тус бүр биш, ХЭЗЭЭ ХЭДЭН ТАНХИМ ЗЭРЭГ ТАРАХ нь чухал. Тиймээс:
 *  - тарах цаг = эхлэх + үргэлжлэх (мэдэгдэхгүй бол 115 мин) + 10 мин (реклам, төгсгөлийн бичлэг);
 *  - эхний тарах цагаас 15 минутын доторх үзвэрүүд нэг давалгаа — САЛБАР ТУС БҮРЭЭР;
 *  - хүний тоо = 80 × танхим, салбарын багтаамжаас хэтрэхгүй;
 *  - оройн (≥17:30) / шөнийн (05:00 хүртэл) давалгаа бүгд, өдрийнхөөс зөвхөн 2+ танхим зэрэг тарах нь;
 *  - зөвхөн өнөөдөр + маргааш (УБ-ын цаг, +08:00), тарж дуусаагүй үзвэр.
 * Сүлжээний дуудлага энд байхгүй.
 */
import type { SyncEventRow } from './_upcoming.js';
import type { Venue } from './_venues.js';

export const pad = (n: number | string) => String(n).padStart(2, '0');
const MIN = 60_000;
const UB_OFFSET_MS = 8 * 3_600_000;

export const DEFAULT_MOVIE_MIN = 115;
export const EXIT_BUFFER_MIN = 10;
export const WAVE_WINDOW_MIN = 15;
export const CROWD_PER_HALL = 80;
/** Оройн давалгаа гэж үзэх тарах цагийн доод хязгаар (УБ-ын цагаар, минутаар). */
const EVENING_FROM_MIN = 17 * 60 + 30;
/** Шөнө дунд давсан (00:00–05:00) тарах цаг мөн «орой / шөнө». */
const NIGHT_UNTIL_MIN = 5 * 60;

export interface Showtime {
  title: string;
  /** УБ-ын цагаар ISO (+08:00). */
  startIso: string;
  durationMin: number | null;
  hall: string | null;
  branch: string | null;
}

const ubDay = (ms: number) => Math.floor((ms + UB_OFFSET_MS) / 86_400_000);
const ubMinuteOfDay = (ms: number) => {
  const d = new Date(ms + UB_OFFSET_MS);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
};
export const ubDateStr = (ms: number) => {
  const d = new Date(ms + UB_OFFSET_MS);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
};
const fmtUb = (ms: number) => {
  const d = new Date(ms + UB_OFFSET_MS);
  return `${ubDateStr(ms)}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:00+08:00`;
};

export interface Wave {
  /** Салбарын (радарын цэгийн) нэр. */
  venue: string;
  endMs: number;
  startMs: number;
  titles: string[];
  hallCount: number;
  screenings: number;
}

export interface WaveResult {
  rows: SyncEventRow[];
  /** Лавлахад байхгүй салбарын нэрс — «Байршил шалгах». Тэдгээрийн үзвэрийг радарт оруулахгүй. */
  unmappedBranches: string[];
  stats: {
    showtimes: number;
    /** Өнөөдөр, маргаашийн, тарж дуусаагүй үзвэр. */
    inWindow: number;
    waves: number;
    /** Өдрийн ганц танхимын давалгаа гэж хассан. */
    droppedDaytime: number;
    /** Салбар тус бүрээс радарт орсон давалгааны тоо. */
    perVenue: Record<string, number>;
  };
  /** Радарт орсон давалгаануудын товч (тайланд). */
  kept: Wave[];
}

export const exitTimeMs = (s: Showtime): number => Date.parse(s.startIso) + ((s.durationMin ?? DEFAULT_MOVIE_MIN) + EXIT_BUFFER_MIN) * MIN;

/** Оройн / шөнийн тарах цаг: 17:30-аас хойш, эсвэл шөнө дундаас 05:00 хүртэл. */
export function isEveningExit(endMs: number): boolean {
  const m = ubMinuteOfDay(endMs);
  return m >= EVENING_FROM_MIN || m < NIGHT_UNTIL_MIN;
}

/** Тарах цагаар эрэмбэлж, эхний тарах цагаас 15 минутын доторхийг нэг давалгаа болгоно. */
export function groupWaves(showtimes: Showtime[], venue: string): Wave[] {
  // Ижил цагт тарах үзвэрүүдийг нэрээр эрэмбэлнэ — хуудас татсан дарааллаас гарчиг хамаарахгүй.
  const sorted = [...showtimes].sort((a, b) => exitTimeMs(a) - exitTimeMs(b) || (a.title < b.title ? -1 : a.title > b.title ? 1 : 0));
  const waves: { endMs: number; items: Showtime[] }[] = [];
  for (const s of sorted) {
    const end = exitTimeMs(s);
    const last = waves[waves.length - 1];
    if (last && end - last.endMs <= WAVE_WINDOW_MIN * MIN) last.items.push(s);
    else waves.push({ endMs: end, items: [s] });
  }
  return waves.map((w) => {
    const halls = new Set(w.items.map((s) => s.hall).filter(Boolean));
    // Танхимын нэр мэдэгдэхгүй бол үзвэр бүр өөр танхимд гэж үзнэ (нэг танхимд зэрэг хоёр кино гардаггүй).
    const hallCount = halls.size > 0 ? Math.max(halls.size, w.items.filter((s) => !s.hall).length + halls.size) : w.items.length;
    return {
      venue,
      endMs: w.endMs,
      startMs: Math.min(...w.items.map((s) => Date.parse(s.startIso))),
      titles: [...new Set(w.items.map((s) => s.title))],
      hallCount,
      screenings: w.items.length,
    };
  });
}

export function waveTitle(w: Wave): string {
  if (w.hallCount < 2) return w.titles[0];
  const shown = w.titles.slice(0, 3).join(', ');
  return `${w.hallCount} танхим зэрэг тарна (${shown}${w.titles.length > 3 ? '…' : ''})`;
}
/** Нэг кино театрын сүлжээний тохиргоо. */
export interface CinemaSource {
  /** external_id-ийн угтвар: `tengis`, `urgoo`. */
  idPrefix: string;
  ticketUrl: string;
  /** Салбарын нэр → радарын цэг + external_id-д орох тогтвортой түлхүүр. Танигдаагүй бол null. */
  resolve: (branch: string | null) => { venue: Venue; key: string } | null;
}

/**
 * Үзвэрүүдээс радарын мөрүүд: өнөөдөр + маргаашийн, тарж дуусаагүй давалгаанууд — САЛБАР ТУС БҮРЭЭР.
 * Оройн / шөнийн давалгаа бүгд; өдрийнхөөс зөвхөн 2+ танхим зэрэг тарах нь.
 * Танигдаагүй салбарын үзвэрийг аль ч цэг дээр наахгүй — нэрийг нь `unmappedBranches`-д буцаана.
 */
export function buildCinemaWaves(showtimes: Showtime[], nowMs: number, source: CinemaSource): WaveResult {
  const today = ubDay(nowMs);
  const unmapped = new Set<string>();
  const byVenue = new Map<Venue, { key: string; list: Showtime[] }>();
  let inWindow = 0;
  for (const s of showtimes) {
    const startMs = Date.parse(s.startIso);
    if (!Number.isFinite(startMs)) continue;
    const dayDiff = ubDay(startMs) - today;
    if (dayDiff < 0 || dayDiff > 1 || exitTimeMs(s) <= nowMs) continue;
    inWindow++;
    const hit = source.resolve(s.branch);
    if (!hit) unmapped.add(s.branch?.trim() || '(салбар тодорхойгүй)');
    else {
      const entry = byVenue.get(hit.venue) ?? { key: hit.key, list: [] };
      entry.list.push(s);
      byVenue.set(hit.venue, entry);
    }
  }

  let total = 0;
  const kept: Wave[] = [];
  const rows: SyncEventRow[] = [];
  const perVenue: Record<string, number> = {};
  for (const [venue, { key, list }] of byVenue) {
    const waves = groupWaves(list, venue.name);
    total += waves.length;
    for (const w of waves) {
      if (!isEveningExit(w.endMs) && w.hallCount < 2) continue;
      kept.push(w);
      perVenue[venue.name] = (perVenue[venue.name] ?? 0) + 1;
      const duration = Math.min(1440, Math.max(15, Math.round((w.endMs - w.startMs) / MIN)));
      rows.push({
        external_id: `${source.idPrefix}:${key}:${fmtUb(w.endMs).slice(0, 16)}+08:00`,
        title: waveTitle(w).slice(0, 160),
        venue: venue.name,
        lat: venue.lat,
        lng: venue.lng,
        crowd_estimate: Math.min(venue.crowd, CROWD_PER_HALL * w.hallCount),
        // DB нь ends_at = starts_at + duration гэж тооцдог тул эхлэх цагийг тарах цагаас буцааж гаргана.
        starts_at: fmtUb(w.endMs - duration * MIN),
        duration_minutes: duration,
        category: 'Кино',
        ticket_url: source.ticketUrl,
        needs_review: false,
      });
    }
  }
  const endOf = (r: SyncEventRow) => Date.parse(r.starts_at) + r.duration_minutes * MIN;
  rows.sort((a, b) => endOf(a) - endOf(b) || a.external_id.localeCompare(b.external_id));
  kept.sort((a, b) => a.endMs - b.endMs);

  return {
    rows,
    unmappedBranches: [...unmapped],
    stats: { showtimes: showtimes.length, inWindow, waves: total, droppedDaytime: total - kept.length, perVenue },
    kept,
  };
}
