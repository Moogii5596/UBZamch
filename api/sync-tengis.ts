/**
 * /api/sync-tengis — tengis.mn-ийн НИЙТИЙН киноны хуудаснаас салбар тус бүрийн «тарах давалгаа»-г
 * `ubzamch_events`-д (source = 'tengis.mn') бичнэ.
 *
 * Дараалал: robots.txt → нүүр хуудас (`__NEXT_DATA__`-д хуваарь бүрэн байвал энд дуусна) →
 * үгүй бол нүүр хуудаснаас олдсон /film/{slug} хуудсууд (дээд тал нь 25, зэрэг 5-аас илүүгүй).
 * Ёс зүй: robots.txt-ийг дагана; зөвхөн GET; нэвтрэлт, захиалга, суудал, төлбөрийн замд хэзээ ч хүрэхгүй.
 * Эрх ба бичилт: api/_sync.ts (cron secret эсвэл админ PIN; зөвхөн tengis.mn-ийн хуучирсан мөр нуугдана).
 */
import { UA, guard, saveSync, type Req, type Res } from './_sync.js';
import {
  PRIVATE_PATH,
  buildWaves,
  detectSiteType,
  filmUrlsFromHome,
  formatTengisDiagnostic,
  robotsAllows,
  scheduleSnippet,
  showtimesFromFilmPage,
  showtimesFromNextData,
  type Showtime,
  type TengisProbe,
} from './_tengis.js';

const BASE = 'https://tengis.mn';
export const MAX_FILM_PAGES = 25;
const CONCURRENCY = 5;
const MAX_BODY = 1_500_000;

interface Page {
  url: string;
  status: number | string;
  text: string;
  contentType: string;
}

export default async function handler(req: Req, res: Res): Promise<void> {
  if (!(await guard(req, res))) return;

  const now = Date.now();
  let requests = 0;
  const probes: TengisProbe[] = [];
  const pages: Page[] = [];

  const get = async (url: string): Promise<Page> => {
    requests++;
    try {
      const r = await fetch(url, {
        headers: { 'User-Agent': UA, Accept: 'text/html,application/json;q=0.9,*/*;q=0.8', 'Accept-Language': 'mn-MN,mn;q=0.9,en;q=0.6' },
        redirect: 'follow',
        signal: AbortSignal.timeout(8000),
      });
      const text = r.ok ? (await r.text()).slice(0, MAX_BODY) : '';
      return { url, status: r.status, text, contentType: r.headers.get('content-type') ?? '' };
    } catch (err) {
      return { url, status: err instanceof Error ? err.name : 'алдаа', text: '', contentType: '' };
    }
  };

  let fatal: string | null = null;
  const all = new Map<string, Showtime>();
  const collect = (page: Page, found: Showtime[]): number => {
    for (const s of found) all.set(`${s.title}|${s.startIso}|${s.hall ?? ''}|${s.branch ?? ''}`, s);
    probes.push({ url: page.url, status: page.status, contentType: page.contentType || undefined, bytes: page.text.length || undefined, showtimes: page.status === 200 ? found.length : undefined });
    pages.push(page);
    return found.length;
  };

  let filmUrls: string[] = [];
  let filmsTotal = 0;
  let failedPages = 0;
  let source = '';
  let home: Page | null = null;
  try {
    // 1) robots.txt
    const robotsPage = await get(`${BASE}/robots.txt`);
    const robots = robotsPage.status === 200 && !/<html/i.test(robotsPage.text) ? robotsPage.text : '';
    const allowed = (url: string) => {
      const u = new URL(url);
      return !PRIVATE_PATH.test(u.pathname) && robotsAllows(robots, u.pathname);
    };

    if (!allowed(`${BASE}/`)) {
      fatal = 'tengis.mn-ийн robots.txt автомат уншилтыг хориглосон байна';
    } else {
      // 2) Нүүр хуудас: __NEXT_DATA__-д салбар + огноо + цаг цэвэр байвал ганц хүсэлтээр дуусна.
      home = await get(`${BASE}/`);
      if (home.status !== 200) {
        probes.push({ url: home.url, status: home.status });
        fatal = `tengis.mn нүүр хуудас HTTP ${home.status} буцаалаа`;
      } else if (collect(home, showtimesFromNextData(home.text)) > 0) {
        source = 'нүүр хуудасны __NEXT_DATA__';
      } else {
        // 3) Киноны хуудсууд — цөөн зэрэгцээ хүсэлтээр.
        const found = filmUrlsFromHome(home.text, `${BASE}/`).filter(allowed);
        filmsTotal = found.length;
        filmUrls = found.slice(0, MAX_FILM_PAGES);
        source = 'киноны хуудсууд';
        const queue = [...filmUrls];
        const worker = async () => {
          for (let url = queue.shift(); url; url = queue.shift()) {
            const page = await get(url);
            if (page.status !== 200) failedPages++;
            const fromJson = page.status === 200 ? showtimesFromNextData(page.text) : [];
            collect(page, fromJson.length > 0 || page.status !== 200 ? fromJson : showtimesFromFilmPage(page.text));
          }
        };
        await Promise.all(Array.from({ length: CONCURRENCY }, worker));
      }
    }
  } catch (err) {
    fatal = `Татах үед алдаа: ${err instanceof Error ? `${err.name} ${err.message}` : String(err)}`;
  }

  const showtimes = [...all.values()];
  const waves = buildWaves(showtimes, now);
  let diagnostic: string | null = null;

  if (!fatal && showtimes.length === 0) {
    fatal = 'tengis.mn-ээс киноны цагийн хуваарь задалж чадсангүй';
    // Хуваарьтай байх магадлал хамгийн өндөр хуудсын хэсгийг харуулна.
    const best = [...pages].filter((p) => p.status === 200).sort((a, b) => Number(/(?:1\d|2[0-3]):[0-5]\d/.test(b.text)) - Number(/(?:1\d|2[0-3]):[0-5]\d/.test(a.text)) || pages.indexOf(b) - pages.indexOf(a))[0];
    diagnostic = formatTengisDiagnostic({
      siteType: home ? detectSiteType(home.text) : 'тодорхойгүй',
      probes,
      discovered: filmUrls,
      scripts: home ? [...home.text.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["']/gi)].map((m) => m[1]) : [],
      snippetFrom: best?.url ?? `${BASE}/`,
      snippet: best ? scheduleSnippet(best.text, best.contentType) : '(хариу алга)',
    });
  }

  const rows = fatal ? [] : waves.rows;
  const notes: string[] = [];
  if (!fatal) {
    if (rows.length === 0) notes.push(`Радарт орох давалгаа алга (өнөөдөр / маргаашийн ${waves.stats.inWindow} үзвэр — бүгд өдрийн ганц танхимынх)`);
    const titles = [...new Set(showtimes.map((s) => s.title))];
    notes.push(`Эх сурвалж: ${source}`);
    notes.push(`Кинонууд (${titles.length}): ${titles.slice(0, 12).join(', ')}${titles.length > 12 ? '…' : ''}`);
    if (filmsTotal > filmUrls.length) notes.push(`${filmsTotal} киноны хуудаснаас эхний ${filmUrls.length}-г уншлаа`);
    if (failedPages) notes.push(`${failedPages} киноны хуудас нээгдсэнгүй — хуучин мөрийг нуулгүй үлдээлээ`);
    if (waves.unmappedBranches.length) notes.push(`Байршил шалгах (${waves.unmappedBranches.length}): ${waves.unmappedBranches.slice(0, 10).join(', ')}`);
  }
  const logText = [[fatal, ...notes].filter(Boolean).join(' | '), diagnostic].filter(Boolean).join('\n') || null;

  try {
    // Зөвхөн бүрэн (бүх хуудас нээгдсэн), давалгаатай синкийн дараа tengis.mn-ийн хуучирсан мөрүүд нуугдана.
    const saved = await saveSync('tengis.mn', rows, pages.filter((p) => p.status === 200).length, logText, !fatal && rows.length > 0 && failedPages === 0);
    const perVenue = Object.entries(waves.stats.perVenue).map(([name, n]) => `${name}: ${n}`).join(', ');
    const ok = !fatal && saved.status !== 'error';
    res.status(200).json({
      ok,
      status: saved.status,
      upserted: saved.upserted,
      deactivated: saved.deactivated,
      requests,
      showtimes: showtimes.length,
      unmapped: waves.unmappedBranches,
      summary: ok
        ? `Дууслаа: ${waves.stats.inWindow} үзвэрээс ${rows.length} тарах давалгаа хадгаллаа (${perVenue ? `${perVenue}; ` : ''}өдрийн ганц танхимын ${waves.stats.droppedDaytime}-г хассан${saved.deactivated ? `, ${saved.deactivated} хуучирсан мөр нуусан` : ''})`
        : `Амжилтгүй: ${fatal ?? 'хадгалах үед алдаа гарлаа'}`,
      error: ok ? notes.join('\n') || null : [fatal ?? 'Хадгалах үед алдаа гарлаа', diagnostic].filter(Boolean).join('\n'),
    });
  } catch (err) {
    res.status(502).json({
      ok: false,
      status: 'error',
      upserted: 0,
      requests,
      summary: 'Амжилтгүй: хадгалж чадсангүй',
      error: [`Хадгалж чадсангүй: ${err instanceof Error ? err.message : String(err)}`, fatal, diagnostic].filter(Boolean).join('\n'),
    });
  }
}
