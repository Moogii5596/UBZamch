/**
 * tengis.mn-ийн киноны цагийн хуваарийг «тарах давалгаа» болгох цэвэр функцүүд.
 *
 * Радарт кино тус бүр биш, ХЭЗЭЭ ХЭДЭН ТАНХИМ ЗЭРЭГ ТАРАХ нь чухал. Тиймээс:
 *  - тарах цаг = эхлэх + үргэлжлэх (мэдэгдэхгүй бол 115 мин) + 10 мин (реклам, төгсгөлийн бичлэг);
 *  - 15 минутын дотор тарах үзвэрүүд нэг давалгаа;
 *  - оройн / шөнийн давалгаа бүгд, өдрийнхөөс зөвхөн 2+ танхим зэрэг тарах нь л радарт орно;
 *  - салбар бүр (Тэнгис 1, Тэнгис Гэгээнтэн) тусдаа давалгаатай — радарт тус тусдаа лугшина.
 * Хуваарийг /film/{slug} хуудасны баталгаажсан бүтцээс (салбар → огноо → цагууд) уншина.
 * Сүлжээний дуудлага энд байхгүй.
 */
import { parseDuration, toUbIso, type SyncEventRow } from './_upcoming.js';
import { matchVenue, normalizeVenueText, type Venue } from './_venues.js';

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const pad = (n: number | string) => String(n).padStart(2, '0');
const MIN = 60_000;
const UB_OFFSET_MS = 8 * 3_600_000;

export const DEFAULT_MOVIE_MIN = 115;
export const EXIT_BUFFER_MIN = 10;
export const WAVE_WINDOW_MIN = 15;
export const CROWD_PER_HALL = 80;
export const TENGIS_VENUE = 'Тэнгис кино театр';
/** Радарт цэгтэй салбарууд ба external_id-д орох тогтвортой түлхүүр. */
const BRANCH_KEY: Record<string, string> = { [TENGIS_VENUE]: 'main', 'Тэнгис Гэгээнтэн': 'gegeenten' };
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
const ubDateStr = (ms: number) => {
  const d = new Date(ms + UB_OFFSET_MS);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
};
const fmtUb = (ms: number) => {
  const d = new Date(ms + UB_OFFSET_MS);
  return `${ubDateStr(ms)}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:00+08:00`;
};

// ---------------------------------------------------------------------------
// JSON / HTML → үзвэрүүд
// ---------------------------------------------------------------------------

const TITLE_KEYS = ['title', 'movie_title', 'movie_name', 'movieTitle', 'movieName', 'film_name', 'film_title', 'title_mn', 'name_mn', 'original_title'];
const MOVIE_HINT_KEYS = ['duration', 'runtime', 'poster', 'genre', 'genres', 'rating', 'trailer', 'sessions', 'showtimes', 'schedules', 'schedule', 'times', 'director', 'release_date'];
const DURATION_KEYS = ['duration', 'runtime', 'length', 'duration_min', 'duration_minutes', 'durationMinutes', 'run_time'];
const DATE_KEYS = ['date', 'show_date', 'showDate', 'day', 'screening_date', 'session_date', 'play_date'];
const START_KEYS = ['start_time', 'startTime', 'start', 'starts_at', 'start_at', 'showtime', 'show_time', 'datetime', 'date_time', 'session_time', 'begin', 'begin_time', 'time'];
const TIME_LIST_KEYS = ['times', 'showtimes', 'show_times', 'sessions', 'hours', 'schedule', 'schedules', 'seances'];
const HALL_KEYS = ['hall', 'hall_name', 'hallName', 'screen', 'screen_name', 'room', 'auditorium', 'zaal', 'tanhim'];
const BRANCH_KEYS = ['branch', 'branch_name', 'cinema', 'cinema_name', 'theatre', 'theater', 'location'];

const str = (v: unknown): string | null => {
  if (typeof v !== 'string') return null;
  const t = v.replace(/\s+/g, ' ').trim();
  return t || null;
};
const nameOf = (v: unknown): string | null => str(v) ?? (isObj(v) ? (str(v.name) ?? str(v.title) ?? str(v.name_mn)) : typeof v === 'number' ? String(v) : null);
const pickStr = (o: Json, keys: string[]): string | null => {
  for (const k of keys) {
    const v = nameOf(o[k]);
    if (v) return v;
  }
  return null;
};

function durationOf(o: Json): number | null {
  for (const k of DURATION_KEYS) {
    const v = o[k];
    if (typeof v === 'number' && v >= 40 && v <= 300) return Math.round(v);
    if (typeof v === 'string') {
      if (/^\d{2,3}$/.test(v.trim()) && +v >= 40 && +v <= 300) return +v;
      const clock = /^(\d):(\d{2})(?::\d{2})?$/.exec(v.trim());
      if (clock) return +clock[1] * 60 + +clock[2];
      const parsed = parseDuration(v);
      if (parsed && parsed >= 40 && parsed <= 300) return parsed;
    }
  }
  return null;
}

const DATE_ONLY = /^(\d{4})[-./](\d{1,2})[-./](\d{1,2})$/;
const TIME_ONLY = /^(\d{1,2})[:.](\d{2})(?::\d{2})?$/;

function dateOf(o: Json): string | null {
  for (const k of DATE_KEYS) {
    const v = str(o[k]);
    const m = v ? DATE_ONLY.exec(v.slice(0, 10)) : null;
    if (m) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
  }
  return null;
}

function startFrom(value: unknown, date: string | null): string | null {
  const full = toUbIso(value);
  // Зөвхөн огноо ("2026-11-28") бол үзвэрийн цаг биш (нээлтийн өдөр гэх мэт).
  if (full) return typeof value === 'string' && DATE_ONLY.test(value.trim()) ? null : full;
  const v = str(value);
  const t = v ? TIME_ONLY.exec(v) : null;
  if (t && date && +t[1] <= 23 && +t[2] <= 59) return `${date}T${pad(t[1])}:${t[2]}:00+08:00`;
  return null;
}

interface Ctx {
  title: string | null;
  duration: number | null;
  date: string | null;
  hall: string | null;
  branch: string | null;
}

/**
 * Дурын JSON-оос киноны үзвэрүүдийг уян хатнаар түүнэ: кино → sessions, хавтгай sessions жагсаалт,
 * огноо → кино → цагууд гэсэн түгээмэл хэлбэрүүд. Огноогүй, зөвхөн цагтай ("19:30") бол `fallbackDate`;
 * `fallbackDate` нь null бол огноогүй цагийг алгасна (таамаглахгүй).
 */
export function showtimesFromJson(json: unknown, fallbackDate: string | null): Showtime[] {
  const out = new Map<string, Showtime>();
  let nodes = 0;
  const emit = (ctx: Ctx, startIso: string | null) => {
    if (!startIso || !ctx.title || ctx.title.length < 2 || ctx.title.length > 120) return;
    const key = `${ctx.title}|${startIso}|${ctx.hall ?? ''}|${ctx.branch ?? ''}`;
    if (!out.has(key)) out.set(key, { title: ctx.title, startIso, durationMin: ctx.duration, hall: ctx.hall, branch: ctx.branch });
  };

  const walk = (node: unknown, ctx: Ctx, depth: number) => {
    if (nodes++ > 60_000 || depth > 10) return;
    if (Array.isArray(node)) {
      for (const el of node) walk(el, ctx, depth + 1);
      return;
    }
    if (!isObj(node)) return;

    const movie = isObj(node.movie) ? node.movie : isObj(node.film) ? node.film : null;
    const ownTitle =
      pickStr(node, TITLE_KEYS) ??
      (movie ? (pickStr(movie, TITLE_KEYS) ?? str(movie.name)) : null) ??
      (MOVIE_HINT_KEYS.some((k) => k in node) ? str(node.name) : null);
    const next: Ctx = {
      title: ownTitle ?? ctx.title,
      duration: durationOf(node) ?? (movie ? durationOf(movie) : null) ?? ctx.duration,
      date: dateOf(node) ?? ctx.date,
      hall: pickStr(node, HALL_KEYS) ?? ctx.hall,
      branch: pickStr(node, BRANCH_KEYS) ?? ctx.branch,
    };

    for (const k of START_KEYS) {
      if (k in node && (typeof node[k] === 'string' || typeof node[k] === 'number')) {
        emit(next, startFrom(node[k], next.date ?? fallbackDate));
        break;
      }
    }
    for (const k of TIME_LIST_KEYS) {
      const list = node[k];
      if (Array.isArray(list)) for (const el of list) if (typeof el === 'string') emit(next, startFrom(el, next.date ?? fallbackDate));
    }
    for (const v of Object.values(node)) if (Array.isArray(v) || isObj(v)) walk(v, next, depth + 1);
  };
  walk(json, { title: null, duration: null, date: null, hall: null, branch: null }, 0);
  return [...out.values()];
}

/** HTML доторх суулгасан JSON: Next (`__NEXT_DATA__`), Nuxt, `application/json`, `ld+json`. */
export function embeddedJson(html: string): unknown[] {
  const out: unknown[] = [];
  const re = /<script\b[^>]*type=["']application\/(?:ld\+)?json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    try {
      out.push(JSON.parse(m[1].trim()));
    } catch {
      /* JSON биш */
    }
  }
  const next = /<script\b[^>]*id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i.exec(html);
  if (next && !out.length) {
    try {
      out.push(JSON.parse(next[1]));
    } catch {
      /* алгасна */
    }
  }
  return out;
}

const decode = (s: string) =>
  s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const textOf = (html: string) =>
  decode(html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, '\n'))
    .replace(/[ \t\r\f\v]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim();

/**
 * `__NEXT_DATA__` (эсвэл бусад суулгасан JSON)-оос ЗӨВХӨН цэвэр бүтэцтэй үзвэрүүд: огноо нь тодорхой,
 * салбар нь радарт цэгтэй. Нэг ч ийм үзвэр байхгүй бол хоосон — дуудагч нь текстийн бүтэц рүү шилжинэ.
 */
export function showtimesFromNextData(html: string): Showtime[] {
  return embeddedJson(html)
    .flatMap((j) => showtimesFromJson(j, null))
    .filter((s) => s.branch !== null && branchVenue(s.branch) !== null);
}

const BRANCH_LINE = /^(?:тэнгис|tengis)(?=\s|$)/i;
const DURATION_LABEL = /Үргэлжлэх\s+хугацаа/i;
const DATE_OR_TIME = /(\d{4})-(\d{2})-(\d{2})|(?<![\d:.])([01]?\d|2[0-3]):([0-5]\d)(?![\d:])/g;

/** «Үргэлжлэх хугацаа: 1 ⏎ цаг ⏎ 50 ⏎ минут» → 110. Олдохгүй бол null (дуудагч 115-ыг хэрэглэнэ). */
export function filmDuration(text: string): number | null {
  const m = /Үргэлжлэх\s+хугацаа\s*:?\s*(?:(\d{1,2})\s*цаг)?\s*(?:(\d{1,3})\s*минут)?/i.exec(text);
  if (!m) return null;
  const total = +(m[1] ?? 0) * 60 + +(m[2] ?? 0);
  return total >= 30 && total <= 360 ? total : null;
}

/** Киноны нэр: <h1>, эс бөгөөс <title>-ийн эхний хэсэг, эс бөгөөс текстийн эхний мөр. */
export function filmTitle(html: string, lines: string[]): string | null {
  const h1 = /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(html);
  const fromH1 = h1 ? textOf(h1[1]).replace(/\n/g, ' ').trim() : '';
  if (fromH1.length >= 2) return fromH1.slice(0, 120);
  const t = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const fromTitle = t ? decode(t[1]).split(/\s[|–—-]\s/)[0].replace(/\s+/g, ' ').trim() : '';
  if (fromTitle.length >= 2 && !BRANCH_LINE.test(fromTitle)) return fromTitle.slice(0, 120);
  return lines.find((l) => l.length >= 2 && l.length <= 120) ?? null;
}

/**
 * tengis.mn/film/{slug} хуудасны баталгаажсан бүтэц (тагуудыг мөр болгон задалсны дараа):
 *   Киноны нэр · насны ангилал · төрөл · «Тэнгис 1» · 2026-11-28 · 19:50 · 2026-11-29 · 19:50 ·
 *   «Тэнгис Гэгээнтэн» · 2026-11-28 · 16:00 … · «Үргэлжлэх хугацаа:» · 1 · цаг · 50 · минут
 * Салбар → огноо → цаг гэсэн төлөвт машин. Салбар, огноо хоёулаа тодорхой болсон үед л цагийг авна.
 */
export function showtimesFromFilmPage(html: string): Showtime[] {
  const text = textOf(html);
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const title = filmTitle(html, lines);
  if (!title) return [];
  const durationMin = filmDuration(text);

  const out = new Map<string, Showtime>();
  let branch: string | null = null;
  let date: string | null = null;
  for (const line of lines) {
    if (DURATION_LABEL.test(line)) {
      // Хуваарийн хэсэг дууслаа — дараагийн салбарын гарчиг хүртэл цаг авахгүй.
      branch = null;
      date = null;
      continue;
    }
    if (line.length > 40) continue;
    if (BRANCH_LINE.test(line) && !/\d{1,2}:\d{2}|\d{4}-\d{2}/.test(line)) {
      branch = line;
      date = null;
      continue;
    }
    if (!branch) continue;
    for (const m of line.matchAll(DATE_OR_TIME)) {
      if (m[1]) date = `${m[1]}-${m[2]}-${m[3]}`;
      else if (date) {
        const startIso = `${date}T${pad(m[4])}:${m[5]}:00+08:00`;
        out.set(`${branch}|${startIso}`, { title, startIso, durationMin, hall: null, branch });
      }
    }
  }
  return [...out.values()];
}

/** Нүүр хуудаснаас (HTML болон суулгасан JSON доторх) давхардалгүй /film/{slug} URL-ууд, гарсан дарааллаар; өөр сайтын холбоосыг авахгүй. */
export function filmUrlsFromHome(html: string, base: string): string[] {
  const origin = new URL(base).origin;
  const seen = new Set<string>();
  for (const m of html.matchAll(/(?:(?<=tengis\.mn)|(?<![\w.-]))\/film\/([A-Za-z0-9][A-Za-z0-9_%.-]{0,120})/g)) {
    const slug = m[1].replace(/[.]+$/, '');
    if (slug && !PRIVATE_PATH.test(slug)) seen.add(`${origin}/film/${slug}`);
  }
  return [...seen];
}

// ---------------------------------------------------------------------------
// Үзвэрүүд → тарах давалгаа
// ---------------------------------------------------------------------------

/** Салбарын нэр нь үндсэн Тэнгис кино театрыг (Тэнгис 1) заасан эсэх (хоосон бол үндсэн гэж үзнэ). */
export function isMainBranch(branch: string | null): boolean {
  if (!branch) return true;
  const rest = normalizeVenueText(branch)
    .replace(new RegExp([ 'тэнгис', 'tengis', 'кино театр', 'кинотеатр', 'cinema', 'үндсэн', 'main', 'төв салбар', 'салбар', 'branch', 'улаанбаатар', 'ulaanbaatar' ].map(normalizeVenueText).join('|'), 'g'), ' ')
    .replace(/[\s\-–—|/]+/g, '')
    .replace(/^1$/, '');
  return rest.length === 0;
}

/** Салбарын нэр → радарын цэг. Танигдаагүй салбар (шинэ салбар г.м.) бол null — «Байршил шалгах». */
export function branchVenue(branch: string | null): Venue | null {
  const v = matchVenue(branch);
  if (v && v.name !== TENGIS_VENUE && BRANCH_KEY[v.name]) return v;
  return isMainBranch(branch) ? matchVenue(TENGIS_VENUE) : null;
}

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
export function groupWaves(showtimes: Showtime[], venue: string = TENGIS_VENUE): Wave[] {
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

/**
 * Үзвэрүүдээс радарын мөрүүд: өнөөдөр + маргаашийн, тарж дуусаагүй давалгаанууд — САЛБАР ТУС БҮРЭЭР.
 * Оройн / шөнийн давалгаа бүгд; өдрийнхөөс зөвхөн 2+ танхим зэрэг тарах нь.
 */
export function buildWaves(showtimes: Showtime[], nowMs: number): WaveResult {
  const today = ubDay(nowMs);
  const unmapped = new Set<string>();
  const byVenue = new Map<Venue, Showtime[]>();
  let inWindow = 0;
  for (const s of showtimes) {
    const startMs = Date.parse(s.startIso);
    if (!Number.isFinite(startMs)) continue;
    const dayDiff = ubDay(startMs) - today;
    if (dayDiff < 0 || dayDiff > 1 || exitTimeMs(s) <= nowMs) continue;
    inWindow++;
    const venue = branchVenue(s.branch);
    if (!venue) unmapped.add(s.branch!.trim());
    else byVenue.set(venue, [...(byVenue.get(venue) ?? []), s]);
  }

  let total = 0;
  const kept: Wave[] = [];
  const rows: SyncEventRow[] = [];
  const perVenue: Record<string, number> = {};
  for (const [venue, list] of byVenue) {
    const waves = groupWaves(list, venue.name);
    total += waves.length;
    for (const w of waves) {
      if (!isEveningExit(w.endMs) && w.hallCount < 2) continue;
      kept.push(w);
      perVenue[venue.name] = (perVenue[venue.name] ?? 0) + 1;
      const duration = Math.min(1440, Math.max(15, Math.round((w.endMs - w.startMs) / MIN)));
      rows.push({
        external_id: `tengis:${BRANCH_KEY[venue.name]}:${fmtUb(w.endMs).slice(0, 16)}+08:00`,
        title: waveTitle(w).slice(0, 160),
        venue: venue.name,
        lat: venue.lat,
        lng: venue.lng,
        crowd_estimate: Math.min(venue.crowd, CROWD_PER_HALL * w.hallCount),
        // DB нь ends_at = starts_at + duration гэж тооцдог тул эхлэх цагийг тарах цагаас буцааж гаргана.
        starts_at: fmtUb(w.endMs - duration * MIN),
        duration_minutes: duration,
        category: 'Кино',
        ticket_url: 'https://tengis.mn/',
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

// ---------------------------------------------------------------------------
// robots.txt, хуудас нээх, оношилгоо
// ---------------------------------------------------------------------------

/** `User-agent: *`-ийн Disallow дүрмүүд (хамгийн урт таарсан Allow / Disallow ялна). */
export function robotsAllows(robots: string, path: string): boolean {
  let applies = false;
  let best: { len: number; allow: boolean } = { len: -1, allow: true };
  for (const raw of robots.split('\n')) {
    const line = raw.split('#')[0].trim();
    const i = line.indexOf(':');
    if (i < 0) continue;
    const key = line.slice(0, i).trim().toLowerCase();
    const value = line.slice(i + 1).trim();
    if (key === 'user-agent') applies = value === '*';
    else if (applies && (key === 'disallow' || key === 'allow') && value) {
      const prefix = value.replace(/\*.*$/, '');
      if (path.startsWith(prefix) && prefix.length > best.len) best = { len: prefix.length, allow: key === 'allow' };
    }
  }
  return best.allow;
}

/** Нэвтрэлт, захиалга, суудал, төлбөртэй холбоотой замд огт хүрэхгүй. */
export const PRIVATE_PATH = /login|logout|auth|token|otp|password|register|signup|user|profile|account|order|payment|pay|cart|checkout|invoice|qpay|bank|wallet|seat|booking|book|purchase|refund|admin|upload|verify/i;
export function detectSiteType(html: string): string {
  if (/__NEXT_DATA__|\/_next\//.test(html)) return 'Next.js';
  if (/__NUXT__|\/_nuxt\//.test(html)) return 'Nuxt';
  if (/wp-content|wp-includes|wp-json/.test(html)) return 'WordPress';
  const text = textOf(html);
  if (/<div[^>]+id=["'](?:root|app)["']/.test(html) && text.length < 400) return 'SPA (React/Vue — HTML-д агуулгагүй)';
  if (/ng-version|ng-app/.test(html)) return 'Angular';
  return text.length < 300 ? 'SPA (агуулга JS-ээр ачаалагддаг)' : 'SSR HTML';
}

export interface TengisProbe {
  url: string;
  status: number | string;
  contentType?: string;
  bytes?: number;
  showtimes?: number;
}

/** Хуваарийн хэсгийн ~1000 тэмдэгт: эхний "HH:MM" эсвэл «хуваарь» гэсэн үгийн орчим; үгүй бол эхлэл. */
export function scheduleSnippet(body: string, contentType: string, max = 1000): string {
  if (/json/i.test(contentType) || /^[[{]/.test(body.trim())) return body.trim().slice(0, max);
  const text = textOf(body);
  const at = Math.max(text.search(/хуваарь|schedule|showtime/i), -1);
  const time = text.search(/(?<!\d)(?:1\d|2[0-3]):[0-5]\d(?!\d)/);
  const start = Math.max(0, (time >= 0 ? time : at >= 0 ? at : 0) - 250);
  return text.slice(start, start + max).replace(/\n/g, ' ⏎ ');
}

export function formatTengisDiagnostic(d: { siteType: string; probes: TengisProbe[]; discovered: string[]; scripts: string[]; snippetFrom: string; snippet: string }, limit = 3000): string {
  const short = (u: string) => u.replace(/^https?:\/\//, '');
  const lines = [
    '[Tengis оношилгоо]',
    `Сайтын төрөл: ${d.siteType}`,
    ...d.probes.map((p) => `GET ${short(p.url)} → ${p.status}${p.contentType ? ` | ${p.contentType.split(';')[0]}` : ''}${p.bytes !== undefined ? ` | ${p.bytes} тэмдэгт` : ''}${p.showtimes !== undefined ? ` | үзвэр: ${p.showtimes}` : ''}`),
    `Олдсон /film хуудас: ${d.discovered.map(short).join(' ; ') || 'олдсонгүй'}`,
    `Script: ${d.scripts.slice(0, 8).map((s) => s.split('/').slice(-2).join('/')).join(', ') || 'олдсонгүй'}`,
    `Хэсэг (${short(d.snippetFrom)}):`,
    d.snippet,
  ];
  return lines.join('\n').slice(0, limit);
}
