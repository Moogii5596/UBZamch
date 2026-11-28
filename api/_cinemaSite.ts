/**
 * Кино театрын сүлжээний сайтууд (urgoo.mn, primecineplex.mn): баталгаажсан бүтцийн уншигч ба
 * салбар → радарын цэгийн зураглал. Тарах давалгааны хөдөлгүүр нь `_cinemaWaves.ts`.
 *
 * Зарчим: салбарын координатыг ТААХГҮЙ — `shared/venues.ts`-д байгаа тухайн сүлжээний салбартай л
 * тулгана; бусдыг «Байршил шалгах»-д нэрээр нь мэдээлнэ. Суудлын тоо (seatsAvailable г.м.)-г уншихгүй.
 * Сүлжээний дуудлага энд байхгүй.
 */
import { buildCinemaWaves, pad, ubDateStr, type Showtime, type WaveResult } from './_cinemaWaves.js';
import { PRIVATE_PATH, decode, isObj, nextFlightRows, str, textOf, type Probe } from './_cinemaRead.js';
import { toUbIso } from './_upcoming.js';
import { matchVenue, normalizeVenueText, provinceInVenue, type Venue } from './_venues.js';

export interface CinemaSite {
  /** `ubzamch_events.source` — цэвэрлэгээ үүгээр тусгаарлагдана. */
  source: string;
  /** external_id-ийн угтвар. */
  idPrefix: string;
  /** Оношилгооны гарчиг: `[Urgoo оношилгоо]`. */
  label: string;
  base: string;
  /** Хуваарь бүхий ганц хуудас. */
  path: string;
  /** Сүлжээний нэр (Кирилл / Латин) — лавлахын салбарыг танихад. */
  brandWords: string[];
  /** Хуудаснаас үзвэрүүд (баталгаажсан бүтцээр). */
  parse: (html: string, nowMs: number) => Showtime[];
  /** Маргаашийн хуваарь тусдаа нийтийн GET хуудсанд байвал түүний URL (дээд тал нь 1 нэмэлт хүсэлт). */
  nextUrl?: (html: string, nowMs: number, parsed: Showtime[]) => string | null;
}

// ---------------------------------------------------------------------------
// new.urgoo.mn/schedule — Next.js App Router, өгөгдөл RSC flight дотор
// ---------------------------------------------------------------------------

/** RSC нь Date-ийг `"$D2026-12-18T13:10:00.000Z"` гэж цуваачилдаг. `$D`-г авч, UTC-ийг УБ-ын цаг болгоно. */
export function rscDateToUbIso(v: unknown): string | null {
  return typeof v === 'string' ? toUbIso(v.replace(/^\$D/, '')) : null;
}

/**
 * /schedule-ийн flight дэх кино бүр:
 *   { title, runtimeMinutes, showtimes: [{ cinemaId, cinemaName, screenName, startsAt: "$D…Z" }] }
 * Салбарын нэрийг ЗӨВХӨН `showtimes[].cinemaName`-ээс авна (шүүлтүүрийн «Бүх салбар», «0001» мэт UI шошго орохгүй).
 */
export function urgooShowtimes(html: string): Showtime[] {
  const rows = nextFlightRows(html);
  const deref = (v: unknown): unknown => (typeof v === 'string' && /^\$[0-9a-f]+$/.test(v) ? rows.get(v.slice(1)) : v);
  const out = new Map<string, Showtime>();
  let nodes = 0;
  const walk = (node: unknown, depth: number) => {
    if (nodes++ > 400_000 || depth > 80) return;
    if (Array.isArray(node)) {
      for (const el of node) walk(el, depth + 1);
      return;
    }
    if (!isObj(node)) return;
    const list = deref(node.showtimes);
    const title = str(node.title);
    if (title && Array.isArray(list)) {
      const runtime = typeof node.runtimeMinutes === 'number' && node.runtimeMinutes >= 30 && node.runtimeMinutes <= 360 ? Math.round(node.runtimeMinutes) : null;
      for (const raw of list) {
        const st = deref(raw);
        if (!isObj(st)) continue;
        const startIso = rscDateToUbIso(st.startsAt);
        const branch = str(st.cinemaName);
        if (!startIso || !branch) continue;
        const hall = str(st.screenName);
        out.set(`${title}|${startIso}|${hall ?? ''}|${branch}`, { title: title.slice(0, 120), startIso, durationMin: runtime, hall, branch });
      }
    }
    for (const v of Object.values(node)) if (Array.isArray(v) || isObj(v)) walk(v, depth + 1);
  };
  for (const doc of rows.values()) walk(doc, 0);
  return [...out.values()];
}

export const URGOO: CinemaSite = {
  source: 'urgoo.mn',
  idPrefix: 'urgoo',
  label: 'Urgoo',
  base: 'https://new.urgoo.mn',
  path: '/schedule',
  brandWords: ['өргөө', 'urgoo'],
  parse: (html) => urgooShowtimes(html),
};

// ---------------------------------------------------------------------------
// www.primecineplex.mn — нүүр хуудасны SSR HTML
// ---------------------------------------------------------------------------

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const PRIME_DATE = /^(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?,?\s*(\d{1,2})\s*-\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*$/i;
/** «2D / G 0+ / 1H 56mins», «2D / PG13 13+ / 2H 38mins» — киноны мэдээллийн мөр. */
const PRIME_META = /^(?:2D|3D|4DX|IMAX|SCREENX)\b[^/]*\/.+/i;
const PRIME_DURATION = /(?:(\d+)\s*H)?\s*(?:(\d+)\s*mins?)?\s*$/i;
/** «Zaisan - ЗАЙСАН» — Латин нэр, зураас, Кирилл нэр. */
const PRIME_BRANCH = /^[A-Za-z][A-Za-z ]{2,24}\s-\s[А-ЯӨҮЁа-яөүё ]{3,24}$/;
const PRIME_CODES = 'G|AT|P|VIP|PC|4DX|R';
const PRIME_TIME = new RegExp(`^([01]?\\d|2[0-3]):([0-5]\\d)(?:\\s+(?:${PRIME_CODES}))?$`);
const PRIME_CODE_ONLY = new RegExp(`^(?:${PRIME_CODES})$`);
/** Тайлбар: «G: General», «AT: Atmos» … — цагийн жагсаалт энд дуусна. */
const PRIME_LEGEND = /^(?:[A-Z]{1,3}|4DX)\s*:\s*[A-Za-zА-Яа-я]/;

/** Идэвхтэй (сонгогдсон) өдрийн табын бичвэр, жижиг үсгээр: class-д active / selected / current эсвэл aria-selected. */
export function primeActiveTab(html: string): string | null {
  const m = /<[a-z0-9]+\b[^>]*(?:class\s*=\s*["'][^"']*\b(?:active|selected|current)\b[^"']*["']|aria-selected\s*=\s*["']true["'])[^>]*>(?:\s*<[^>]+>)*\s*((?:mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?,?\s*\d{1,2}\s*-\s*[a-z]{3,9})/i.exec(html);
  return m ? m[1].replace(/\s+/g, ' ').trim().toLowerCase() : null;
}

/** «28 - Nov» → YYYY-MM-DD: одоогийн (УБ) огноонд хамгийн ойр жил. */
function primeDate(day: number, month: number, nowMs: number): string {
  const y = +ubDateStr(nowMs).slice(0, 4);
  let best = '';
  let gap = Infinity;
  for (const year of [y - 1, y, y + 1]) {
    const iso = `${year}-${pad(month + 1)}-${pad(day)}`;
    const d = Math.abs(Date.parse(`${iso}T12:00:00+08:00`) - nowMs);
    if (d < gap) [best, gap] = [iso, d];
  }
  return best;
}

/**
 * Prime Cineplex-ийн нүүр хуудасны баталгаажсан бүтэц (тагуудыг мөр болгон задалсны дараа):
 *   «Өдөр сонгох | Choose a day:» · «Sat, 28 - Nov» · «Sun, 29 - Nov» (өдрийн табууд) · киноны нэр ·
 *   «2D / G 0+ / 1H 56mins» · «Zaisan - ЗАЙСАН» · 11:20 · G · 13:40 · VIP … · «G: General» (тайлбар)
 * Киноны жагсаалт нь идэвхтэй табын өдрийнх (таниагүй бол эхний таб). Огноогүй бол өнөөдрийнх.
 */
export function primeShowtimes(html: string, nowMs: number): Showtime[] {
  const lines = textOf(html).split('\n').map((l) => l.trim()).filter(Boolean);
  const out = new Map<string, Showtime>();
  let date = ubDateStr(nowMs);
  let movie: { title: string; duration: number | null } | null = null;
  let branch: string | null = null;
  let prev: string | null = null;

  const toDate = (line: string) => {
    const d = PRIME_DATE.exec(line)!;
    return primeDate(+d[1], MONTHS.indexOf(d[2].toLowerCase()), nowMs);
  };
  const active = primeActiveTab(html);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (PRIME_DATE.test(line)) {
      // Дараалсан огнооны мөрүүд = «Өдөр сонгох» табууд (киноны жагсаалтын ӨМНӨ). Жагсаалт нь идэвхтэй
      // табынх; идэвхтэйг нь таниагүй бол эхний таб (өнөөдөр). Ганц огноо бол тухайн өдрийн хэсгийн гарчиг.
      const tabs = [line];
      while (i + 1 < lines.length && PRIME_DATE.test(lines[i + 1])) tabs.push(lines[++i]);
      const chosen = tabs.find((t) => active !== null && t.toLowerCase() === active) ?? tabs[0];
      date = toDate(chosen);
      branch = null;
      continue;
    }
    if (PRIME_META.test(line)) {
      const m = PRIME_DURATION.exec(line);
      const total = m ? +(m[1] ?? 0) * 60 + +(m[2] ?? 0) : 0;
      movie = prev ? { title: prev.slice(0, 120), duration: total >= 30 && total <= 360 ? total : null } : null;
      branch = null;
      prev = null;
      continue;
    }
    if (PRIME_LEGEND.test(line)) {
      branch = null; // «G: General» — дараагийн салбар / кино хүртэл цаг авахгүй
      continue;
    }
    if (PRIME_BRANCH.test(line)) {
      branch = line;
      continue;
    }
    const t = PRIME_TIME.exec(line);
    if (t) {
      if (movie && branch) {
        const startIso = `${date}T${pad(t[1])}:${t[2]}:00+08:00`;
        out.set(`${movie.title}|${startIso}|${branch}`, { title: movie.title, startIso, durationMin: movie.duration, hall: null, branch });
      }
      continue;
    }
    if (PRIME_CODE_ONLY.test(line)) continue;
    if (line.length >= 2 && line.length <= 120) prev = line;
  }
  return [...out.values()];
}

/**
 * Нүүр хуудсанд маргаашийн үзвэр байхгүй бол маргаашийн огноо (YYYY-MM-DD) орсон ижил хостын нийтийн GET
 * холбоосыг хайна. Байхгүй бол null — тэгвэл зөвхөн хуудсанд байгаа өдрүүд орно.
 */
export function primeTomorrowUrl(html: string, nowMs: number, parsed: Showtime[], base = PRIME.base): string | null {
  const tomorrow = ubDateStr(nowMs + 86_400_000);
  if (parsed.some((s) => s.startIso.startsWith(tomorrow))) return null;
  const variants = [tomorrow, tomorrow.replace(/-/g, '/'), tomorrow.replace(/-/g, '')];
  for (const m of html.matchAll(/href=["']([^"'#]+)["']/gi)) {
    const href = decode(m[1]);
    if (!variants.some((v) => href.includes(v))) continue;
    try {
      const u = new URL(href, `${base}/`);
      if (u.origin === new URL(base).origin && !PRIVATE_PATH.test(u.pathname + u.search)) return u.toString();
    } catch {
      /* буруу URL */
    }
  }
  return null;
}

export const PRIME: CinemaSite = {
  source: 'primecineplex.mn',
  idPrefix: 'prime',
  label: 'Prime',
  base: 'https://www.primecineplex.mn',
  path: '/',
  brandWords: ['prime cineplex', 'прайм'],
  parse: primeShowtimes,
  nextUrl: (html, nowMs, parsed) => primeTomorrowUrl(html, nowMs, parsed),
};

// ---------------------------------------------------------------------------
// Салбар → радарын цэг, тарах давалгаа
// ---------------------------------------------------------------------------

const hasBrand = (site: CinemaSite, s: string) => {
  const text = normalizeVenueText(s);
  return site.brandWords.some((w) => text.includes(normalizeVenueText(w)));
};

/** Лавлахад байгаа тухайн сүлжээний салбар эсэх (кино театр ангилалтай, нэр / alias-д сүлжээний нэр орсон). */
const isSiteVenue = (site: CinemaSite, v: Venue) => v.category === 'cinema' && [v.name, ...v.aliases].some((a) => hasBrand(site, a));

/** Салбарын нэр → лавлах дахь тухайн сүлжээний салбар. Лавлахад байхгүй бол null (координат таахгүй). */
export function siteVenue(site: CinemaSite, branch: string | null): Venue | null {
  if (!branch) return null;
  for (const text of [branch, `${site.brandWords[0]} ${branch}`]) {
    const v = matchVenue(text);
    if (v && isSiteVenue(site, v)) return v;
  }
  return null;
}

/** external_id-д орох тогтвортой түлхүүр — салбарын лавлах дахь нэрээс. */
export const venueKey = (venue: Venue) => venue.name.toLowerCase().replace(/[^a-zа-яёөү0-9]+/g, '-').replace(/^-|-$/g, '');

export interface SiteResult extends WaveResult {
  /** Улаанбаатараас гадуурх салбарууд (Эрдэнэт, Дархан …) — алгассан. */
  outsideBranches: string[];
  /** Үзвэрт гарсан бүх салбарын нэр. */
  branches: string[];
}

/**
 * Сүлжээний үзвэрүүдээс радарын мөрүүд. Орон нутгийн салбарыг хасна; лавлахад байхгүй УБ-ын салбарыг
 * радарт оруулахгүй — `unmappedBranches`-д («Байршил шалгах») мэдээлнэ.
 */
export function buildSiteWaves(site: CinemaSite, showtimes: Showtime[], nowMs: number): SiteResult {
  const branches = [...new Set(showtimes.map((s) => s.branch?.trim()).filter((b): b is string => !!b))];
  const outside = branches.filter((b) => provinceInVenue(b) !== null);
  const inUb = showtimes.filter((s) => !s.branch || !outside.includes(s.branch.trim()));
  const waves = buildCinemaWaves(inUb, nowMs, {
    idPrefix: site.idPrefix,
    ticketUrl: `${site.base}/`,
    resolve: (branch) => {
      const venue = siteVenue(site, branch);
      return venue ? { venue, key: venueKey(venue) } : null;
    },
  });
  // Өнөөдөр / маргаашийн цонхноос гадуурх үзвэрийн танигдаагүй салбарыг ч мэдээлнэ.
  const unmapped = branches.filter((b) => !outside.includes(b) && !siteVenue(site, b));
  return { ...waves, unmappedBranches: unmapped, outsideBranches: outside, branches };
}

export function formatSiteDiagnostic(
  d: { label: string; siteType: string; probes: Probe[]; branches: string[]; keys: string[]; snippetFrom: string; snippet: string; flightSnippet?: string },
  limit = 3500,
): string {
  const short = (u: string) => u.replace(/^https?:\/\//, '');
  const lines = [
    `[${d.label} оношилгоо]`,
    `Сайтын төрөл: ${d.siteType}`,
    ...d.probes.map((p) => `GET ${short(p.url)} → ${p.status}${p.contentType ? ` | ${p.contentType.split(';')[0]}` : ''}${p.bytes !== undefined ? ` | ${p.bytes} тэмдэгт` : ''}${p.showtimes !== undefined ? ` | үзвэр: ${p.showtimes}` : ''}`),
    `Салбарууд: ${d.branches.join(' ; ').slice(0, 400) || 'олдсонгүй'}`,
    `Өгөгдлийн түлхүүрүүд: ${d.keys.join(' ; ').slice(0, 600) || 'олдсонгүй'}`,
    `Хэсэг (${short(d.snippetFrom)}):`,
    d.snippet,
    ...(d.flightSnippet ? ['RSC (__next_f):', d.flightSnippet] : []),
  ];
  return lines.join('\n').slice(0, limit);
}
