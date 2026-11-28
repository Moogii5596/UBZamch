/**
 * Кино театрын сүлжээний сайтыг (urgoo.mn, primecineplex.mn …) унших нийтлэг цэвэр функцүүд.
 * Тарах давалгааны хөдөлгүүр нь `_cinemaWaves.ts`, эелдэг унших туслахууд нь `_cinemaRead.ts`.
 *
 * Зарчим: салбарын координатыг ТААХГҮЙ — `shared/venues.ts`-д байгаа тухайн сүлжээний салбартай л
 * тулгана; бусдыг «Байршил шалгах»-д нэрээр нь (сайт өөрөө координат өгсөн бол түүнтэй нь) мэдээлнэ.
 * Сүлжээний дуудлага энд байхгүй.
 */
import { buildCinemaWaves, type Showtime, type WaveResult } from './_cinemaWaves.js';
import { PRIVATE_PATH, decode, isObj, str, textOf, type Probe } from './_cinemaRead.js';
import { VENUES, distanceMeters, inUbBounds, matchVenue, normalizeVenueText, provinceInVenue, type Venue } from './_venues.js';

export interface CinemaSite {
  /** `ubzamch_events.source` — цэвэрлэгээ үүгээр тусгаарлагдана. */
  source: string;
  /** external_id-ийн угтвар. */
  idPrefix: string;
  /** Оношилгооны гарчиг: `[Urgoo оношилгоо]`. */
  label: string;
  base: string;
  /** Заавал унших хуудсууд (дарааллаар). */
  startPaths: string[];
  /** Оношилгооны хэсгийг авах хуудас (байвал). */
  diagPath?: string;
  maxRequests: number;
  /** Сүлжээний нэр (Кирилл / Латин) — салбарын мөр болон лавлахын салбарыг танихад. */
  brandWords: string[];
  /** JS chunk уншиж болох хостын төгсгөл (`urgoo.mn`). */
  hostSuffix: string;
}

export const URGOO: CinemaSite = {
  source: 'urgoo.mn',
  idPrefix: 'urgoo',
  label: 'Urgoo',
  base: 'https://new.urgoo.mn',
  startPaths: ['/schedule', '/cinemas'],
  diagPath: '/schedule',
  maxRequests: 8,
  brandWords: ['өргөө', 'urgoo'],
  hostSuffix: 'urgoo.mn',
};

export const PRIME: CinemaSite = {
  source: 'primecineplex.mn',
  idPrefix: 'prime',
  label: 'Prime',
  base: 'https://www.primecineplex.mn',
  startPaths: ['/'],
  maxRequests: 10,
  brandWords: ['prime cineplex', 'primecineplex', 'прайм синеплекс', 'прайм'],
  hostSuffix: 'primecineplex.mn',
};

const hasBrand = (site: CinemaSite, s: string) => {
  const text = normalizeVenueText(s);
  return site.brandWords.some((w) => text.includes(normalizeVenueText(w)));
};

/** Лавлахад байгаа тухайн сүлжээний салбарууд (кино театр ангилалтай, нэр / alias-д сүлжээний нэр орсон). */
const isSiteVenue = (site: CinemaSite, v: Venue) => v.category === 'cinema' && [v.name, ...v.aliases].some((a) => hasBrand(site, a));

/** Салбарын нэр → лавлах дахь тухайн сүлжээний салбар. Лавлахад байхгүй бол null (координат таахгүй). */
export function siteVenue(site: CinemaSite, branch: string | null): Venue | null {
  if (!branch) {
    // Салбаргүй хуваарь: лавлахад тухайн сүлжээний ганцхан салбар байвал тэр нь.
    const all = VENUES.filter((v) => isSiteVenue(site, v));
    return all.length === 1 ? all[0] : null;
  }
  for (const text of [branch, `${site.brandWords[0]} ${branch}`]) {
    const v = matchVenue(text);
    if (v && isSiteVenue(site, v)) return v;
  }
  return null;
}

/** external_id-д орох тогтвортой түлхүүр — салбарын лавлах дахь нэрээс. */
export const venueKey = (venue: Venue) => venue.name.toLowerCase().replace(/[^a-zа-яёөү0-9]+/g, '-').replace(/^-|-$/g, '');

export interface SiteBranch {
  name: string;
  lat: number | null;
  lng: number | null;
}

const BRANCH_LIST_KEY = /branch|cinema|theat(?:er|re)|location|salbar|салбар/i;
const num = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && /^-?\d{1,3}\.\d+$/.test(v.trim()) ? +v : NaN;
  return Number.isFinite(n) ? n : null;
};

/**
 * JSON доторх салбарын жагсаалт / салбарын объектууд: нэр + (сайт өөрөө өгсөн бол) координат.
 * Мөн координаттай, сүлжээний нэртэй аливаа объектыг (RSC props г.м.) салбар гэж үзнэ.
 */
export function branchesFromJson(json: unknown, site?: CinemaSite, maxDepth = 10): SiteBranch[] {
  const out = new Map<string, SiteBranch>();
  let nodes = 0;
  const coords = (o: Record<string, unknown>) => {
    const lat = num(o.lat) ?? num(o.latitude);
    const lng = num(o.lng) ?? num(o.lon) ?? num(o.long) ?? num(o.longitude);
    return lat !== null && lng !== null ? { lat, lng } : { lat: null, lng: null };
  };
  const nameOf = (o: Record<string, unknown>) => str(o.name) ?? str(o.title) ?? str(o.name_mn) ?? str(o.branch_name) ?? str(o.cinema_name);
  const add = (o: Record<string, unknown>) => {
    const name = nameOf(o);
    if (!name || name.length < 2 || name.length > 60) return;
    const c = coords(o);
    const prev = out.get(name);
    if (!prev || (prev.lat === null && c.lat !== null)) out.set(name, { name, ...c });
  };
  const walk = (node: unknown, depth: number) => {
    if (nodes++ > 400_000 || depth > maxDepth) return;
    if (Array.isArray(node)) {
      for (const el of node) walk(el, depth + 1);
      return;
    }
    if (!isObj(node)) return;
    if (site && coords(node).lat !== null && hasBrand(site, nameOf(node) ?? '')) add(node);
    for (const [k, v] of Object.entries(node)) {
      if (BRANCH_LIST_KEY.test(k)) {
        if (Array.isArray(v)) for (const el of v) if (isObj(el)) add(el);
        if (isObj(v)) add(v);
        if (typeof v === 'string' && v.trim().length >= 2 && v.trim().length <= 60 && !/^https?:|^\/|^\$/.test(v.trim())) add({ name: v });
      }
      if (Array.isArray(v) || isObj(v)) walk(v, depth + 1);
    }
  };
  walk(json, 0);
  return [...out.values()];
}

/** Мөр нь салбарын нэр мэт эсэх: сүлжээний нэрээр эхэлсэн богино мөр, эсвэл лавлах дахь салбартай таарсан. */
export function isBranchLine(site: CinemaSite, line: string): boolean {
  const t = line.trim();
  if (t.length < 3 || t.length > 40 || /\d{1,2}:\d{2}|©|\bLLC\b|ХХК/.test(t)) return false;
  const norm = normalizeVenueText(t);
  const starts = site.brandWords.some((w) => new RegExp(`^${normalizeVenueText(w)}\\s+\\S`).test(norm));
  if (starts) return true;
  const v = matchVenue(t);
  return t.length <= 30 && v !== null && isSiteVenue(site, v);
}

/** HTML-ийн текстээс салбарын нэр байх магадлалтай богино мөрүүд. */
export function branchesFromText(html: string, site: CinemaSite): string[] {
  const out = new Set<string>();
  for (const line of textOf(html).split('\n')) if (isBranchLine(site, line)) out.add(line.trim());
  return [...out].slice(0, 20);
}

const SCHEDULE_HINT = /schedule|showtime|session|timetable|now-?showing|nowshowing|movies?|films?|cinema|branch|program|хуваарь|кино|үзвэр|цагийн|салбар/i;
const STATIC_FILE = /\.(?:js|mjs|css|png|jpe?g|svg|webp|gif|ico|woff2?|ttf|pdf|mp4|map)$/i;

/**
 * Хуудас / JS chunk-аас хуваарь, кино, салбарын НИЙТИЙН хуудас эсвэл GET API байж болох ижил хостын
 * URL-уудыг магадлалаар эрэмбэлж олно. Хувийн зам (login, order, seat, payment …) хэзээ ч орохгүй.
 */
export function discoverUrls(text: string, base: string, cap = 10): string[] {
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

/**
 * Оношилгоонд: аль ч хостын API мэт харагдах мөрүүд (уншихгүй, зөвхөн жагсаана). `skip`-д таарсан
 * (хувийн) зам орохгүй; `prefer`-д таарсан нь эхэнд.
 */
export function apiHints(text: string, cap = 14, skip: RegExp = PRIVATE_PATH, prefer: RegExp = SCHEDULE_HINT): string[] {
  const out = new Set<string>();
  const re = /["'`]((?:https?:\/\/[a-z0-9.-]+(?::\d+)?)?\/(?:api|graphql|v\d)(?:\/[^"'`\s<>]{0,100})?|https?:\/\/(?:[a-z0-9-]+\.)*(?:api|backend|admin|cms|service)[a-z0-9.-]*\.[a-z]{2,}[^"'`\s<>]{0,80})["'`]/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) && out.size < cap * 4) if (!skip.test(m[1].replace(/^https?:\/\/[^/]+/, ''))) out.add(m[1]);
  return [...out].sort((a, b) => Number(prefer.test(b)) - Number(prefer.test(a))).slice(0, cap);
}

/** SPA бол шалгах 1–2 үндсэн JS chunk (тухайн сайтын хостоос; polyfill, framework, vendor биш). */
export function mainScripts(html: string, base: string, hostSuffix: string, cap = 2): string[] {
  const urls: string[] = [];
  for (const m of html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+\.m?js(?:\?[^"']*)?)["']/gi)) {
    try {
      const u = new URL(decode(m[1]), base);
      if (!(u.hostname === hostSuffix || u.hostname.endsWith(`.${hostSuffix}`)) || /polyfill|webpack|framework|vendor|runtime|gtm|analytics|chunk-vendors/i.test(u.pathname)) continue;
      if (!urls.includes(u.toString())) urls.push(u.toString());
    } catch {
      /* буруу URL */
    }
  }
  const rank = (u: string) => (/\/(?:main|app|index|_app|page|layout)[.-]|pages\/_app|app\/page|app\/layout/i.test(u) ? 0 : 1);
  return urls.sort((a, b) => rank(a) - rank(b)).slice(0, cap);
}

export interface SiteResult extends WaveResult {
  /** Улаанбаатараас гадуурх салбарууд (Эрдэнэт, Дархан …) — алгассан. */
  outsideBranches: string[];
  /** «Байршил шалгах»: лавлахад байхгүй УБ-ын салбарууд, сайт координат өгсөн бол түүнтэй нь. */
  review: string[];
  /** Лавлахын координат сайтын өгсөн координатаас 50 м-ээс их зөрсөн салбарууд. */
  coordNotes: string[];
}

const outsideUb = (b: SiteBranch) => provinceInVenue(b.name) !== null || (b.lat !== null && b.lng !== null && !inUbBounds(b.lat, b.lng));

/**
 * Сүлжээний үзвэрүүдээс радарын мөрүүд. Орон нутгийн салбарыг хасна; лавлахад байхгүй УБ-ын салбарыг
 * радарт оруулахгүй, `review`-д мэдээлнэ.
 */
export function buildSiteWaves(site: CinemaSite, showtimes: Showtime[], branches: SiteBranch[], nowMs: number): SiteResult {
  const known = new Map(branches.map((b) => [b.name, b]));
  for (const s of showtimes) if (s.branch && !known.has(s.branch.trim())) known.set(s.branch.trim(), { name: s.branch.trim(), lat: null, lng: null });
  const outside = [...known.values()].filter(outsideUb).map((b) => b.name);
  const inUb = showtimes.filter((s) => !s.branch || !outside.includes(s.branch.trim()));

  const waves = buildCinemaWaves(inUb, nowMs, {
    idPrefix: site.idPrefix,
    ticketUrl: `${site.base}/`,
    resolve: (branch) => {
      const venue = siteVenue(site, branch);
      return venue ? { venue, key: venueKey(venue) } : null;
    },
  });
  const review = [...known.values()]
    .filter((b) => !outside.includes(b.name) && !siteVenue(site, b.name))
    .map((b) => (b.lat !== null && b.lng !== null ? `${b.name} (${b.lat}, ${b.lng})` : b.name));
  for (const name of waves.unmappedBranches) if (!review.some((r) => r === name || r.startsWith(`${name} (`))) review.push(name);

  const coordNotes: string[] = [];
  for (const b of known.values()) {
    const v = b.lat !== null && b.lng !== null ? siteVenue(site, b.name) : null;
    if (!v || b.lat === null || b.lng === null) continue;
    const off = Math.round(distanceMeters({ lat: b.lat, lng: b.lng }, v));
    const note = `${v.name} — сайт: ${b.lat}, ${b.lng} (одоо ${v.lat}, ${v.lng}; ${off} м зөрүү)`;
    if (off > 50 && !coordNotes.some((n) => n.startsWith(`${v.name} —`))) coordNotes.push(note);
  }
  return { ...waves, outsideBranches: outside, review, coordNotes };
}

export function formatSiteDiagnostic(
  d: { label: string; siteType: string; probes: Probe[]; candidates: string[]; apis: string[]; branches: string[]; keys: string[]; snippetFrom: string; snippet: string; flightSnippet?: string },
  limit = 3500,
): string {
  const short = (u: string) => u.replace(/^https?:\/\//, '');
  const lines = [
    `[${d.label} оношилгоо]`,
    `Сайтын төрөл: ${d.siteType}`,
    ...d.probes.map((p) => `GET ${short(p.url)} → ${p.status}${p.contentType ? ` | ${p.contentType.split(';')[0]}` : ''}${p.bytes !== undefined ? ` | ${p.bytes} тэмдэгт` : ''}${p.showtimes !== undefined ? ` | үзвэр: ${p.showtimes}` : ''}`),
    `Нийтийн хуудас / API (ижил хост): ${d.candidates.map(short).join(' ; ').slice(0, 500) || 'олдсонгүй'}`,
    `Кодод дурдагдсан API: ${d.apis.join(' ; ').slice(0, 500) || 'олдсонгүй'}`,
    `Салбарууд: ${d.branches.join(' ; ').slice(0, 400) || 'олдсонгүй'}`,
    `Өгөгдлийн түлхүүрүүд: ${d.keys.join(' ; ').slice(0, 600) || 'олдсонгүй'}`,
    `Хэсэг (${short(d.snippetFrom)}):`,
    d.snippet,
    ...(d.flightSnippet ? ['RSC (__next_f):', d.flightSnippet] : []),
  ];
  return lines.join('\n').slice(0, limit);
}
