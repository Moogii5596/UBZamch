/**
 * new.urgoo.mn (Өргөө кино театр)-ийг унших цэвэр функцүүд. Тарах давалгааны хөдөлгүүр нь `_cinemaWaves.ts`,
 * эелдэг унших нийтлэг туслахууд нь `_cinemaRead.ts` (tengis.mn-тэй хуваалцана).
 *
 * Сайтын бодит бүтцийг хараагүй тул: үзвэрийг зөвхөн огноо нь тодорхой JSON-оос авна (таамаглахгүй),
 * салбарын координатыг ТААХГҮЙ — `shared/venues.ts`-д байгаа Өргөөгийн салбартай л тулгана, бусдыг
 * «Байршил шалгах»-д нэрээр нь (сайт өөрөө координат өгсөн бол түүнтэй нь) мэдээлнэ.
 * Сүлжээний дуудлага энд байхгүй.
 */
import { buildCinemaWaves, type Showtime, type WaveResult } from './_cinemaWaves.js';
import { PRIVATE_PATH, decode, isObj, str, textOf, type Probe } from './_cinemaRead.js';
import { VENUES, inUbBounds, matchVenue, normalizeVenueText, provinceInVenue, type Venue } from './_venues.js';

export const URGOO_BASE = 'https://new.urgoo.mn';
const URGOO_WORDS = ['өргөө', 'urgoo'].map(normalizeVenueText);
const isUrgooText = (s: string) => URGOO_WORDS.some((w) => normalizeVenueText(s).includes(w));

/** Лавлахад байгаа Өргөөгийн салбарууд (кино театр ангилалтай, нэр / alias-д «Өргөө» орсон). */
const isUrgooVenue = (v: Venue) => v.category === 'cinema' && [v.name, ...v.aliases].some(isUrgooText);

/** Салбарын нэр → лавлах дахь Өргөөгийн салбар. Лавлахад байхгүй бол null (координат таахгүй). */
export function urgooVenue(branch: string | null): Venue | null {
  if (!branch) {
    // Салбаргүй хуваарь: лавлахад ганцхан Өргөө байвал тэр нь.
    const all = VENUES.filter(isUrgooVenue);
    return all.length === 1 ? all[0] : null;
  }
  for (const text of [branch, `Өргөө ${branch}`]) {
    const v = matchVenue(text);
    if (v && isUrgooVenue(v)) return v;
  }
  return null;
}

/** external_id-д орох тогтвортой түлхүүр — салбарын лавлах дахь нэрээс. */
export const urgooKey = (venue: Venue) => venue.name.toLowerCase().replace(/[^a-zа-яёөү0-9]+/g, '-').replace(/^-|-$/g, '');

export interface UrgooBranch {
  name: string;
  lat: number | null;
  lng: number | null;
}

const BRANCH_LIST_KEY = /branch|cinema|theat(?:er|re)|location|salbar|салбар/i;
const num = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && /^-?\d{1,3}\.\d+$/.test(v.trim()) ? +v : NaN;
  return Number.isFinite(n) ? n : null;
};

/** JSON доторх салбарын жагсаалт / салбарын объектууд: нэр + (сайт өөрөө өгсөн бол) координат. */
export function branchesFromJson(json: unknown): UrgooBranch[] {
  const out = new Map<string, UrgooBranch>();
  let nodes = 0;
  const add = (o: Record<string, unknown>) => {
    const name = str(o.name) ?? str(o.title) ?? str(o.name_mn) ?? str(o.branch_name) ?? str(o.cinema_name);
    if (!name || name.length < 2 || name.length > 60) return;
    const lat = num(o.lat) ?? num(o.latitude);
    const lng = num(o.lng) ?? num(o.lon) ?? num(o.long) ?? num(o.longitude);
    const prev = out.get(name);
    if (!prev || (prev.lat === null && lat !== null)) out.set(name, { name, lat: lat !== null && lng !== null ? lat : null, lng: lat !== null && lng !== null ? lng : null });
  };
  const walk = (node: unknown, depth: number) => {
    if (nodes++ > 60_000 || depth > 10) return;
    if (Array.isArray(node)) {
      for (const el of node) walk(el, depth + 1);
      return;
    }
    if (!isObj(node)) return;
    for (const [k, v] of Object.entries(node)) {
      if (BRANCH_LIST_KEY.test(k)) {
        if (Array.isArray(v)) for (const el of v) if (isObj(el)) add(el);
        if (isObj(v)) add(v);
        if (typeof v === 'string' && v.trim().length >= 2 && v.trim().length <= 60 && !/^https?:|^\//.test(v.trim())) add({ name: v });
      }
      if (Array.isArray(v) || isObj(v)) walk(v, depth + 1);
    }
  };
  walk(json, 0);
  return [...out.values()];
}

/** HTML-ийн текстээс «Өргөө …» / «Urgoo …» гэж эхэлсэн богино мөрүүд (салбарын нэр байх магадлалтай). */
export function branchesFromText(html: string): string[] {
  const out = new Set<string>();
  for (const line of textOf(html).split('\n')) {
    const t = line.trim();
    if (t.length >= 5 && t.length <= 40 && /^(?:өргөө|urgoo)\s+\S/i.test(t) && !/\d{1,2}:\d{2}|©|\bLLC\b|ХХК/.test(t)) out.add(t);
  }
  return [...out].slice(0, 20);
}

const SCHEDULE_HINT = /schedule|showtime|session|timetable|now-?showing|nowshowing|movies?|films?|cinema|branch|program|хуваарь|кино|үзвэр|цагийн|салбар/i;
const STATIC_FILE = /\.(?:js|mjs|css|png|jpe?g|svg|webp|gif|ico|woff2?|ttf|pdf|mp4|map)$/i;

/**
 * Нүүр хуудас / JS chunk-аас хуваарь, кино, салбарын НИЙТИЙН хуудас эсвэл GET API байж болох ижил хостын
 * URL-уудыг магадлалаар эрэмбэлж олно. Хувийн зам (login, order, seat, payment …) хэзээ ч орохгүй.
 */
export function discoverUrgooUrls(text: string, base: string, cap = 10): string[] {
  const origin = new URL(base).origin;
  const scored = new Map<string, number>();
  const add = (raw: string, score: number) => {
    try {
      if (/\$\{|\{\w*\}|:\w+\/|\/:\w+$/.test(raw)) return; // загвар зам (`/movie/${id}`, `/movie/:id`)
      const u = new URL(decode(raw), base);
      if (u.origin !== origin || PRIVATE_PATH.test(u.pathname + u.search) || STATIC_FILE.test(u.pathname)) return;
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
  while ((m = linkRe.exec(text))) {
    const label = textOf(m[2]);
    const score = (SCHEDULE_HINT.test(m[1]) ? 3 : 0) + (SCHEDULE_HINT.test(label) ? 2 : 0);
    if (score > 0) add(m[1], score + (/schedule|showtime|session|хуваарь/i.test(`${m[1]} ${label}`) ? 2 : 0));
  }
  const apiRe = /["'`]((?:https?:\/\/[^"'`\s]+)?\/(?:api|wp-json|graphql|v\d)\/[^"'`\s<>]{2,120})["'`]/g;
  while ((m = apiRe.exec(text))) if (SCHEDULE_HINT.test(m[1])) add(m[1], 9);
  const jsonRe = /["'`]([^"'`\s<>]{2,160}\.json)["'`]/g;
  while ((m = jsonRe.exec(text))) if (SCHEDULE_HINT.test(m[1])) add(m[1], 8);
  return [...scored.entries()].sort((a, b) => b[1] - a[1] || a[0].length - b[0].length).slice(0, cap).map(([u]) => u);
}

/** Оношилгоонд: аль ч хостын API мэт харагдах мөрүүд (уншихгүй, зөвхөн жагсаана). Хувийн зам орохгүй. */
export function apiHints(text: string, cap = 14): string[] {
  const out = new Set<string>();
  const re = /["'`]((?:https?:\/\/[a-z0-9.-]+(?::\d+)?)?\/(?:api|graphql|v\d)(?:\/[^"'`\s<>]{0,100})?|https?:\/\/(?:[a-z0-9-]+\.)*(?:api|backend|admin|cms)[a-z0-9.-]*\.[a-z]{2,}[^"'`\s<>]{0,80})["'`]/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) && out.size < cap * 3) if (!PRIVATE_PATH.test(m[1].replace(/^https?:\/\/[^/]+/, ''))) out.add(m[1]);
  return [...out].sort((a, b) => Number(SCHEDULE_HINT.test(b)) - Number(SCHEDULE_HINT.test(a))).slice(0, cap);
}

/** SPA бол шалгах 1–2 үндсэн JS chunk (urgoo.mn-ийн хостоос; polyfill, framework, vendor биш). */
export function mainScripts(html: string, base: string, cap = 2): string[] {
  const urls: string[] = [];
  for (const m of html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+\.m?js(?:\?[^"']*)?)["']/gi)) {
    try {
      const u = new URL(decode(m[1]), base);
      if (!/(?:^|\.)urgoo\.mn$/.test(u.hostname) || /polyfill|webpack|framework|vendor|runtime|gtm|analytics|chunk-vendors/i.test(u.pathname)) continue;
      if (!urls.includes(u.toString())) urls.push(u.toString());
    } catch {
      /* буруу URL */
    }
  }
  const rank = (u: string) => (/\/(?:main|app|index|_app|page|layout)[.-]|pages\/_app|app\/page|app\/layout/i.test(u) ? 0 : 1);
  return urls.sort((a, b) => rank(a) - rank(b)).slice(0, cap);
}

export interface UrgooResult extends WaveResult {
  /** Улаанбаатараас гадуурх салбарууд (Эрдэнэт, Дархан …) — алгассан. */
  outsideBranches: string[];
  /** «Байршил шалгах»: лавлахад байхгүй УБ-ын салбарууд, сайт координат өгсөн бол түүнтэй нь. */
  review: string[];
}

const outsideUb = (b: UrgooBranch) => provinceInVenue(b.name) !== null || (b.lat !== null && b.lng !== null && !inUbBounds(b.lat, b.lng));

/**
 * Өргөөгийн үзвэрүүдээс радарын мөрүүд. Орон нутгийн салбарыг хасна; лавлахад байхгүй УБ-ын салбарыг
 * радарт оруулахгүй, `review`-д мэдээлнэ.
 */
export function buildUrgooWaves(showtimes: Showtime[], branches: UrgooBranch[], nowMs: number): UrgooResult {
  const known = new Map(branches.map((b) => [b.name, b]));
  for (const s of showtimes) if (s.branch && !known.has(s.branch.trim())) known.set(s.branch.trim(), { name: s.branch.trim(), lat: null, lng: null });
  const outside = [...known.values()].filter(outsideUb).map((b) => b.name);
  const inUb = showtimes.filter((s) => !s.branch || !outside.includes(s.branch.trim()));

  const waves = buildCinemaWaves(inUb, nowMs, {
    idPrefix: 'urgoo',
    ticketUrl: `${URGOO_BASE}/`,
    resolve: (branch) => {
      const venue = urgooVenue(branch);
      return venue ? { venue, key: urgooKey(venue) } : null;
    },
  });
  const review = [...known.values()]
    .filter((b) => !outside.includes(b.name) && !urgooVenue(b.name))
    .map((b) => (b.lat !== null && b.lng !== null ? `${b.name} (${b.lat}, ${b.lng})` : b.name));
  for (const name of waves.unmappedBranches) if (!review.some((r) => r === name || r.startsWith(`${name} (`))) review.push(name);
  return { ...waves, outsideBranches: outside, review };
}

export function formatUrgooDiagnostic(
  d: { siteType: string; probes: Probe[]; candidates: string[]; apis: string[]; branches: string[]; snippetFrom: string; snippet: string },
  limit = 3500,
): string {
  const short = (u: string) => u.replace(/^https?:\/\//, '');
  const lines = [
    '[Urgoo оношилгоо]',
    `Сайтын төрөл: ${d.siteType}`,
    ...d.probes.map((p) => `GET ${short(p.url)} → ${p.status}${p.contentType ? ` | ${p.contentType.split(';')[0]}` : ''}${p.bytes !== undefined ? ` | ${p.bytes} тэмдэгт` : ''}${p.showtimes !== undefined ? ` | үзвэр: ${p.showtimes}` : ''}`),
    `Нийтийн хуудас / API (ижил хост): ${d.candidates.map(short).join(' ; ').slice(0, 600) || 'олдсонгүй'}`,
    `Кодод дурдагдсан API: ${d.apis.join(' ; ').slice(0, 700) || 'олдсонгүй'}`,
    `Салбарууд: ${d.branches.join(' ; ').slice(0, 500) || 'олдсонгүй'}`,
    `Хэсэг (${short(d.snippetFrom)}):`,
    d.snippet,
  ];
  return lines.join('\n').slice(0, limit);
}
