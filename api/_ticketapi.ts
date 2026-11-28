/**
 * ticket.mn-ийн нийтийн JSON API-аас эвент унших цэвэр функцүүд.
 *  - bundle-аас API-ийн суурь хаяг (baseUrl) болон endpoint замуудыг олох
 *  - JSON хариунаас эвентийн массив олж, талбаруудыг уян хатнаар буулгах
 * Сүлжээний дуудлага энд байхгүй (sync-ticketmn.ts хийдэг) тул тест хийхэд хялбар.
 */
import {
  DEFAULT_DURATION,
  extractLabel,
  extractMapCoords,
  htmlToText,
  normalizeCategory,
  parseDuration,
  type SyncEventRow,
} from './_ticketmn.js';
import { UB_CENTER_FALLBACK, matchVenue, type Venue } from './_venues.js';

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const uniq = <T>(list: T[]) => [...new Set(list)];
const pad = (n: number | string) => String(n).padStart(2, '0');

// ---------------------------------------------------------------------------
// Bundle → base URL, endpoint
// ---------------------------------------------------------------------------

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const unescapeJs = (s: string) => s.replace(/\\u002F/gi, '/').replace(/\\\//g, '/');

/** Minify хийсэн хувьсагчийн (жишээ нь `Fe`) утга болох URL literal-ийг олно. */
export function resolveVar(js: string, name: string): string | null {
  const re = new RegExp(`(?:^|[^\\w$.])${escapeRe(name)}\\s*=\\s*["'\`](https?:\\/\\/[^"'\`\\s]+)["'\`]`);
  const m = re.exec(js);
  return m ? unescapeJs(m[1]) : null;
}

/**
 * `baseUrl: \`${Fe}v1\`` маягийн тохиргоонуудыг бодит URL болгож буцаана.
 * Мөн bundle доторх `*.ticket.mn` хостуудыг (tapi0, tapi1 …) нэмнэ.
 */
export function extractBaseUrls(js: string): string[] {
  const out: string[] = [];
  const cfg = /\bbase(?:Url|URL)["']?\s*[:=]\s*["'`]([^"'`]{1,160})["'`]/g;
  let m: RegExpExecArray | null;
  while ((m = cfg.exec(js))) {
    let value = unescapeJs(m[1]);
    let ok = true;
    value = value.replace(/\$\{([A-Za-z_$][\w$]*)\}/g, (_, v: string) => {
      const r = resolveVar(js, v);
      if (!r) ok = false;
      return r ?? '';
    });
    if (ok && /^https?:\/\//.test(value)) out.push(value);
  }
  for (const host of js.match(/https?:\/\/t?api\d*\.ticket\.mn\/?(?:api\/|v\d\/)?/gi) ?? []) out.push(unescapeJs(host));
  return uniq(out.filter(isTicketHost).map((u) => u.replace(/\/+$/, '')));
}

/** Script татаж болох хостууд: ticket.mn болон түүний frontend-ийн CDN (*.germedia.uk). */
export function isAssetHost(url: string): boolean {
  try {
    const h = new URL(url).hostname;
    return h === 'ticket.mn' || h.endsWith('.ticket.mn') || h === 'germedia.uk' || h.endsWith('.germedia.uk');
  } catch {
    return false;
  }
}

/** Bundle-аас baseUrl олдоогүй / дутуу үед заавал оролдох суурь хаягууд. */
export const FALLBACK_BASES = ['https://tapi0.ticket.mn', 'https://tapi0.ticket.mn/v1'];

/** Bundle-аас зам олдоогүй үед оролдох, оношилгоогоор мэдэгдсэн нийтийн endpoint-ууд. */
export const FALLBACK_PATHS: ApiPath[] = [
  { path: '/v1/client_event/', dynamic: false },
  { path: '/event/', dynamic: false },
  { path: '/event/date/', dynamic: false },
  { path: '/event/', dynamic: true },
];

/** Олдсон base URL-ууд дээр fallback-уудыг (давхардалгүй) нэмнэ. */
export function withFallbackBases(bases: string[]): string[] {
  return uniq([...bases, ...FALLBACK_BASES]);
}

/**
 * sitemap.xml-ээс эвентийн ID-уудыг авна. `https://https://www.ticket.mn/...` маягийн
 * эвдэрсэн URL-ыг засаж, ID-г тоон утгаар буурахаар (шинэ эвент түрүүнд) эрэмбэлнэ.
 */
export function extractSitemapEventIds(xml: string, cap = 40): string[] {
  const normalized = xml.replace(/(https?:\/\/)+(?=https?:\/\/)/gi, '');
  const ids = new Set<number>();
  const re = /\/event\/(\d{1,9})(?!\d)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(normalized))) ids.add(Number(m[1]));
  return [...ids].sort((a, b) => b - a).slice(0, cap).map(String);
}

export function isTicketHost(url: string): boolean {
  try {
    const h = new URL(url).hostname;
    return h === 'ticket.mn' || h.endsWith('.ticket.mn');
  } catch {
    return false;
  }
}

export interface ApiPath {
  path: string;
  /** Замын ард `${id}` залгадаг (дэлгэрэнгүй endpoint) эсэх. */
  dynamic: boolean;
}

const PATH_KEYWORDS = /event|home|banner|list|featured|category|public|\bv\d\b|api|show|schedule|performance/i;
/** Нэвтрэлт, төлбөр, хэрэглэгчийн өгөгдөлтэй холбоотой endpoint-уудад огт хүрэхгүй. */
const PRIVATE = /login|logout|auth|token|otp|password|register|signup|sign-up|user|profile|account|order|payment|pay|cart|checkout|invoice|qpay|bank|wallet|seat|booking|purchase|refund|admin|upload|verify|sms|mail/i;
const ASSET = /\.(?:js|css|png|jpe?g|svg|webp|gif|ico|woff2?|ttf|map|html?|mp4|webm)$/i;

/** Bundle-аас GET хийж болохуйц API замуудыг (string / template literal) цуглуулна. */
export function extractApiPaths(js: string): ApiPath[] {
  const found = new Map<string, boolean>();
  const re = /["'`](\/?[A-Za-z0-9_\-/.]{2,80})(["'`]|\?|\$\{)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(js))) {
    const path = m[1];
    if (!path.includes('/') || !PATH_KEYWORDS.test(path) || PRIVATE.test(path) || ASSET.test(path)) continue;
    if (/^\/?(?:assets|static|images?|img|fonts?|icons?|node_modules|src)\//i.test(path) || path.startsWith('//')) continue;
    const dynamic = m[2] === '${';
    // Нэг зам статик болон динамик хоёр хэлбэрээр таарвал хоёуланг хадгална (статик = жагсаалт).
    const key = `${dynamic ? 'd' : 's'}:${path}`;
    if (!found.has(key)) found.set(key, dynamic);
  }
  return [...found.entries()].map(([key, dynamic]) => ({ path: key.slice(2), dynamic }));
}

export function joinUrl(base: string, path: string): string {
  return `${base.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`;
}

function listScore(path: string): number {
  let s = 0;
  if (/event/i.test(path)) s += 4;
  if (/client_event|public|home|featured|upcoming|list/i.test(path)) s += 3;
  if (/show|schedule|performance/i.test(path)) s += 2;
  if (/banner|category|date/i.test(path)) s += 1;
  s -= path.split('/').filter(Boolean).length * 0.2;
  return s;
}

/** Жагсаалтын endpoint байж болох URL-уудыг магадлалаар эрэмбэлнэ. */
export function buildListCandidates(bases: string[], paths: ApiPath[], cap = 20): string[] {
  const urls: { url: string; score: number }[] = [];
  for (const p of paths) {
    for (const base of bases) {
      const url = joinUrl(base, p.path);
      urls.push({ url, score: listScore(p.path) - (p.dynamic ? 1.5 : 0) + (/\/\/t?api/i.test(base) ? 0.5 : 0) });
    }
  }
  urls.sort((a, b) => b.score - a.score);
  return uniq(urls.map((u) => u.url)).slice(0, cap);
}

/** `…/event/${id}/` маягийн дэлгэрэнгүй endpoint-ийн загварууд. */
export function buildDetailTemplates(bases: string[], paths: ApiPath[], cap = 8): string[] {
  const dyn = paths.filter((p) => p.dynamic && /event|show/i.test(p.path)).sort((a, b) => a.path.length - b.path.length);
  const out: string[] = [];
  for (const p of dyn) for (const base of bases) out.push(joinUrl(base, p.path));
  return uniq(out).slice(0, cap);
}

// ---------------------------------------------------------------------------
// JSON → эвент
// ---------------------------------------------------------------------------

const ARRAY_KEYS = ['data', 'results', 'items', 'events', 'list', 'rows', 'records', 'content', 'result', 'payload'];
const ID_KEYS = ['id', 'event_id', 'eventId', 'pk', 'uuid', 'slug'];
const TITLE_KEYS = ['title', 'name', 'event_name', 'eventName', 'title_mn', 'name_mn', 'event_title'];

const pick = (o: Json, keys: string[]): unknown => {
  for (const k of keys) if (o[k] !== undefined && o[k] !== null && o[k] !== '') return o[k];
  return undefined;
};

const looksLikeEvent = (v: unknown) => isObj(v) && pick(v, TITLE_KEYS) !== undefined && pick(v, ID_KEYS) !== undefined;

/** Хариунаас эвентийн массивыг олно: top-level, `data`/`results`/…, эсвэл 3 түвшин хүртэл гүнд. */
export function findEventArray(json: unknown, depth = 0): Json[] | null {
  if (Array.isArray(json)) {
    const objs = json.filter(isObj);
    if (objs.some(looksLikeEvent)) return objs;
    if (depth < 3) {
      for (const el of objs.slice(0, 5)) {
        const inner = findEventArray(el, depth + 1);
        if (inner) return inner;
      }
    }
    return null;
  }
  if (!isObj(json) || depth > 3) return null;
  const keys = [...ARRAY_KEYS.filter((k) => k in json), ...Object.keys(json).filter((k) => !ARRAY_KEYS.includes(k))];
  for (const k of keys) {
    const v = json[k];
    if (Array.isArray(v) || isObj(v)) {
      const inner = findEventArray(v, depth + 1);
      if (inner) return inner;
    }
  }
  return null;
}

/** Дэлгэрэнгүй хариунаас ганц эвентийн объектыг олно. */
export function findEventObject(json: unknown): Json | null {
  if (looksLikeEvent(json)) return json as Json;
  if (isObj(json)) {
    for (const k of ['data', 'event', 'result', 'item', 'payload']) {
      if (looksLikeEvent(json[k])) return json[k] as Json;
    }
  }
  return findEventArray(json)?.[0] ?? null;
}

function fmtUb(ms: number): string {
  const d = new Date(ms + 8 * 3_600_000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:00+08:00`;
}

const DT_RE = /^(\d{4})[-./](\d{1,2})[-./](\d{1,2})(?:[T\s]+(\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?)?\s*(Z|[+-]\d{2}:?\d{2})?$/i;

/**
 * Огноо/цагийг Улаанбаатарын (+08:00) ISO болгоно.
 *  - offset / Z-тэй бол тэр мөчийг УБ-ын цаг руу хөрвүүлнэ
 *  - offset-гүй бол УБ-ын орон нутгийн цаг гэж үзнэ
 *  - зөвхөн огноо (цаггүй) бол null
 */
export function toUbIso(v: unknown): string | null {
  if (typeof v === 'number' && Number.isFinite(v)) {
    if (v > 1e12) return fmtUb(v);
    if (v > 1e9) return fmtUb(v * 1000);
    return null;
  }
  if (typeof v !== 'string') return null;
  const m = DT_RE.exec(v.trim());
  if (!m || m[4] === undefined) return null;
  const [, y, mo, d, hh, mm, tz] = m;
  if (+mo < 1 || +mo > 12 || +d < 1 || +d > 31 || +hh > 23 || +mm > 59) return null;
  const local = `${y}-${pad(mo)}-${pad(d)}T${pad(hh)}:${pad(mm)}:00`;
  if (!tz) return `${local}+08:00`;
  const offset = /^z$/i.test(tz) ? 'Z' : tz.includes(':') ? tz : `${tz.slice(0, 3)}:${tz.slice(3)}`;
  const ms = Date.parse(`${local}${offset}`);
  return Number.isFinite(ms) ? fmtUb(ms) : null;
}

const isDateOnly = (v: unknown): v is string => typeof v === 'string' && /^\d{4}[-./]\d{1,2}[-./]\d{1,2}$/.test(v.trim());

const START_KEYS = ['start_date', 'starts_at', 'start_at', 'start_datetime', 'start', 'startDate', 'startsAt', 'startAt', 'date', 'event_date', 'eventDate', 'begin_date', 'datetime', 'date_time', 'show_date', 'when', 'start_time'];
const TIME_KEYS = ['start_time', 'time', 'startTime', 'event_time', 'begin_time', 'show_time'];
const SESSION_KEYS = ['eventdates', 'event_dates', 'eventDates', 'dates', 'sessions', 'schedules', 'schedule', 'times', 'shows', 'performances', 'showtimes', 'event_times', 'eventdate_set', 'date_list'];

function startsOf(o: Json): string[] {
  const out: string[] = [];
  for (const k of START_KEYS) {
    const v = o[k];
    const iso = toUbIso(v);
    if (iso) out.push(iso);
    else if (isDateOnly(v)) {
      const t = pick(o, TIME_KEYS.filter((x) => x !== k));
      const combined = typeof t === 'string' ? toUbIso(`${v.trim()} ${t.trim()}`) : null;
      if (combined) out.push(combined);
    }
  }
  return out;
}

/** Эвентийн бүх үзвэрийн эхлэх цаг (үндсэн талбар + sessions/dates массив). */
export function collectStarts(item: Json): string[] {
  const out = startsOf(item);
  for (const k of SESSION_KEYS) {
    const arr = item[k];
    if (!Array.isArray(arr)) continue;
    for (const el of arr) {
      if (isObj(el)) out.push(...startsOf(el));
      else {
        const iso = toUbIso(el);
        if (iso) out.push(iso);
      }
    }
  }
  return uniq(out).sort();
}

const nameOf = (v: unknown): string | null => {
  if (typeof v === 'string') return v.trim() || null;
  if (isObj(v)) {
    const n = pick(v, ['name', 'title', 'name_mn', 'title_mn', 'label']);
    return typeof n === 'string' ? n.trim() || null : null;
  }
  return null;
};

const num = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};

type Coords = { lat: number; lng: number };
const inUb = (lat: number, lng: number) => lat > 47.4 && lat < 48.3 && lng > 106.2 && lng < 107.7;

function coordsOf(o: Json): Coords | null {
  const lat = num(pick(o, ['lat', 'latitude', 'lat_', 'y']));
  const lng = num(pick(o, ['lng', 'lon', 'long', 'longitude', 'lng_', 'x']));
  if (lat === null || lng === null) return null;
  return inUb(lat, lng) ? { lat, lng } : null;
}

/** "47.91, 106.92" эсвэл [106.92, 47.91] — аль дараалал нь УБ-д таарахыг сонгоно. */
function coordsFromPair(v: unknown): Coords | null {
  let a: number | null = null;
  let b: number | null = null;
  if (Array.isArray(v) && v.length >= 2) {
    a = num(v[0]);
    b = num(v[1]);
  } else if (typeof v === 'string') {
    const m = /^\s*(-?\d{1,3}\.\d+)\s*[,;\s]\s*(-?\d{1,3}\.\d+)\s*$/.exec(v);
    if (m) {
      a = Number(m[1]);
      b = Number(m[2]);
    }
  }
  if (a === null || b === null) return null;
  if (inUb(a, b)) return { lat: a, lng: b };
  if (inUb(b, a)) return { lat: b, lng: a };
  return null;
}

/** Байршилтай холбоотой байж болох түлхүүрүүд (англи + монгол). */
const VENUE_KEY = /venue|hall|location|place|address|where|stage|theat|arena|байршил|газар|хаана|танхим/i;
const NOT_VENUE_KEY = /placeholder|replace|marketplace|birthplace|email|ip_address|web|url|link/i;
const ORG_KEY = /org|organizer|company|owner|partner/i;
const COORD_KEY = /coord|latlng|lat_lng|geo|position|point|map|pin/i;
const NAME_KEYS = ['name', 'title', 'name_mn', 'title_mn', 'label', 'address', 'address_mn', 'full_name', 'short_name', 'display_name'];

const plausibleName = (s: string) =>
  s.length >= 2 && s.length <= 120 && !/[<>{}]/.test(s) && !/^https?:\/\//i.test(s) && !/^[\d\s.,:+-]+$/.test(s);

interface Walked {
  /** Байршлын түлхүүр дор олдсон нэр/хаягууд (эх объектод ойр нь түрүүнд). */
  venueStrings: string[];
  orgStrings: string[];
  coords: Coords | null;
  /** Тайлбар гэх мэт урт текстүүд (HTML цэвэрлэсэн) — сүүлчийн оролдлогод. */
  longText: string[];
}

/**
 * Эвентийн JSON-ийг (үндэс + sessions/dates доторх объектууд) 5 түвшин хүртэл гүйж,
 * байршлын нэр, координат, Google Maps холбоосыг цуглуулна.
 */
export function walkForVenue(item: Json): Walked {
  const out: Walked = { venueStrings: [], orgStrings: [], coords: null, longText: [] };
  const queue: { node: Json; depth: number; inVenue: boolean }[] = [{ node: item, depth: 0, inVenue: false }];
  const pushName = (list: string[], v: unknown) => {
    if (typeof v === 'string' && plausibleName(v.trim()) && !list.includes(v.trim())) list.push(v.trim());
  };

  while (queue.length) {
    const { node, depth, inVenue } = queue.shift()!;
    out.coords ??= coordsOf(node);
    for (const [key, value] of Object.entries(node)) {
      const venueKey = VENUE_KEY.test(key) && !NOT_VENUE_KEY.test(key);
      const orgKey = !venueKey && ORG_KEY.test(key);
      if (typeof value === 'string') {
        if (/google\.[a-z.]+\/maps|maps\.app\.goo\.gl|goo\.gl\/maps/i.test(value)) out.coords ??= extractMapCoords(value);
        if (COORD_KEY.test(key) || venueKey) out.coords ??= coordsFromPair(value);
        if (venueKey || (inVenue && NAME_KEYS.includes(key))) pushName(out.venueStrings, value);
        else if (orgKey) pushName(out.orgStrings, value);
        if (value.length > 120 && out.longText.length < 6) out.longText.push(htmlToText(value).slice(0, 4000));
      } else if (Array.isArray(value)) {
        if (COORD_KEY.test(key)) out.coords ??= coordsFromPair(value);
        if (depth < 5) {
          for (const el of value.slice(0, 6)) {
            if (isObj(el)) queue.push({ node: el, depth: depth + 1, inVenue: venueKey });
            else if (venueKey) pushName(out.venueStrings, el);
          }
        }
      } else if (isObj(value)) {
        if (venueKey) for (const k of NAME_KEYS) pushName(out.venueStrings, value[k]);
        if (orgKey) for (const k of NAME_KEYS) pushName(out.orgStrings, value[k]);
        if (COORD_KEY.test(key) || venueKey) out.coords ??= coordsOf(value);
        if (depth < 5) queue.push({ node: value, depth: depth + 1, inVenue: venueKey });
      }
    }
  }
  return out;
}

export interface ResolvedVenue {
  name: string | null;
  known: Venue | null;
  coords: Coords | null;
}

/** Эвентийн байршлыг тогтооно: лавлах → JSON координат → тайлбар доторх «Хаана:» → урт alias. */
export function resolveVenue(item: Json): ResolvedVenue {
  const w = walkForVenue(item);
  let known: Venue | null = null;
  for (const s of w.venueStrings) {
    known = matchVenue(s);
    if (known) break;
  }
  let labelled: string | null = null;
  if (!known) {
    for (const text of w.longText) {
      labelled = extractLabel(text, 'Хаана') ?? extractLabel(text, 'Байршил') ?? extractLabel(text, 'Болох газар');
      if (labelled) break;
    }
    known = matchVenue(labelled);
  }
  // Зохион байгуулагчийн нэр, гарчиг, тайлбар доторх урт (тодорхой) alias — сүүлчийн оролдлого.
  if (!known) {
    const title = pick(item, TITLE_KEYS);
    for (const s of [...w.orgStrings, typeof title === 'string' ? title : '', ...w.longText]) {
      known = matchVenue(s, 8);
      if (known) break;
    }
  }
  const name = known?.name ?? w.venueStrings[0] ?? (labelled && plausibleName(labelled) ? labelled : null);
  return { name, known, coords: w.coords };
}

const LOCATIONISH = /venue|hall|location|place|address|where|stage|theat|arena|map|coord|geo|lat|lng|lon|org|city|district|байршил|газар|танхим/i;

/**
 * Байршил тогтоогдоогүй эвентийн схемийн товч зураг (≤ max тэмдэгт): дээд түвшний түлхүүрүүд,
 * байршилтай холбоотой талбаруудын утга, эхний session-ийн түлхүүрүүд. /admin дээр харуулна.
 */
export function venueSchemaSnippet(item: Json, max = 800): string {
  const trim = (v: unknown): unknown => {
    if (typeof v === 'string') return /<[a-z][\s\S]*>/i.test(v) ? '(HTML)' : v.length > 80 ? `${v.slice(0, 80)}…` : v;
    if (Array.isArray(v)) return v.slice(0, 2).map(trim);
    if (isObj(v)) return Object.fromEntries(Object.entries(v).slice(0, 14).map(([k, x]) => [k, isObj(x) || Array.isArray(x) ? (LOCATIONISH.test(k) ? trim(x) : Array.isArray(x) ? `[${x.length}]` : '{…}') : trim(x)]));
    return v;
  };
  const parts: string[] = [`id=${String(pick(item, ID_KEYS) ?? '?')}`, `keys: ${Object.keys(item).join(',')}`];
  const fields: Json = {};
  for (const [k, v] of Object.entries(item)) {
    if (v === null || v === undefined || v === '') continue;
    if (LOCATIONISH.test(k) && !NOT_VENUE_KEY.test(k)) fields[k] = trim(v);
    else if ((typeof v === 'number' || typeof v === 'boolean') && /_id$|Id$/.test(k)) fields[k] = v;
  }
  parts.push(`location fields: ${Object.keys(fields).length ? JSON.stringify(fields) : 'олдсонгүй'}`);
  for (const k of SESSION_KEYS) {
    const arr = item[k];
    if (Array.isArray(arr) && isObj(arr[0])) {
      parts.push(`${k}[0]: ${JSON.stringify(trim(arr[0]))}`);
      break;
    }
  }
  const text = parts.join('\n');
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function durationOf(o: Json): number | null {
  for (const k of ['duration_minutes', 'duration_min', 'durationMinutes', 'duration', 'length', 'runtime', 'duration_hours']) {
    const v = o[k];
    if (v === undefined || v === null || v === '') continue;
    let minutes: number | null = null;
    if (typeof v === 'number') minutes = /min/i.test(k) || v > 24 ? v : v * 60;
    else if (typeof v === 'string') {
      const clock = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(v.trim());
      if (clock) minutes = +clock[1] * 60 + +clock[2];
      else if (/^\d+(?:\.\d+)?$/.test(v.trim())) minutes = /min/i.test(k) || +v > 24 ? +v : +v * 60;
      else minutes = parseDuration(v);
    }
    if (minutes !== null && minutes >= 15 && minutes <= 1440) return Math.round(minutes);
  }
  return null;
}

export interface MapResult {
  rows: SyncEventRow[];
  /** Мөр гараагүй бол шалтгаан ('no-id' | 'no-title' | 'no-dates' | 'past'). */
  reason: string | null;
  id: string | null;
}

/** Нэг JSON эвентийг `ubzamch_events`-ийн мөрүүд болгоно (үзвэр бүрт нэг мөр). */
export function mapJsonEvent(item: Json, nowMs: number): MapResult {
  const rawId = pick(item, ID_KEYS);
  const id = typeof rawId === 'number' || typeof rawId === 'string' ? String(rawId) : null;
  if (!id) return { rows: [], reason: 'no-id', id: null };
  const title = nameOf(pick(item, TITLE_KEYS));
  if (!title) return { rows: [], reason: 'no-title', id };

  const resolved = resolveVenue(item);
  const venueName = resolved.name;
  const known = resolved.known;
  const direct = resolved.coords;
  const coords = known ?? direct ?? UB_CENTER_FALLBACK;

  const category = normalizeCategory(nameOf(pick(item, ['category', 'type', 'event_type', 'eventType', 'genre', 'category_name'])), title);
  const starts = collectStarts(item);
  if (starts.length === 0) return { rows: [], reason: 'no-dates', id };

  let duration = durationOf(item);
  if (duration === null) {
    const end = toUbIso(pick(item, ['end_date', 'ends_at', 'end_at', 'end', 'endDate', 'end_datetime']));
    if (end && starts.length === 1) {
      const diff = Math.round((Date.parse(end) - Date.parse(starts[0])) / 60_000);
      if (diff >= 15 && diff <= 1440) duration = diff;
    }
  }
  duration ??= DEFAULT_DURATION[category];

  const rows: SyncEventRow[] = [];
  for (const iso of starts) {
    if (Date.parse(iso) + duration * 60_000 < nowMs) continue;
    rows.push({
      external_id: `ticketmn:${id}:${iso.slice(0, 16)}+08:00`,
      title,
      venue: known?.name ?? venueName ?? 'Тодорхойгүй газар',
      lat: coords.lat,
      lng: coords.lng,
      crowd_estimate: known?.crowd ?? null,
      starts_at: iso,
      duration_minutes: duration,
      category,
      ticket_url: `https://ticket.mn/event/${id}`,
      needs_review: !known && !direct,
    });
  }
  return { rows, reason: rows.length ? null : 'past', id };
}

// ---------------------------------------------------------------------------
// Оношилгоо
// ---------------------------------------------------------------------------

export interface Probe {
  url: string;
  status: number | string;
  keys?: string[];
  items?: number;
  rows?: number;
  reasons?: string;
  sample?: string;
}

const short = (u: string) => u.replace(/^https?:\/\//, '');

/** Юу ч задлагдаагүй үед: base URL, олдсон замууд, оролдсон URL бүрийн үр дүн (≤ limit тэмдэгт). */
export function formatApiDiagnostic(
  d: { bases: string[]; paths: ApiPath[]; scripts: string[]; sitemap: string; probes: Probe[] },
  limit = 2500,
): string {
  const lines = ['[API оношилгоо]'];
  lines.push(`baseUrl: ${d.bases.map(short).join(' ; ') || 'олдсонгүй'}`);
  lines.push(`sitemap: ${d.sitemap}`);
  lines.push(`scripts: ${d.scripts.map((s) => s.split('/').pop()).join(', ') || 'олдсонгүй'}`);
  lines.push(`paths(${d.paths.length}): ${d.paths.slice(0, 40).map((p) => `${p.path}${p.dynamic ? '${…}' : ''}`).join(' ; ') || 'олдсонгүй'}`);
  let rich = 0;
  for (const p of d.probes) {
    let line = `GET ${short(p.url)} → ${p.status}`;
    if (p.keys) line += ` keys:[${p.keys.slice(0, 14).join(',')}]`;
    if (p.items !== undefined) line += ` items:${p.items} rows:${p.rows ?? 0}${p.reasons ? ` (${p.reasons})` : ''}`;
    if (p.sample) line += `\n  first: ${p.sample.slice(0, rich++ < 2 ? 600 : 140)}`;
    lines.push(line);
  }
  const text = lines.join('\n');
  return text.length > limit ? `${text.slice(0, limit - 1)}…` : text;
}

export function compactSample(v: unknown, max = 600): string {
  try {
    return JSON.stringify(v, (_k, val: unknown) => (typeof val === 'string' && val.length > 90 ? `${val.slice(0, 90)}…` : val)).slice(0, max);
  } catch {
    return '';
  }
}
