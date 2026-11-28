/**
 * Кино театрын сүлжээний сайтын синкийн нийтлэг handler (urgoo.mn, primecineplex.mn).
 *
 * Дараалал: robots.txt → хуваарийн ганц хуудас → (сайт маргаашийн тусдаа нийтийн хуудастай бол) 1 нэмэлт.
 * Дээд тал нь 3 GET. Суудлын тоо, захиалга, төлбөр, нэвтрэлттэй холбоотой замд хэзээ ч хүрэхгүй.
 * Эрх ба бичилт: api/_sync.ts (cron secret эсвэл админ PIN; зөвхөн тухайн эх сурвалжийн хуучирсан мөр нуугдана).
 */
import { UA, guard, saveSync, type Req, type Res } from './_sync.js';
import { PRIVATE_PATH, dataKeys, detectSiteType, nextFlightJson, nextFlightText, robotsAllows, scheduleSnippet, type Probe } from './_cinemaRead.js';
import type { Showtime } from './_cinemaWaves.js';
import { buildSiteWaves, formatSiteDiagnostic, type CinemaSite } from './_cinemaSite.js';

const MAX_BODY = 3_000_000;

interface Page {
  url: string;
  status: number | string;
  text: string;
  contentType: string;
}

/** Flight урсгалаас цаг / огноо орсон хэсгийн орчмыг оношилгоонд авна. */
function flightSnippet(html: string, max: number): string {
  const flight = nextFlightText(html);
  if (!flight) return '';
  const at = flight.search(/\$D\d{4}-\d{2}-\d{2}T|\d{4}-\d{2}-\d{2}T\d{2}:\d{2}|"(?:[01]\d|2[0-3]):[0-5]\d"/);
  const start = Math.max(0, (at >= 0 ? at : 0) - 300);
  return flight.slice(start, start + max).replace(/\n/g, ' ⏎ ');
}

export function cinemaSyncHandler(site: CinemaSite) {
  return async function handler(req: Req, res: Res): Promise<void> {
    if (!(await guard(req, res))) return;

    const now = Date.now();
    const host = new URL(site.base).host;
    let requests = 0;
    const probes: Probe[] = [];
    const pages: Page[] = [];

    const get = async (url: string): Promise<Page> => {
      requests++;
      try {
        const r = await fetch(url, {
          headers: { 'User-Agent': UA, Accept: 'text/html,application/json;q=0.9,*/*;q=0.8', 'Accept-Language': 'mn-MN,mn;q=0.9,en;q=0.6' },
          redirect: 'follow',
          signal: AbortSignal.timeout(15_000),
        });
        const text = r.ok ? (await r.text()).slice(0, MAX_BODY) : '';
        return { url, status: r.status, text, contentType: r.headers.get('content-type') ?? '' };
      } catch (err) {
        return { url, status: err instanceof Error ? err.name : 'алдаа', text: '', contentType: '' };
      }
    };

    let fatal: string | null = null;
    const all = new Map<string, Showtime>();
    const collect = (page: Page): Showtime[] => {
      const found = page.status === 200 ? site.parse(page.text, now) : [];
      for (const s of found) all.set(`${s.title}|${s.startIso}|${s.hall ?? ''}|${s.branch ?? ''}`, s);
      probes.push({ url: page.url, status: page.status, contentType: page.contentType || undefined, bytes: page.text.length || undefined, showtimes: page.status === 200 ? found.length : undefined });
      pages.push(page);
      return found;
    };

    let incomplete = false;
    try {
      const robotsPage = await get(`${site.base}/robots.txt`);
      const robots = robotsPage.status === 200 && !/<html/i.test(robotsPage.text) ? robotsPage.text : '';
      const allowed = (url: string) => {
        const u = new URL(url);
        return !PRIVATE_PATH.test(u.pathname + u.search) && robotsAllows(robots, u.pathname);
      };
      const url = `${site.base}${site.path}`;
      if (!allowed(url)) {
        fatal = `${host}-ийн robots.txt автомат уншилтыг хориглосон байна`;
      } else {
        const page = await get(url);
        if (page.status !== 200) {
          probes.push({ url, status: page.status });
          fatal = `${host}${site.path} HTTP ${page.status} буцаалаа`;
        } else {
          const found = collect(page);
          const next = site.nextUrl?.(page.text, now, found) ?? null;
          if (next && allowed(next)) {
            const extra = await get(next);
            collect(extra);
            incomplete = extra.status !== 200;
          }
        }
      }
    } catch (err) {
      fatal = `Татах үед алдаа: ${err instanceof Error ? `${err.name} ${err.message}` : String(err)}`;
    }

    const showtimes = [...all.values()];
    const waves = buildSiteWaves(site, showtimes, now);
    if (!fatal && showtimes.length === 0) fatal = `${host}-ээс киноны цагийн хуваарь задалж чадсангүй`;

    // Үзвэр задлагдаагүй (сайтын бүтэц өөрчлөгдсөн) эсвэл шинэ салбар гарсан бол оношилгоо.
    let diagnostic: string | null = null;
    const main = pages.find((p) => p.status === 200);
    if (main && (showtimes.length === 0 || waves.unmappedBranches.length > 0)) {
      const flight = flightSnippet(main.text, 900);
      diagnostic = formatSiteDiagnostic({
        label: site.label,
        siteType: detectSiteType(main.text),
        probes,
        branches: waves.branches,
        keys: dataKeys(nextFlightJson(main.text)),
        snippetFrom: main.url,
        snippet: scheduleSnippet(main.text, main.contentType, flight ? 600 : 1200),
        flightSnippet: flight || undefined,
      });
    }

    const rows = fatal ? [] : waves.rows;
    const notes: string[] = [];
    if (!fatal) {
      if (rows.length === 0) notes.push(`Радарт орох давалгаа алга (өнөөдөр / маргаашийн ${waves.stats.inWindow} үзвэр)`);
      const titles = [...new Set(showtimes.map((s) => s.title))];
      notes.push(`Кинонууд (${titles.length}): ${titles.slice(0, 12).join(', ')}${titles.length > 12 ? '…' : ''}`);
      const days = [...new Set(showtimes.map((s) => s.startIso.slice(0, 10)))].sort();
      notes.push(`Өдрүүд: ${days.slice(0, 4).join(', ')}${days.length > 4 ? ` … (${days.length})` : ''}`);
      if (waves.outsideBranches.length) notes.push(`Орон нутгийн салбар алгассан (${waves.outsideBranches.length}): ${waves.outsideBranches.join(', ')}`);
      if (incomplete) notes.push('Маргаашийн хуудас нээгдсэнгүй — хуучин мөрийг нуулгүй үлдээлээ');
    }
    if (waves.unmappedBranches.length) notes.push(`Байршил шалгах (${waves.unmappedBranches.length}): ${waves.unmappedBranches.slice(0, 15).join(' ; ')}`);
    const detail = [[fatal, ...notes].filter(Boolean).join(' | '), diagnostic].filter(Boolean).join('\n') || null;

    try {
      // Зөвхөн бүрэн, давалгаатай синкийн дараа тухайн эх сурвалжийн хуучирсан мөрүүд нуугдана.
      const saved = await saveSync(site.source, rows, pages.filter((p) => p.status === 200).length, detail, !fatal && rows.length > 0 && !incomplete);
      // Давалгаагүй синкийг лог «error» гэж тэмдэглэдэг ч энэ нь татах алдаа биш.
      const ok = !fatal && (rows.length === 0 || saved.status !== 'error');
      const perVenue = Object.entries(waves.stats.perVenue).map(([name, n]) => `${name}: ${n}`).join(', ');
      res.status(200).json({
        ok,
        status: saved.status,
        upserted: saved.upserted,
        deactivated: saved.deactivated,
        requests,
        showtimes: showtimes.length,
        unmapped: waves.unmappedBranches,
        skippedOutside: waves.outsideBranches,
        summary: ok
          ? `Дууслаа: ${waves.stats.inWindow} үзвэрээс ${rows.length} тарах давалгаа хадгаллаа (${perVenue ? `${perVenue}; ` : ''}өдрийн ганц танхимын ${waves.stats.droppedDaytime}-г хассан${saved.deactivated ? `, ${saved.deactivated} хуучирсан мөр нуусан` : ''})`
          : `Амжилтгүй: ${fatal ?? 'хадгалах үед алдаа гарлаа'}`,
        error: ok ? [notes.join('\n'), diagnostic].filter(Boolean).join('\n') || null : [fatal ?? 'Хадгалах үед алдаа гарлаа', ...notes, diagnostic].filter(Boolean).join('\n'),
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
  };
}
