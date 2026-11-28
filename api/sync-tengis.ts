/**
 * /api/sync-tengis — tengis.mn-ийн НИЙТИЙН цагийн хуваариас Тэнгис кино театрын «тарах давалгаа»-г
 * `ubzamch_events`-д (source = 'tengis.mn') бичнэ.
 *
 * Ёс зүй: robots.txt-ийг дагана; зөвхөн GET; нэг синкт дээд тал нь 6 хүсэлт; нэвтрэлт, захиалга,
 * суудал, төлбөртэй холбоотой замд хэзээ ч хүрэхгүй.
 * Эрх ба бичилт: api/_sync.ts (cron secret эсвэл админ PIN; зөвхөн tengis.mn-ийн хуучирсан мөр нуугдана).
 */
import { UA, guard, saveSync, type Req, type Res } from './_sync.js';
import {
  PRIVATE_PATH,
  buildWaves,
  detectSiteType,
  discoverScheduleUrls,
  formatTengisDiagnostic,
  robotsAllows,
  scheduleSnippet,
  showtimesFromPage,
  type Showtime,
  type TengisProbe,
} from './_tengis.js';

const BASE = 'https://tengis.mn';
const MAX_REQUESTS = 6;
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
    let page: Page;
    try {
      const r = await fetch(url, {
        headers: { 'User-Agent': UA, Accept: 'text/html,application/json;q=0.9,*/*;q=0.8', 'Accept-Language': 'mn-MN,mn;q=0.9,en;q=0.6' },
        redirect: 'follow',
        signal: AbortSignal.timeout(9000),
      });
      const text = r.ok ? (await r.text()).slice(0, MAX_BODY) : '';
      page = { url, status: r.status, text, contentType: r.headers.get('content-type') ?? '' };
    } catch (err) {
      page = { url, status: err instanceof Error ? err.name : 'алдаа', text: '', contentType: '' };
    }
    return page;
  };

  let fatal: string | null = null;
  const all = new Map<string, Showtime>();
  const collect = (page: Page): number => {
    const found = page.status === 200 ? showtimesFromPage(page.text, page.contentType, now) : [];
    for (const s of found) all.set(`${s.title}|${s.startIso}|${s.hall ?? ''}|${s.branch ?? ''}`, s);
    probes.push({ url: page.url, status: page.status, contentType: page.contentType || undefined, bytes: page.text.length || undefined, showtimes: page.status === 200 ? found.length : undefined });
    pages.push(page);
    return found.length;
  };

  let discovered: string[] = [];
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
      // 2) Нүүр хуудас
      home = await get(`${BASE}/`);
      if (home.status !== 200) {
        probes.push({ url: home.url, status: home.status });
        fatal = `tengis.mn нүүр хуудас HTTP ${home.status} буцаалаа`;
      } else {
        let found = collect(home);
        // 3) Хуваарь / нийтийн API байж болох хуудсууд — үзвэр олдтол, хүсэлтийн хязгаарт багтаан.
        discovered = discoverScheduleUrls(home.text, `${BASE}/`).filter(allowed);
        for (const url of discovered) {
          if (found > 0 || requests >= MAX_REQUESTS) break;
          found += collect(await get(url));
        }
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
      discovered,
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
    notes.push(`Кинонууд (${titles.length}): ${titles.slice(0, 8).join(', ')}${titles.length > 8 ? '…' : ''}`);
    if (waves.unmappedBranches.length) notes.push(`Байршил шалгах (${waves.unmappedBranches.length}): ${waves.unmappedBranches.slice(0, 10).join(', ')}`);
  }
  const logText = [[fatal, ...notes].filter(Boolean).join(' | '), diagnostic].filter(Boolean).join('\n') || null;

  try {
    // Зөвхөн эрүүл, давалгаатай синкийн дараа tengis.mn-ийн хуучирсан мөрүүд нуугдана.
    const saved = await saveSync('tengis.mn', rows, pages.filter((p) => p.status === 200).length, logText, !fatal && rows.length > 0);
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
        ? `Дууслаа: ${waves.stats.inWindow} үзвэрээс ${rows.length} тарах давалгаа хадгаллаа (өдрийн ганц танхимын ${waves.stats.droppedDaytime}-г хассан${saved.deactivated ? `, ${saved.deactivated} хуучирсан мөр нуусан` : ''})`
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
