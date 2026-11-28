/**
 * Кино театрын сайтыг эелдэг унших нийтлэг туслахууд: robots.txt, хувийн замын хориг,
 * JSON / HTML-д суулгасан JSON-оос үзвэр түүх, сайтын төрөл таних, оношилгооны хэсэг.
 * Сүлжээний дуудлага энд байхгүй.
 */
import { parseDuration, toUbIso } from './_upcoming.js';
import { pad, type Showtime } from './_cinemaWaves.js';

export type Json = Record<string, unknown>;
export const isObj = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);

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

export const str = (v: unknown): string | null => {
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
export function showtimesFromJson(json: unknown, fallbackDate: string | null, maxDepth = 10): Showtime[] {
  const out = new Map<string, Showtime>();
  let nodes = 0;
  const emit = (ctx: Ctx, startIso: string | null) => {
    if (!startIso || !ctx.title || ctx.title.length < 2 || ctx.title.length > 120) return;
    const key = `${ctx.title}|${startIso}|${ctx.hall ?? ''}|${ctx.branch ?? ''}`;
    if (!out.has(key)) out.set(key, { title: ctx.title, startIso, durationMin: ctx.duration, hall: ctx.hall, branch: ctx.branch });
  };

  const walk = (node: unknown, ctx: Ctx, depth: number) => {
    if (nodes++ > (maxDepth > 10 ? 400_000 : 60_000) || depth > maxDepth) return;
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

/**
 * Next.js App Router: серверийн өгөгдөл `<script>self.__next_f.push([1,"…"])</script>` дуудлагуудын
 * escape хийсэн мөр дотор (RSC flight) ирдэг. Тэдгээр мөрүүдийг задлаад дарааллаар нь нийлүүлнэ.
 */
export function nextFlightText(html: string): string {
  let out = '';
  for (const m of html.matchAll(/self\.__next_f\.push\(\s*\[\s*\d+\s*,\s*("(?:[^"\\]|\\[\s\S])*")\s*\]\s*\)/g)) {
    try {
      out += JSON.parse(m[1]) as string;
    } catch {
      /* эвдэрсэн хэсэг — алгасна */
    }
  }
  return out;
}

/**
 * Flight урсгалын мөр бүр `id:өгөгдөл` хэлбэртэй; өгөгдөл нь ихэвчлэн JSON (заримдаа `I`, `HL` угтвартай).
 * JSON болж задрах мөрүүдийг буцаана — React элементийн мод дотор props болж суусан өгөгдөл ч багтана.
 */
export function nextFlightJson(html: string): unknown[] {
  const out: unknown[] = [];
  for (const line of nextFlightText(html).split('\n')) {
    const m = /^[0-9a-f]+:[A-Z]{0,2}([[{].*)$/.exec(line);
    if (!m) continue;
    try {
      out.push(JSON.parse(m[1]));
    } catch {
      /* JSON биш мөр (текст хэсэг) */
    }
  }
  return out;
}

/** Хуудасны бүх суулгасан өгөгдөл: `application/json` / `__NEXT_DATA__` болон App Router-ийн flight. */
export function pageJson(html: string): unknown[] {
  return [...embeddedJson(html), ...nextFlightJson(html)];
}

/** Flight / JSON модны гүн — React элементийн мод гүн байдаг тул энгийн JSON-оос их. */
export const DEEP = 80;

const DATA_KEY = /movie|film|title|name|branch|cinema|hall|screen|time|date|start|begin|duration|runtime|schedule|session|show|lat|lng|lon/i;

/** Оношилгоонд: JSON модон дахь кино / салбар / цагтай холбоотой түлхүүрүүд, тоо, жишээ утгатай нь. */
export function dataKeys(docs: unknown[], cap = 24): string[] {
  const seen = new Map<string, { n: number; sample: string }>();
  let nodes = 0;
  const walk = (node: unknown, depth: number) => {
    if (nodes++ > 400_000 || depth > DEEP) return;
    if (Array.isArray(node)) {
      for (const el of node) walk(el, depth + 1);
      return;
    }
    if (!isObj(node)) return;
    for (const [k, v] of Object.entries(node)) {
      if (DATA_KEY.test(k) && k.length <= 30 && (typeof v === 'string' || typeof v === 'number') && !/^(?:className|children)$/.test(k)) {
        const e = seen.get(k) ?? { n: 0, sample: String(v).replace(/\s+/g, ' ').slice(0, 40) };
        e.n++;
        seen.set(k, e);
      }
      if (Array.isArray(v) || isObj(v)) walk(v, depth + 1);
    }
  };
  for (const d of docs) walk(d, 0);
  return [...seen.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, cap).map(([k, e]) => `${k}×${e.n}="${e.sample}"`);
}

export const decode = (s: string) =>
  s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
export const textOf = (html: string) =>
  decode(html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, '\n'))
    .replace(/[ \t\r\f\v]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim();

const TIME_LINE = /^(?:\s*(?:[01]?\d|2[0-3]):[0-5]\d\s*[,|·/]?)+$/;
const DATE_LINE = /^(\d{4})[-./](\d{1,2})[-./](\d{1,2})$/;
const DURATION_TEXT = /^(?:үргэлжлэх\s*(?:хугацаа)?\s*:?\s*)?(?:(\d{1,2})\s*(?:цаг|ц)\.?\s*)?(?:(\d{1,3})\s*(?:минут|мин|м|min)\.?)?$/i;
const NOISE_LINE = /^(?:PG(?:-\d+)?|R|G|NC-17|\d{1,2}\+|[23]D|IMAX|4DX|VIP|MN|EN|SUB|DUB)$/i;

export interface ScheduleText {
  showtimes: Showtime[];
  /** Хуудсанд огноо байгаагүй тул цагуудыг өнөөдрийнх гэж үзсэн эсэх. */
  assumedToday: boolean;
}

/**
 * SSR хуудасны текстээс (тагуудыг мөр болгон задалсны дараа) хуваарь унших төлөвт машин:
 * салбарын мөр (`isBranch`), огноо (YYYY-MM-DD), үргэлжлэх хугацаа («1 цаг 56 мин»), цагийн мөр («19:30»).
 * Киноны нэр: хуудасны гарчиг (h1–h6) таарвал тэр; гарчиггүй бол үргэлжлэх хугацааны өмнөх эхний мөр.
 * Зөвхөн цагаас бүрдсэн мөрийг л үзвэр гэж үзнэ (ажлын цаг, өгүүлбэр доторх цагийг авахгүй).
 * Найдваргүй үед хоосон буцаана: дор хаяж нэг кино үргэлжлэх хугацаатай, эсвэл 2+ кино цагтай байх ёстой.
 */
export function showtimesFromScheduleText(html: string, isBranch: (line: string) => boolean, today: string): ScheduleText {
  const headings = new Set<string>();
  for (const m of html.matchAll(/<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/gi)) {
    const t = textOf(m[1]).replace(/\n/g, ' ').trim();
    if (t.length >= 2 && t.length <= 90) headings.add(t);
  }
  const lines = textOf(html).split('\n').map((l) => l.trim()).filter(Boolean);
  const headingMode = lines.some((l) => headings.has(l) && !isBranch(l));

  interface Movie { title: string; duration: number | null }
  const found: { movie: Movie; start: string; branch: string | null; dated: boolean }[] = [];
  let movie: Movie | null = null;
  let branch: string | null = null;
  let date: string | null = null;
  let buffer: string[] = [];
  let sawDate = false;

  for (const line of lines) {
    if (line.length > 90) {
      buffer = [];
      continue;
    }
    const d = DATE_LINE.exec(line);
    if (d) {
      date = `${d[1]}-${pad(d[2])}-${pad(d[3])}`;
      sawDate = true;
      continue;
    }
    if (isBranch(line) && !/\d{1,2}:\d{2}/.test(line)) {
      branch = line;
      continue;
    }
    if (TIME_LINE.test(line)) {
      if (movie) for (const t of line.matchAll(/([01]?\d|2[0-3]):([0-5]\d)/g)) found.push({ movie, start: `${date ?? ''}T${pad(t[1])}:${t[2]}:00+08:00`, branch, dated: date !== null });
      buffer = [];
      continue;
    }
    const dur = /\d/.test(line) ? DURATION_TEXT.exec(line) : null;
    if (dur && (dur[1] || dur[2])) {
      const total = +(dur[1] ?? 0) * 60 + +(dur[2] ?? 0);
      if (!headingMode && buffer.length > 0) movie = { title: buffer[0], duration: null };
      if (movie && total >= 30 && total <= 360) movie.duration = total;
      buffer = [];
      continue;
    }
    if (NOISE_LINE.test(line) || line.length < 2) continue;
    if (headingMode) {
      if (headings.has(line)) movie = { title: line, duration: null };
    } else buffer.push(line);
  }

  const movies = new Set(found.map((f) => f.movie));
  const trusted = [...movies].some((m) => m.duration !== null) || movies.size >= 2;
  if (!trusted) return { showtimes: [], assumedToday: false };
  const out = new Map<string, Showtime>();
  for (const f of found) {
    const startIso = f.dated ? f.start : `${today}${f.start}`;
    out.set(`${f.movie.title}|${startIso}|${f.branch ?? ''}`, { title: f.movie.title.slice(0, 120), startIso, durationMin: f.movie.duration, hall: null, branch: f.branch });
  }
  return { showtimes: [...out.values()], assumedToday: !sawDate && out.size > 0 };
}

// ---------------------------------------------------------------------------
// robots.txt, сайтын төрөл, оношилгоо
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
  if (/self\.__next_f\.push/.test(html) && !/__NEXT_DATA__/.test(html)) return 'Next.js (App Router, RSC)';
  if (/__NEXT_DATA__|\/_next\//.test(html)) return 'Next.js';
  if (/__NUXT__|\/_nuxt\//.test(html)) return 'Nuxt';
  if (/wp-content|wp-includes|wp-json/.test(html)) return 'WordPress';
  if (/name=["']csrf-token["']|laravel_session|wire:id|livewire|\/build\/assets\/app-/.test(html)) return 'Laravel';
  const text = textOf(html);
  if (/<div[^>]+id=["'](?:root|app)["']/.test(html) && text.length < 400) return 'SPA (React/Vue — HTML-д агуулгагүй)';
  if (/ng-version|ng-app/.test(html)) return 'Angular';
  return text.length < 300 ? 'SPA (агуулга JS-ээр ачаалагддаг)' : 'SSR HTML';
}

export interface Probe {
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
