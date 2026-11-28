/**
 * tengis.mn-ийн киноны цагийн хуваарийг «тарах давалгаа» болгох цэвэр функцүүд.
 *
 * Радарт кино тус бүр биш, ХЭЗЭЭ ХЭДЭН ТАНХИМ ЗЭРЭГ ТАРАХ нь чухал. Тиймээс:
 *  - тарах цаг = эхлэх + үргэлжлэх (мэдэгдэхгүй бол 115 мин) + 10 мин (реклам, төгсгөлийн бичлэг);
 *  - 15 минутын дотор тарах үзвэрүүд нэг давалгаа;
 *  - оройн / шөнийн давалгаа бүгд, өдрийнхөөс зөвхөн 2+ танхим зэрэг тарах нь л радарт орно.
 * Сүлжээний дуудлага энд байхгүй.
 */
import { parseDuration, toUbIso, type SyncEventRow } from './_upcoming.js';
import { matchVenue, normalizeVenueText } from './_venues.js';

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
  if (full) return full;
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
 * огноо → кино → цагууд гэсэн түгээмэл хэлбэрүүд. Огноогүй, зөвхөн цагтай ("19:30") бол `fallbackDate`.
 */
export function showtimesFromJson(json: unknown, fallbackDate: string): Showtime[] {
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
 * SSR HTML-ийн болгоомжтой таамаглал: гарчиг (h1–h5) бүрийн дараах хэсэгт байгаа "HH:MM" цагуудыг
 * тухайн киноны үзвэр гэж үзнэ. Ажлын цаг ("09:00–22:00") мэт завсрыг тооцохгүй; дор хаяж 2 кино
 * цагтай олдоогүй бол хуваарийн хуудас биш гэж үзээд юу ч буцаахгүй.
 */
export function showtimesFromHtmlHeadings(html: string, date: string): Showtime[] {
  const body = html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ');
  const parts = body.split(/<h[1-5]\b[^>]*>/i).slice(1);
  const out: Showtime[] = [];
  let movies = 0;
  for (const part of parts) {
    const end = part.search(/<\/h[1-5]>/i);
    if (end < 0) continue;
    const title = textOf(part.slice(0, end)).replace(/\n/g, ' ').trim();
    if (title.length < 2 || title.length > 90 || /^\d|хуваарь|schedule|холбоо|contact|мэдээ|news|өнөөдөр|маргааш/i.test(title)) continue;
    const text = textOf(part.slice(end)).slice(0, 1500);
    const times: string[] = [];
    const re = /(?<![\d:.])([01]?\d|2[0-3])[:.]([0-5]\d)(?![\d:])(\s*[-–—]\s*(?:[01]?\d|2[0-3])[:.][0-5]\d)?/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      if (m[3]) continue; // "09:00–22:00" — завсар, үзвэр биш
      const hh = +m[1];
      if (hh < 9 && hh > 2) continue; // 03:00–08:59-д үзвэр эхэлдэггүй
      const t = `${pad(m[1])}:${m[2]}`;
      if (!times.includes(t)) times.push(t);
    }
    if (times.length === 0 || times.length > 14) continue;
    // «2 цаг 40 минут» хэлбэрийг эхэлж шалгана — эс бөгөөс «40 минут» гэж буруу уншина.
    const hm = /(\d\s*(?:цаг|ц)\s*\d{1,2}\s*(?:минут|мин|м))/i.exec(text);
    const mins = /(?<!\d)(\d{2,3})\s*(?:минут|мин|min)/i.exec(text);
    const duration = hm ? parseDuration(hm[1]) : mins && +mins[1] >= 40 && +mins[1] <= 300 ? +mins[1] : null;
    movies++;
    for (const t of times) out.push({ title, startIso: `${date}T${t}:00+08:00`, durationMin: duration && duration >= 40 ? duration : null, hall: null, branch: null });
  }
  return movies >= 2 ? out : [];
}

/** Нэг хуудаснаас (JSON эсвэл HTML) үзвэрүүдийг гаргана. */
export function showtimesFromPage(body: string, contentType: string, nowMs: number): Showtime[] {
  const today = ubDateStr(nowMs);
  const trimmed = body.trim();
  if (/json/i.test(contentType) || /^[[{]/.test(trimmed)) {
    try {
      return showtimesFromJson(JSON.parse(trimmed), today);
    } catch {
      /* HTML гэж үзээд үргэлжлүүлнэ */
    }
  }
  const fromJson = embeddedJson(body).flatMap((j) => showtimesFromJson(j, today));
  return fromJson.length > 0 ? fromJson : showtimesFromHtmlHeadings(body, today);
}

// ---------------------------------------------------------------------------
// Үзвэрүүд → тарах давалгаа
// ---------------------------------------------------------------------------

/** Салбарын нэр нь үндсэн Тэнгис кино театрыг заасан эсэх (хоосон бол үндсэн гэж үзнэ). */
export function isMainBranch(branch: string | null): boolean {
  if (!branch) return true;
  const rest = normalizeVenueText(branch)
    .replace(new RegExp([ 'тэнгис', 'tengis', 'кино театр', 'кинотеатр', 'cinema', 'үндсэн', 'main', 'төв салбар', 'салбар', 'branch', 'улаанбаатар', 'ulaanbaatar' ].map(normalizeVenueText).join('|'), 'g'), ' ')
    .replace(/[\s\-–—|/]+/g, '');
  return rest.length === 0;
}

export interface Wave {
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
export function groupWaves(showtimes: Showtime[]): Wave[] {
  const sorted = [...showtimes].sort((a, b) => exitTimeMs(a) - exitTimeMs(b));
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
 * Үзвэрүүдээс радарын мөрүүд: өнөөдөр + маргаашийн, тарж дуусаагүй, үндсэн салбарын давалгаанууд.
 * Оройн / шөнийн давалгаа бүгд; өдрийнхөөс зөвхөн 2+ танхим зэрэг тарах нь.
 */
export function buildWaves(showtimes: Showtime[], nowMs: number): WaveResult {
  const venue = matchVenue(TENGIS_VENUE)!;
  const today = ubDay(nowMs);
  const unmapped = new Set<string>();
  const main: Showtime[] = [];
  let inWindow = 0;
  for (const s of showtimes) {
    const startMs = Date.parse(s.startIso);
    if (!Number.isFinite(startMs)) continue;
    const dayDiff = ubDay(startMs) - today;
    if (dayDiff < 0 || dayDiff > 1 || exitTimeMs(s) <= nowMs) continue;
    inWindow++;
    if (isMainBranch(s.branch)) main.push(s);
    else unmapped.add(s.branch!.trim());
  }

  const waves = groupWaves(main);
  const kept = waves.filter((w) => isEveningExit(w.endMs) || w.hallCount >= 2);
  const rows: SyncEventRow[] = kept.map((w) => {
    const duration = Math.min(1440, Math.max(15, Math.round((w.endMs - w.startMs) / MIN)));
    // DB нь ends_at = starts_at + duration гэж тооцдог тул эхлэх цагийг тарах цагаас буцааж гаргана.
    const startIso = fmtUb(w.endMs - duration * MIN);
    return {
      external_id: `tengis:main:${fmtUb(w.endMs).slice(0, 16)}+08:00`,
      title: waveTitle(w).slice(0, 160),
      venue: venue.name,
      lat: venue.lat,
      lng: venue.lng,
      crowd_estimate: Math.min(venue.crowd, CROWD_PER_HALL * w.hallCount),
      starts_at: startIso,
      duration_minutes: duration,
      category: 'Кино',
      ticket_url: 'https://tengis.mn/',
      needs_review: false,
    };
  });

  return {
    rows,
    unmappedBranches: [...unmapped],
    stats: { showtimes: showtimes.length, inWindow, waves: waves.length, droppedDaytime: waves.length - kept.length },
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
const SCHEDULE_HINT = /schedule|showtime|session|timetable|now-?showing|nowshowing|movies?|films?|cinema|program|хуваарь|кино|үзвэр|цагийн/i;

/** Нүүр хуудаснаас хуваарь / нийтийн API байж болох ижил хостын URL-уудыг (магадлалаар эрэмбэлж) олно. */
export function discoverScheduleUrls(html: string, base: string, cap = 8): string[] {
  const origin = new URL(base).origin;
  const scored = new Map<string, number>();
  const add = (raw: string, score: number) => {
    try {
      const u = new URL(decode(raw), base);
      if (u.origin !== origin || PRIVATE_PATH.test(u.pathname) || /\.(?:js|css|png|jpe?g|svg|webp|gif|ico|woff2?|ttf|pdf|mp4)$/i.test(u.pathname)) return;
      u.hash = '';
      const key = u.toString();
      if (key === `${origin}/`) return;
      scored.set(key, Math.max(scored.get(key) ?? 0, score));
    } catch {
      /* буруу URL */
    }
  };
  let m: RegExpExecArray | null;
  const linkRe = /<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  while ((m = linkRe.exec(html))) {
    const label = textOf(m[2]);
    const hit = SCHEDULE_HINT.test(m[1]) ? 3 : 0;
    const hit2 = SCHEDULE_HINT.test(label) ? 2 : 0;
    if (hit + hit2 > 0) add(m[1], hit + hit2 + (/schedule|showtime|session|хуваарь/i.test(`${m[1]} ${label}`) ? 2 : 0));
  }
  const apiRe = /["'`]((?:https?:\/\/[^"'`\s]+)?\/(?:api|wp-json|graphql|v\d)\/[^"'`\s<>]{2,120})["'`]/g;
  while ((m = apiRe.exec(html))) if (SCHEDULE_HINT.test(m[1])) add(m[1], 9);
  const jsonRe = /["'`]([^"'`\s<>]{2,160}\.json)["'`]/g;
  while ((m = jsonRe.exec(html))) if (SCHEDULE_HINT.test(m[1])) add(m[1], 8);
  return [...scored.entries()].sort((a, b) => b[1] - a[1] || a[0].length - b[0].length).slice(0, cap).map(([u]) => u);
}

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
    `Олдсон хуваарь / API URL: ${d.discovered.map(short).join(' ; ') || 'олдсонгүй'}`,
    `Script: ${d.scripts.slice(0, 8).map((s) => s.split('/').slice(-2).join('/')).join(', ') || 'олдсонгүй'}`,
    `Хэсэг (${short(d.snippetFrom)}):`,
    d.snippet,
  ];
  return lines.join('\n').slice(0, limit);
}
