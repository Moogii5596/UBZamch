/**
 * tengis.mn-ийн киноны хуудсыг унших цэвэр функцүүд. Тарах давалгааны хөдөлгүүр нь `_cinemaWaves.ts`-д,
 * эелдэг унших нийтлэг туслахууд нь `_cinemaRead.ts`-д (urgoo.mn-тэй хуваалцана).
 *
 * Хуваарийг /film/{slug} хуудасны баталгаажсан бүтцээс (салбар → огноо → цагууд) уншина;
 * салбар бүр (Тэнгис 1, Тэнгис Гэгээнтэн) тусдаа давалгаатай — радарт тус тусдаа лугшина.
 * Сүлжээний дуудлага энд байхгүй.
 */
import { buildCinemaWaves, groupWaves as groupCinemaWaves, pad, type Showtime, type Wave, type WaveResult } from './_cinemaWaves.js';
import { PRIVATE_PATH, decode, embeddedJson, showtimesFromJson, textOf, type Probe } from './_cinemaRead.js';
import { matchVenue, normalizeVenueText, type Venue } from './_venues.js';

export { CROWD_PER_HALL, DEFAULT_MOVIE_MIN, EXIT_BUFFER_MIN, WAVE_WINDOW_MIN, exitTimeMs, isEveningExit, waveTitle, type Showtime, type Wave, type WaveResult } from './_cinemaWaves.js';
export { PRIVATE_PATH, detectSiteType, embeddedJson, robotsAllows, scheduleSnippet, showtimesFromJson } from './_cinemaRead.js';
export type TengisProbe = Probe;

export const TENGIS_VENUE = 'Тэнгис кино театр';
/** Радарт цэгтэй салбарууд ба external_id-д орох тогтвортой түлхүүр. */
const BRANCH_KEY: Record<string, string> = { [TENGIS_VENUE]: 'main', 'Тэнгис Гэгээнтэн': 'gegeenten' };

// ---------------------------------------------------------------------------
// HTML → үзвэрүүд
// ---------------------------------------------------------------------------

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
// Салбар → радарын цэг, тарах давалгаа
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
export const groupWaves = (showtimes: Showtime[], venue: string = TENGIS_VENUE): Wave[] => groupCinemaWaves(showtimes, venue);

/** Тэнгисийн үзвэрүүдээс радарын мөрүүд (нийтлэг хөдөлгүүрээр, салбар тус бүрээр). */
export function buildWaves(showtimes: Showtime[], nowMs: number): WaveResult {
  return buildCinemaWaves(showtimes, nowMs, {
    idPrefix: 'tengis',
    ticketUrl: 'https://tengis.mn/',
    resolve: (branch) => {
      const venue = branchVenue(branch);
      return venue ? { venue, key: BRANCH_KEY[venue.name] } : null;
    },
  });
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
