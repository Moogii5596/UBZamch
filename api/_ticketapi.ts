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

const SITE = 'https://ticket.mn';

/** Minify хийсэн хувьсагчийн (жишээ нь `Fe`) утга болох string literal-ийг олно (бүтэн URL эсвэл `/v1/` мэт харьцангуй зам). */
export function resolveVar(js: string, name: string): string | null {
  const re = new RegExp(`(?:^|[^\\w$.])${escapeRe(name)}\\s*=\\s*["'\`]((?:https?:\\/\\/|\\/)[^"'\`\\s]{0,120})["'\`]`);
  const m = re.exec(js);
  return m ? unescapeJs(m[1]) : null;
}

/**
 * `baseUrl: \`${Fe}v1\`` маягийн тохиргоонуудыг бодит URL болгож буцаана. Харьцангуй утга
 * (`/`, `/v1/`) нь сайтын өөрийн origin (https://ticket.mn)-д харгалзана.
 * Мөн bundle доторх `*.ticket.mn` API хостуудыг (tapi0, tapi1 …) нэмнэ.
 */
export function extractBaseUrls(js: string): string[] {
  const out: string[] = [];
  const cfg = /\bbase(?:Url|URL)["']?\s*[:=]\s*["'`]([^"'`]{0,160})["'`]/g;
  let m: RegExpExecArray | null;
  while ((m = cfg.exec(js))) {
    let value = unescapeJs(m[1]);
    let ok = true;
    value = value.replace(/\$\{([A-Za-z_$][\w$]*)\}/g, (_, v: string) => {
      const r = resolveVar(js, v);
      if (r === null) ok = false;
      return r ?? '';
    });
    if (!ok) continue;
    if (value === '' || value.startsWith('/')) value = `${SITE}${value.replace(/\/{2,}/g, '/')}`;
    if (/^https?:\/\//.test(value)) out.push(value);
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
  // Ажилладаг нь батлагдсан: {base}/v1/event/{id}/. Бусад таамгууд (ub_event, event/date …) 404 буцаасан тул хассан.
  { path: '/event/', dynamic: false },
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

const PATH_KEYWORDS = /event|home|banner|list|featured|category|public|\bv\d\b|api|show|schedule|performance|date|datx|hall|venue|location|place|w3w|what3words|upcoming|palace/i;
/** Нэвтрэлт, төлбөр, хэрэглэгчийн өгөгдөлтэй холбоотой endpoint-уудад огт хүрэхгүй. */
const PRIVATE = /login|logout|auth|token|otp|password|register|signup|sign-up|user|profile|account|order|payment|pay|cart|checkout|invoice|qpay|bank|wallet|seat|booking|purchase|refund|admin|staff|report|client|giftcard|gift|ticketpdf|pdf|upload|verify|sms|mail/i;
const ASSET = /\.(?:js|css|png|jpe?g|svg|webp|gif|ico|woff2?|ttf|map|html?|mp4|webm)$/i;

/** Bundle-аас GET хийж болохуйц API замуудыг (string / template literal) цуглуулна. */
export function extractApiPaths(js: string): ApiPath[] {
  const found = new Map<string, boolean>();
  // Зам + (заавал биш) `?key=` query-ийн эхлэл; ард нь `${…}` залгавал динамик.
  const re = /["'`](\/?[A-Za-z0-9_\-/.]{2,80})(\?[A-Za-z0-9_]{1,30}=)?(["'`]|\?|\$\{)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(js))) {
    const bare = m[1];
    if (!bare.includes('/') || !PATH_KEYWORDS.test(bare) || PRIVATE.test(bare) || ASSET.test(bare)) continue;
    if (/^\/?(?:assets|static|images?|img|fonts?|icons?|node_modules|src)\//i.test(bare) || bare.startsWith('//')) continue;
    const dynamic = m[3] === '${';
    // `/event/date/?event=${id}` → динамик загвар нь query-тэйгээ хадгалагдана.
    const path = dynamic && m[2] && !PRIVATE.test(m[2]) ? `${bare}${m[2]}` : bare;
    // Нэг зам статик болон динамик хоёр хэлбэрээр таарвал хоёуланг хадгална (статик = жагсаалт).
    const key = `${dynamic ? 'd' : 's'}:${path}`;
    if (!found.has(key)) found.set(key, dynamic);
  }
  return [...found.entries()].map(([key, dynamic]) => ({ path: key.slice(2), dynamic }));
}

/**
 * Суурь хаяг + замыг нийлүүлнэ. Давхардлыг арилгана:
 *  - суурь `/v1`-ээр төгсөж, зам `/v1/…`-ээр эхэлбэл `/v1/v1/…` болгохгүй
 *  - зам өөр хувилбартай (`/v2/…`) бол суурийн хувилбарыг замынхаар солино
 *  - суурийн сүүлийн хэсэг замын эхнийхтэй ижил (`…/api` + `/api/halls/`) бол нэгийг нь хасна
 */
export function joinUrl(base: string, path: string): string {
  let b = base.replace(/\/+$/, '');
  const p = path.replace(/^\/+/, '');
  const first = p.split(/[/?]/)[0];
  const last = b.slice(b.lastIndexOf('/') + 1);
  const hasPathAfterHost = /^https?:\/\/[^/]+\/.+/.test(b);
  if (hasPathAfterHost && first) {
    if (last === first || (/^v\d+$/i.test(last) && /^v\d+$/i.test(first))) b = b.slice(0, b.lastIndexOf('/'));
  }
  return `${b}/${p}`;
}

function listScore(path: string): number {
  let s = 0;
  if (/event/i.test(path)) s += 4;
  if (/upcoming/i.test(path)) s += 5;
  if (/public|home|featured|list|meta/i.test(path)) s += 3;
  if (/show|schedule|performance/i.test(path)) s += 2;
  if (/banner|category|date/i.test(path)) s += 1;
  s -= path.split('/').filter(Boolean).length * 0.2;
  return s;
}

/** Жагсаалтын endpoint байж болох URL-уудыг магадлалаар эрэмбэлнэ. */
export function buildListCandidates(bases: string[], paths: ApiPath[], cap = 20): string[] {
  const urls: { url: string; score: number }[] = [];
  // Зөвхөн ID шаарддаггүй (статик) замууд — `…/d/${id}/` маягийн загварыг ID-гүйгээр асуухгүй.
  for (const p of paths.filter((x) => !x.dynamic)) {
    for (const base of bases) {
      const url = joinUrl(base, p.path);
      urls.push({ url, score: listScore(p.path) + (/\/\/t?api/i.test(base) ? 0.5 : 0) });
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
const SESSION_KEYS = ['eventdates', 'event_dates', 'eventDates', 'dates', 'sessions', 'schedules', 'schedule', 'times', 'shows', 'performances', 'showtimes', 'event_times', 'eventdate_set', 'date_list', 'eds'];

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
const VENUE_KEY = /venue|hall|location|place|palace|address|where|stage|theat|arena|байршил|газар|хаана|танхим|өргөө|ордон/i;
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

const KNOWN_UNIT = /^(?:m|м|min|mins|minute|minutes|мин|минут|h|hr|hrs|hour|hours|ц|цаг|d|day|days|өдөр|хоног)\.?$/i;

/** `duration` (тоо) + `duration_by` (нэгж: цаг/минут, монгол эсвэл англи) хосыг минут болгоно. */
export function durationWithUnit(value: unknown, unit: unknown): number | null {
  const n = num(value);
  if (n === null || unit === null || unit === undefined) return null;
  const u = String(unit).trim().toLowerCase();
  let minutes: number | null = null;
  if (/^(?:m|м|min|mins|minute|minutes|мин|минут)\.?$/.test(u)) minutes = n;
  else if (/^(?:h|hr|hrs|hour|hours|ц|цаг)\.?$/.test(u)) minutes = n * 60;
  else if (/^(?:d|day|days|өдөр|хоног)\.?$/.test(u)) minutes = Math.min(n * 1440, 1440);
  return minutes !== null && minutes >= 15 && minutes <= 1440 ? Math.round(minutes) : null;
}

function durationOf(o: Json): number | null {
  const unit = o.duration_by ?? o.duration_unit ?? o.duration_type;
  const explicit = durationWithUnit(o.duration, unit);
  if (explicit !== null) return explicit;
  // Нэгж нь тодорхой атлаа утга нь боломжгүй (жишээ нь 30 цаг) бол таамаглахгүй — ангиллын default руу.
  if (num(o.duration) !== null && typeof unit === 'string' && KNOWN_UNIT.test(unit.trim())) return null;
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
// Lazy chunk, байршлын нэмэлт endpoint
// ---------------------------------------------------------------------------

/**
 * Bundle доторх бусад JS chunk-ийн холбоосуудыг (dynamic import, __vite__mapDeps) бүтэн URL болгоно.
 * Vite: `import("./x.js")` нь тухайн chunk-тэй харьцангуй, `"assets/x.js"` нь deploy-ийн үндэстэй харьцангуй.
 */
export function extractChunkRefs(js: string, bundleUrl: string): string[] {
  const out: string[] = [];
  const cut = bundleUrl.lastIndexOf('/assets/');
  const root = cut >= 0 ? bundleUrl.slice(0, cut + 1) : new URL('./', bundleUrl).toString();
  const re = /["'`]((?:\.{1,2}\/|\/)?[A-Za-z0-9_\-./]*[A-Za-z0-9_\-]+\.js)["'`]/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(js))) {
    const ref = m[1];
    try {
      const url = ref.startsWith('.') || ref.startsWith('/') ? new URL(ref, bundleUrl).toString() : new URL(ref, root).toString();
      if (url !== bundleUrl) out.push(url);
    } catch {
      /* буруу зам */
    }
  }
  return uniq(out);
}

/** `/event/:id` хуудасны chunk байх магадлалтайг түрүүнд. */
export function rankChunks(urls: string[]): string[] {
  const score = (u: string) => {
    const f = (u.split('/').pop() ?? '').toLowerCase();
    let s = 0;
    if (/event/.test(f)) s += 6;
    if (/detail|show|single|view/.test(f)) s += 3;
    if (/date|venue|location|hall|place|map/.test(f)) s += 3;
    if (/route|page/.test(f)) s += 1;
    if (/vendor|polyfill|chunk-|legacy|runtime|workbox|sw\.|i18n|lang|locale|icon|swiper|chart|pdf|qr|editor/.test(f)) s -= 5;
    if (/login|auth|profile|order|payment|cart|checkout|admin|seat/.test(f)) s -= 6;
    return s;
  };
  return [...urls].sort((a, b) => score(b) - score(a));
}

/** Хариун доторх эхний объектын массив (эвент байх албагүй), 3 түвшин хүртэл. */
export function findObjectArray(json: unknown, depth = 0): Json[] | null {
  if (Array.isArray(json)) {
    const objs = json.filter(isObj);
    return objs.length ? objs : null;
  }
  if (!isObj(json) || depth > 3) return null;
  const keys = [...ARRAY_KEYS.filter((k) => k in json), ...Object.keys(json).filter((k) => !ARRAY_KEYS.includes(k))];
  for (const k of keys) {
    const v = json[k];
    if (Array.isArray(v) || isObj(v)) {
      const inner = findObjectArray(v, depth + 1);
      if (inner) return inner;
    }
  }
  return null;
}

export interface VenueHint {
  name: string | null;
  lat: number | null;
  lng: number | null;
}

function hintOf(o: Json): VenueHint | null {
  const w = walkForVenue(o);
  const name = w.venueStrings.find((s) => matchVenue(s)) ?? w.venueStrings[0] ?? null;
  if (!name && !w.coords) return null;
  return { name, lat: w.coords?.lat ?? null, lng: w.coords?.lng ?? null };
}

const idStr = (v: unknown): string | null => (typeof v === 'number' || (typeof v === 'string' && v !== '') ? String(v) : null);

/**
 * Дурын JSON хариунаас байршлын мэдээлэлтэй объектуудыг олж, эвентийн ID (`e:…`) болон
 * үзвэрийн өдрийн ID (`d:…`)-аар нь газрын зураглал үүсгэнэ.
 */
export function collectVenueHints(json: unknown, into: Map<string, VenueHint>): number {
  let added = 0;
  const put = (key: string, hint: VenueHint) => {
    if (!into.has(key)) {
      into.set(key, hint);
      added++;
    }
  };
  for (const { obj: o, key } of objectEntries(json)) {
    const hint = hintOf(o);
    if (!hint) continue;
    const own = idStr(pick(o, ID_KEYS)) ?? key;
    const parent = idStr(isObj(o.event) ? pick(o.event, ID_KEYS) : (o.event ?? o.event_id ?? o.eventId));
    if (parent) put(`e:${parent}`, hint);
    if (own) {
      if (looksLikeEvent(o) && !parent) put(`e:${own}`, hint);
      else {
        put(`d:${own}`, hint);
        // ID нь эвентийнх үү, үзвэрийн өдрийнх үү тодорхойгүй (зөвхөн ID-аар түлхүүрлэсэн map) — сүүлчийн оролдлогод.
        if (!parent) put(`x:${own}`, hint);
      }
    }
    for (const k of SESSION_KEYS) {
      const arr = o[k];
      if (Array.isArray(arr)) for (const el of arr) if (isObj(el) && idStr(el.id)) put(`d:${idStr(el.id)}`, hint);
    }
  }
  return added;
}

/**
 * JSON доторх бүх объектыг (массивын элемент болон `{ "3369": {...} }` маягийн ID-аар түлхүүрлэсэн
 * map-ийн утгууд) 4 түвшин хүртэл түүнэ. Map-ийн хувьд түлхүүрийг нь ID болгон дагалдуулна.
 */
export function objectEntries(json: unknown, cap = 4000): { obj: Json; key: string | null }[] {
  const out: { obj: Json; key: string | null }[] = [];
  const walk = (node: unknown, depth: number, key: string | null) => {
    if (out.length >= cap || depth > 4) return;
    if (Array.isArray(node)) {
      for (const el of node) if (isObj(el)) walk(el, depth, null);
      return;
    }
    if (!isObj(node)) return;
    const keys = Object.keys(node);
    const idKeyed = keys.length > 0 && keys.every((k) => /^\d{1,9}$/.test(k)) && keys.some((k) => isObj(node[k]) || Array.isArray(node[k]));
    if (idKeyed) {
      for (const k of keys) {
        const v = node[k];
        if (isObj(v)) walk(v, depth + 1, k);
        else if (Array.isArray(v)) for (const el of v) if (isObj(el)) walk(el, depth + 1, k);
      }
      return;
    }
    if (depth > 0 || key !== null || keys.some((k) => ID_KEYS.includes(k))) out.push({ obj: node, key });
    for (const k of keys) {
      const v = node[k];
      if (Array.isArray(v) || isObj(v)) {
        // Эвентийн өөрийнх нь үзвэрийн өдрүүд рүү орохгүй — тэдгээрийг дээр `d:`-ээр бүртгэнэ.
        if (SESSION_KEYS.includes(k) && looksLikeEvent(node)) continue;
        walk(v, depth + 1, null);
      }
    }
  };
  walk(json, 0, null);
  return out;
}

/** Хариун доторх БҮХ эвент шиг объектыг (хэд хэдэн ангиллын массивт тархсан байсан ч) ID-аар давхардалгүй. */
export function findEventItems(json: unknown): Json[] {
  const seen = new Set<string>();
  const out: Json[] = [];
  for (const { obj, key } of objectEntries(json)) {
    if (!looksLikeEvent(obj) && !(key && pick(obj, TITLE_KEYS) !== undefined)) continue;
    const item = pick(obj, ID_KEYS) === undefined && key ? { ...obj, id: key } : obj;
    const id = idStr(pick(item, ID_KEYS));
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(item);
  }
  return out;
}

/** Нэг объект / массив хариунаас эхний байршлын мэдээллийг авна (per-event endpoint-д). */
export function firstVenueHint(json: unknown): VenueHint | null {
  if (isObj(json)) {
    const direct = hintOf(json);
    if (direct) return direct;
  }
  for (const o of (findObjectArray(json) ?? []).slice(0, 20)) {
    const h = hintOf(o);
    if (h) return h;
  }
  return null;
}

/** Эвентийн үзвэрийн өдрүүдийн ID-ууд (`eventdates[].id`). */
export function sessionIds(item: Json): string[] {
  const out: string[] = [];
  for (const k of SESSION_KEYS) {
    const arr = item[k];
    if (Array.isArray(arr)) for (const el of arr) if (isObj(el) && idStr(el.id)) out.push(idStr(el.id)!);
  }
  return uniq(out);
}

/** Олдсон байршлыг эвентийн JSON-д `venue` талбар болгон суулгана (mapJsonEvent уншина). */
export function applyVenueHint(item: Json, hint: VenueHint): void {
  item.venue = { name: hint.name ?? undefined, lat: hint.lat ?? undefined, lng: hint.lng ?? undefined };
}

export const hasVenue = (item: Json): boolean => {
  const v = resolveVenue(item);
  return Boolean(v.known || v.coords || v.name);
};

/** Байршил агуулж болох хоёрдогч (per-event / per-eventdate) endpoint-ийн загварууд. */
export function buildSecondaryTemplates(bases: string[], paths: ApiPath[], exclude: string | null, cap = 12): string[] {
  const score = (p: string) => {
    let s = 0;
    if (/upcoming/i.test(p)) s += 6;
    if (/date|datx|eventdate/i.test(p)) s += 4;
    if (/venue|location|hall|place|map|w3w|what3words/i.test(p)) s += 4;
    if (/event/i.test(p)) s += 2;
    return s;
  };
  // Зөвхөн `event` гэсэн үгтэй (эвентийн өөрийнх нь дэлгэрэнгүй) замыг байршлын эх сурвалж гэж үзэхгүй.
  const dyn = paths.filter((p) => p.dynamic && score(p.path) > 2).sort((a, b) => score(b.path) - score(a.path));
  const out: string[] = [];
  for (const p of dyn) for (const base of bases) out.push(joinUrl(base, p.path));
  const norm = (u: string) => u.replace(/\/+$/, '');
  return uniq(out).filter((u) => !exclude || norm(u) !== norm(exclude)).slice(0, cap);
}

/** Загвар + ID → URL. `…?event=` маягийн query загварт шууд залгана, бусад үед `/id/`. */
export function templateUrl(template: string, id: string): string {
  return /[?&][A-Za-z0-9_]+=$/.test(template) ? `${template}${encodeURIComponent(id)}` : `${template.replace(/\/+$/, '')}/${encodeURIComponent(id)}/`;
}

// ---------------------------------------------------------------------------
// home-shared / home-route chunk: нүүр хуудасны өгөгдлийн эх сурвалж
// ---------------------------------------------------------------------------

const STATIC_ASSET = /\.(?:js|mjs|css|png|jpe?g|svg|webp|avif|gif|ico|woff2?|ttf|otf|eot|map|mp4|webm|mp3|html?)(?:[?#]|$)/i;

/**
 * home chunk-ийн кодоос нийтийн өгөгдлийн URL-уудыг (бүтэн URL, `.json`, `fetch(`, `upcoming_v3`,
 * `files/`, `media/`) түүж бүтэн хаяг болгоно. Зөвхөн ticket.mn / germedia.uk хост, хувийн замгүй,
 * ID шаарддаг (`${…}`) загваргүй.
 */
export function extractDataUrls(js: string, chunkUrl: string, allJs = js, cap = 8): string[] {
  const out: string[] = [];
  const cut = chunkUrl.lastIndexOf('/assets/');
  const cdnRoot = cut >= 0 ? chunkUrl.slice(0, cut + 1) : null;
  const add = (u: string) => {
    const url = unescapeJs(u).replace(/[),;]+$/, '');
    if (!isAssetHost(url) || STATIC_ASSET.test(url) || PRIVATE.test(new URL(url).pathname)) return;
    if (!out.includes(url)) out.push(url);
  };
  const resolve = (raw: string) => {
    let ok = true;
    const value = raw.replace(/\$\{([A-Za-z_$][\w$]*)\}/g, (_, v: string) => {
      const r = resolveVar(allJs, v);
      if (r === null) ok = false;
      return r ?? '';
    });
    if (!ok || value.includes('${')) return;
    if (/^https?:\/\//.test(value)) add(value);
    else if (value.startsWith('/')) add(`${SITE}${value}`);
    else {
      add(`${SITE}/${value}`);
      if (cdnRoot && /\.json(?:[?#]|$)|^(?:files|media|data|static)\//i.test(value)) add(`${cdnRoot}${value}`);
    }
  };

  let m: RegExpExecArray | null;
  // fetch("…") / fetch(`${X}…`)
  const fetchRe = /\bfetch\(\s*["'`]([^"'`]{2,200})["'`]/g;
  while ((m = fetchRe.exec(js))) resolve(m[1]);
  // .json, upcoming_v3, files/, media/ агуулсан string literal-ууд
  const strRe = /["'`]([^"'`\s]{3,200})["'`]/g;
  while ((m = strRe.exec(js))) {
    const v = m[1];
    if (/\.json(?:[?#]|$)|upcoming|(?:^|\/)(?:files|media)\//i.test(v) || /^https?:\/\/[^/]*(?:ticket\.mn|germedia\.uk)\//i.test(v)) resolve(v);
  }
  return out.slice(0, cap);
}

/** `palace:E==null…` / `palace:b?.palace`-ийн ӨМНӨХ кодыг авна — `E`, `b` хаанаас ирж буйг харахын тулд. */
export function palaceContextSnippets(js: string, before = 600, max = 2): string[] {
  const out: string[] = [];
  const seenVars = new Set<string>();
  const re = /palace\s*:\s*([A-Za-z_$][\w$]*)\s*(?:==\s*null|\?\.)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(js)) && out.length < max) {
    if (seenVars.has(m[1])) continue;
    seenVars.add(m[1]);
    out.push(js.slice(Math.max(0, m.index - before), m.index + 40).replace(/\s+/g, ' '));
  }
  return out;
}

/** home chunk доторх өгөгдлийн эх сурвалжтай холбоотой бүх string: `.json`, `upcoming_v3`, `files/`, `fetch(`, API зам. */
export function homeDataStrings(js: string, cap = 40): string[] {
  const out: string[] = [];
  const push = (v: string) => {
    if (!out.includes(v) && out.length < cap) out.push(v);
  };
  let m: RegExpExecArray | null;
  const fetchRe = /\bfetch\(\s*([^)]{1,120})\)/g;
  while ((m = fetchRe.exec(js))) push(`fetch(${m[1].replace(/\s+/g, ' ')})`);
  const strRe = /["'`]([^"'`\s]{3,160})["'`]/g;
  while ((m = strRe.exec(js))) {
    const v = m[1];
    if (STATIC_ASSET.test(v) && !/\.json/i.test(v)) continue;
    if (/\.json(?:[?#]|$)|upcoming|(?:^|\/)(?:files|media)\/|^https?:\/\/[^/]*(?:ticket\.mn|germedia\.uk)/i.test(v)) push(v);
  }
  for (const p of extractApiPaths(js)) push(`${p.path}${p.dynamic ? '${…}' : ''}`);
  return out;
}

// ---------------------------------------------------------------------------
// Bundle-ийн эх кодын хэсгүүд (таамаглахгүйгээр яг кодыг харуулах)
// ---------------------------------------------------------------------------

/** Кирилл үгийг minifier-ийн `\u0425…` escape хэлбэрээр нь мөн хайх regex-ийн эх. */
export function cyrillicEither(word: string): string {
  const escaped = [...word].map((c) => `\\\\u0*${c.charCodeAt(0).toString(16)}`).join('');
  return `(?:${word}|${escaped})`;
}

/**
 * `pattern` таарсан газар бүрийн эргэн тойрны түүхий кодыг (`radius` тэмдэгт хоёр тал руу) авна.
 * Давхцсан цонхыг алгасна; `near` өгвөл цонх дотор тэр нь заавал байх ёстой.
 */
export function extractCodeSnippets(js: string, pattern: RegExp, opts: { radius?: number; max?: number; near?: RegExp } = {}): string[] {
  const radius = opts.radius ?? 125;
  const max = opts.max ?? 5;
  const out: string[] = [];
  const re = new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`);
  let lastEnd = -1;
  let m: RegExpExecArray | null;
  while ((m = re.exec(js)) && out.length < max) {
    if (m[0] === '') {
      re.lastIndex++;
      continue;
    }
    const start = Math.max(0, m.index - radius);
    const end = Math.min(js.length, m.index + m[0].length + radius);
    if (start < lastEnd) continue;
    const snippet = js.slice(start, end).replace(/\s+/g, ' ');
    if (opts.near && !opts.near.test(snippet)) continue;
    out.push(snippet);
    lastEnd = end;
  }
  return out;
}

export interface SourceSection {
  title: string;
  snippets: string[];
}

/** index-*.js: `baseUrl` / `fetchBaseQuery` болон эвент/байршилтай холбоотой RTK endpoint-ийн тодорхойлолтууд. */
export function indexSourceSections(js: string): SourceSection[] {
  return [
    { title: 'index: baseUrl / fetchBaseQuery', snippets: extractCodeSnippets(js, /baseUrl|fetchBaseQuery/, { radius: 125, max: 6 }) },
    {
      title: 'index: endpoints / query',
      snippets: extractCodeSnippets(js, /endpoints\s*:|build(?:er)?\.query|\bquery\s*:/, {
        radius: 125,
        max: 6,
        near: /event|show|hall|venue|place|map|home/i,
      }),
    },
  ];
}

/** event-*, home-* chunk: байршлын нэр, газрын зургийг яг аль hook / талбар зурдгийг харуулах хэсгүүд. */
export function venueSourceSections(label: string, js: string): SourceSection[] {
  const words = `${cyrillicEither('Хаана')}|${cyrillicEither('Байршил')}|what3words|w3w|google\\.com\\/maps|maps\\.google|[A-Za-z]+Query\\(`;
  return [{ title: `${label}: Хаана / map / Query(`, snippets: extractCodeSnippets(js, new RegExp(words, 'i'), { radius: 110, max: 5 }) }];
}

/**
 * `[Байршлын схем]`: шинэ оролдлогуудын үр дүн + bundle-ийн яг эх кодын хэсгүүд.
 * Probe мөрүүд түрүүнд (snippet нь хязгаарт тааруулж богиносно), дараа нь хэсэг бүрээс ээлжлэн
 * нэг нэг snippet нэмж хязгаарт хүртэл дүүргэнэ.
 */
export function formatVenueSourceDiagnostic(d: { header: string; probes: Probe[]; sections: SourceSection[] }, limit = 3800): string {
  const short = (u: string) => u.replace(/^https?:\/\//, '');
  const build = (snip: number) =>
    d.probes.map((p) => {
      let line = `GET ${short(p.url)} → ${p.status}`;
      if (p.keys) line += ` | ${p.keys.slice(0, 16).join(',')}`;
      if (p.items !== undefined) line += ` | items:${p.items}`;
      if (p.sample && snip > 0) line += ` | ${p.sample.slice(0, snip)}`;
      return line;
    });
  const probeBudget = Math.min(1300, Math.floor(limit * 0.35));
  let lines = build(200);
  for (const snip of [200, 140, 90, 50, 0]) {
    lines = build(snip);
    if (lines.join('\n').length <= probeBudget) break;
  }
  const parts: string[] = [d.header, ...lines];
  let used = parts.join('\n').length;
  const queues = d.sections.map((s) => ({ title: s.title, items: [...s.snippets], started: false }));
  for (const q of queues) {
    if (q.items.length === 0) {
      const line = `— ${q.title}: олдсонгүй`;
      parts.push(line);
      used += line.length + 1;
    }
  }
  let progressed = true;
  while (progressed) {
    progressed = false;
    for (const q of queues) {
      const next = q.items.shift();
      if (next === undefined) continue;
      const line = `${q.started ? '' : `— ${q.title}:\n`}«${next}»`;
      if (used + line.length + 1 > limit) continue;
      parts.push(line);
      used += line.length + 1;
      q.started = true;
      progressed = true;
    }
  }
  return parts.join('\n').slice(0, limit);
}

// ---------------------------------------------------------------------------
// Оношилгоогоор илэрсэн, байршил агуулах магадлал өндөртэй нийтийн endpoint-ууд
// ---------------------------------------------------------------------------

export const HIGH_SIGNAL_HOSTS = ['https://ticket.mn', 'https://tapi0.ticket.mn'];

/**
 * ticket.mn-ийн index-*.js дэх `getMaplessDrf: query: t => \`upcoming_v3/d/${t}/\`` тодорхойлолтоос.
 * (Өмнө туршсан `api/show`, `event/date|datx`, `api/halls`, `/v1/ub_event`, `/meta/*` бүгд 404/401 —
 *  дахин асуухгүй.)
 */
const HIGH_SIGNAL_LIST_URLS = ['https://ticket.mn/v1/upcoming_v3/'];

/** Загвар бүрийг аль ID-аар (үзвэрийн өдөр / эвент) туршихыг дарааллаар нь. */
const HIGH_SIGNAL_DETAIL: { tpl: string; by: ('date' | 'event')[] }[] = [
  { tpl: 'https://ticket.mn/v1/upcoming_v3/d/', by: ['date', 'event'] },
];

export function buildHighSignalList(): string[] {
  return [...HIGH_SIGNAL_LIST_URLS];
}

export interface VenueAttempt {
  url: string;
  /** ID залгахаас өмнөх загвар (ажилласан бол бүх эвентэд хэрэглэнэ). */
  tpl: string;
  by: 'event' | 'date';
}

/**
 * Байршлын per-event / per-date оролдлогууд: эхлээд high-signal загварууд, дараа нь bundle-аас
 * олдсон бусад загварууд. URL-аар давхардалгүй.
 */
export function buildVenueAttempts(eventId: string, dateId: string | null, extraTemplates: string[] = []): VenueAttempt[] {
  const out: VenueAttempt[] = [];
  const push = (tpl: string, by: 'event' | 'date') => {
    const id = by === 'event' ? eventId : dateId;
    if (!id) return;
    const url = templateUrl(tpl, id);
    if (!out.some((a) => a.url === url)) out.push({ url, tpl, by });
  };
  for (const d of HIGH_SIGNAL_DETAIL) for (const by of d.by) push(d.tpl, by);
  for (const tpl of extraTemplates) {
    push(tpl, 'event');
    push(tpl, 'date');
  }
  return out;
}

/** Хариунд байршлын нэр биш, зөвхөн ID байвал (`hall: 12`, `hall_id: 12`, `hall: {id: 12}`) түүнийг олно. */
export function findVenueRef(json: unknown): string | null {
  const o = isObj(json) ? json : (findObjectArray(json)?.[0] ?? null);
  if (!o) return null;
  for (const [k, v] of Object.entries(o)) {
    if (!/hall|venue|location|place|palace/i.test(k) || NOT_VENUE_KEY.test(k)) continue;
    if (typeof v === 'number' && v > 0) return String(v);
    if (typeof v === 'string' && /^\d{1,9}$/.test(v)) return v;
    if (isObj(v) && idStr(v.id) && !hintOf(v) && !NAME_KEYS.some((n) => typeof v[n] === 'string' && plausibleName(v[n] as string))) return idStr(v.id);
  }
  return null;
}

/**
 * Байршлын өөрийнх нь объект (`api/halls/{id}/`-ийн хариу): нэр нь үндсэн `name` / `title` / `address`
 * талбарт байдаг тул шууд уншина.
 */
export function venueObjectHint(json: unknown): VenueHint | null {
  const o = isObj(json) ? (looksLikeWrapper(json) ?? json) : (findObjectArray(json)?.[0] ?? null);
  if (!o) return null;
  const nested = hintOf(o);
  const own = NAME_KEYS.map((k) => o[k]).find((v): v is string => typeof v === 'string' && plausibleName(v.trim()));
  const coords = walkForVenue(o).coords;
  const name = own?.trim() ?? nested?.name ?? null;
  if (!name && !coords) return null;
  return { name, lat: coords?.lat ?? nested?.lat ?? null, lng: coords?.lng ?? nested?.lng ?? null };
}

function looksLikeWrapper(o: Json): Json | null {
  for (const k of ['data', 'result', 'hall', 'venue', 'item']) if (isObj(o[k])) return o[k] as Json;
  return null;
}

/** `api/halls/{id}/` маягийн, байршлын ID-аар хайх загварууд. */
export function buildRefTemplates(paths: ApiPath[], hosts = HIGH_SIGNAL_HOSTS): string[] {
  const found = paths.filter((p) => /halls?|venues?|locations?|places?/i.test(p.path)).map((p) => p.path.replace(/\?.*$/, ''));
  return uniq(['api/halls/', ...found].flatMap((p) => hosts.map((h) => joinUrl(h, p)))).slice(0, 6);
}

/**
 * RTK Query-ийн `url:` / `query:` тодорхойлолтуудаас эвент / байршил / газрын зурагтай
 * холбоотойг нь түүнэ (event-*.js, home-shared-*.js-д).
 */
export function extractRtkStrings(js: string, cap = 30): string[] {
  const out: string[] = [];
  const re = /\b(url|query)\s*:\s*(?:\(?[\w$,{}\s:=]*\)?\s*=>\s*)?(?:\(?\{?\s*(?:url\s*:\s*)?)?[`"']([^`"']{2,110})[`"']/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(js)) && out.length < cap * 4) {
    const value = m[2];
    if (!value.includes('/')) continue;
    if (!/event|date|datx|edtd|ula|hall|venue|location|place|map|meta|w3w/i.test(value) || PRIVATE.test(value)) continue;
    const entry = `${m[1]}:${value}`;
    if (!out.includes(entry)) out.push(entry);
  }
  return out.slice(0, cap);
}

/**
 * High-signal endpoint-ууд байршил буцаагаагүй үеийн оношилгоо: оролдлого бүрийг таслалгүй
 * (`URL → статус | keys | хэсэг`) харуулж, snippet-ийн уртыг нийт хязгаарт багтаан тохируулна.
 */
export function formatVenueProbeDiagnostic(d: { header: string; rtk: string[]; probes: Probe[] }, limit = 3800): string {
  const short = (u: string) => u.replace(/^https?:\/\//, '');
  const rtk = d.rtk.length ? `url/query (event-*, home-shared-*): ${d.rtk.join(' ; ')}`.slice(0, 900) : 'url/query: олдсонгүй';
  const build = (snip: number) =>
    d.probes.map((p) => {
      let line = `GET ${short(p.url)} → ${p.status}`;
      if (p.keys) line += ` | ${p.keys.slice(0, 16).join(',')}`;
      if (p.items !== undefined) line += ` | items:${p.items}`;
      if (p.sample && snip > 0) line += ` | ${p.sample.slice(0, snip)}`;
      return line;
    });
  let lines = build(200);
  for (const snip of [200, 140, 90, 50, 0]) {
    lines = build(snip);
    if (d.header.length + rtk.length + lines.join('\n').length + 4 <= limit) break;
  }
  return [d.header, ...lines, rtk].join('\n').slice(0, limit);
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
  /** Энэ хариунаас олдсон байршлын тоо. */
  venues?: number;
  reasons?: string;
  sample?: string;
}

const short = (u: string) => u.replace(/^https?:\/\//, '');

/** Юу ч задлагдаагүй үед: base URL, олдсон замууд, оролдсон URL бүрийн үр дүн (≤ limit тэмдэгт). */
export function formatApiDiagnostic(
  d: { bases: string[]; paths: ApiPath[]; scripts: string[]; sitemap: string; probes: Probe[]; title?: string; extra?: string; sampleSize?: number },
  limit = 2500,
): string {
  const lines = [d.title ?? '[API оношилгоо]'];
  if (d.extra) lines.push(d.extra);
  lines.push(`baseUrl: ${d.bases.map(short).join(' ; ') || 'олдсонгүй'}`);
  lines.push(`sitemap: ${d.sitemap}`);
  lines.push(`scripts: ${d.scripts.map((s) => s.split('/').pop()).join(', ') || 'олдсонгүй'}`);
  lines.push(`paths(${d.paths.length}): ${d.paths.slice(0, 60).map((p) => `${p.path}${p.dynamic ? '${…}' : ''}`).join(' ; ') || 'олдсонгүй'}`);
  let rich = 0;
  for (const p of d.probes) {
    let line = `GET ${short(p.url)} → ${p.status}`;
    if (p.keys) line += ` keys:[${p.keys.slice(0, 14).join(',')}]`;
    if (p.items !== undefined) line += ` items:${p.items} rows:${p.rows ?? 0}${p.reasons ? ` (${p.reasons})` : ''}`;
    if (p.venues) line += ` venues:${p.venues}`;
    if (p.sample) line += `\n  first: ${p.sample.slice(0, d.sampleSize ?? (rich++ < 2 ? 600 : 140))}`;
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
