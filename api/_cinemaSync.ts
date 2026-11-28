/**
 * Кино театрын сүлжээний сайтын синкийн нийтлэг handler (urgoo.mn, primecineplex.mn).
 *
 * Дараалал: robots.txt → заавал унших хуудсууд → (үзвэр олдоогүй бол) нүүр хуудас, SPA бол 1–2 үндсэн
 * JS chunk, ижил хостын хуваарь / кино / салбарын нийтийн хуудас эсвэл GET API. Хүсэлтийн тоо
 * `site.maxRequests`-ээс хэтрэхгүй; үзвэр олдмогц нэмэлт хуудас уншихгүй.
 * Үзвэрийн эх сурвалж (дарааллаар): JSON хариу → `__NEXT_DATA__` / суулгасан JSON / App Router-ийн
 * `__next_f` flight → SSR хуудасны текст.
 * Ёс зүй: robots.txt-ийг дагана; зөвхөн GET; нэвтрэлт, захиалга, суудал, төлбөр, сагс, профайлын замд хүрэхгүй.
 * Эрх ба бичилт: api/_sync.ts (cron secret эсвэл админ PIN; зөвхөн тухайн эх сурвалжийн хуучирсан мөр нуугдана).
 */
import { UA, guard, saveSync, type Req, type Res } from './_sync.js';
import { DEEP, PRIVATE_PATH, dataKeys, detectSiteType, nextFlightText, pageJson, robotsAllows, scheduleSnippet, showtimesFromJson, showtimesFromScheduleText, textOf, type Probe } from './_cinemaRead.js';
import { ubDateStr, type Showtime } from './_cinemaWaves.js';
import { apiHints, branchesFromJson, branchesFromText, buildSiteWaves, discoverUrls, formatSiteDiagnostic, isBranchLine, mainScripts, type CinemaSite, type SiteBranch } from './_cinemaSite.js';

const MAX_BODY = 2_500_000;

interface Page {
  url: string;
  status: number | string;
  text: string;
  contentType: string;
}

/** Flight урсгалаас цаг ("19:30") эсвэл «цаг / мин» орсон хэсгийн орчмыг оношилгоонд авна. */
function flightSnippet(html: string, max: number): string {
  const flight = nextFlightText(html);
  if (!flight) return '';
  const at = flight.search(/"(?:[01]\d|2[0-3]):[0-5]\d(?::00)?"|\d{4}-\d{2}-\d{2}T\d{2}:\d{2}|\d\s*цаг\s*\d/);
  const start = Math.max(0, (at >= 0 ? at : 0) - 200);
  return flight.slice(start, start + max).replace(/\n/g, ' ⏎ ');
}

export function cinemaSyncHandler(site: CinemaSite) {
  return async function handler(req: Req, res: Res): Promise<void> {
    if (!(await guard(req, res))) return;

    const now = Date.now();
    const today = ubDateStr(now);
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
          signal: AbortSignal.timeout(Math.floor(52_000 / site.maxRequests)),
        });
        const text = r.ok ? (await r.text()).slice(0, MAX_BODY) : '';
        return { url, status: r.status, text, contentType: r.headers.get('content-type') ?? '' };
      } catch (err) {
        return { url, status: err instanceof Error ? err.name : 'алдаа', text: '', contentType: '' };
      }
    };

    let fatal: string | null = null;
    const all = new Map<string, Showtime>();
    const branches = new Map<string, SiteBranch>();
    const textBranches = new Set<string>();
    const keys = new Set<string>();
    const sources = new Set<string>();
    let assumedToday = false;

    /** Хуудаснаас үзвэр болон салбарын нэрсийг цуглуулна. */
    const collect = (page: Page): number => {
      let found: Showtime[] = [];
      if (page.status === 200) {
        const body = page.text.trim();
        let docs: unknown[] = [];
        let isJson = false;
        if (/json/i.test(page.contentType) || /^[[{]/.test(body)) {
          try {
            docs = [JSON.parse(body)];
            isJson = true;
          } catch {
            /* JSON биш */
          }
        }
        if (!isJson) {
          docs = pageJson(page.text);
          for (const b of branchesFromText(page.text, site)) textBranches.add(b);
        }
        // Огноо нь тодорхой өгөгдлөөс л — огноогүй цагийг JSON-оос таамаглахгүй.
        found = docs.flatMap((j) => showtimesFromJson(j, null, DEEP));
        if (found.length > 0) sources.add(isJson ? 'JSON API' : 'хуудсанд суулгасан өгөгдөл');
        for (const j of docs) for (const b of branchesFromJson(j, site, DEEP)) if (!branches.has(b.name) || b.lat !== null) branches.set(b.name, b);
        for (const k of dataKeys(docs)) keys.add(k);
        if (found.length === 0 && !isJson) {
          const fromText = showtimesFromScheduleText(page.text, (line) => isBranchLine(site, line), today);
          found = fromText.showtimes;
          if (found.length > 0) sources.add('хуудасны текст');
          assumedToday ||= fromText.assumedToday;
        }
      }
      for (const s of found) all.set(`${s.title}|${s.startIso}|${s.hall ?? ''}|${s.branch ?? ''}`, s);
      probes.push({ url: page.url, status: page.status, contentType: page.contentType || undefined, bytes: page.text.length || undefined, showtimes: page.status === 200 ? found.length : undefined });
      pages.push(page);
      return found.length;
    };

    let candidates: string[] = [];
    const apis = new Set<string>();
    try {
      // 1) robots.txt
      const robotsPage = await get(`${site.base}/robots.txt`);
      const robots = robotsPage.status === 200 && !/<html/i.test(robotsPage.text) ? robotsPage.text : '';
      const allowed = (url: string) => {
        const u = new URL(url);
        return !PRIVATE_PATH.test(u.pathname + u.search) && robotsAllows(robots, u.pathname);
      };
      const startUrls = site.startPaths.map((p) => `${site.base}${p}`).filter(allowed);

      if (startUrls.length === 0) {
        fatal = `${host}-ийн robots.txt автомат уншилтыг хориглосон байна`;
      } else {
        // 2) Заавал унших хуудсууд (хуваарь, салбарууд)
        let found = 0;
        for (const url of startUrls) found += collect(await get(url));
        const loaded = () => pages.filter((p) => p.status === 200);
        if (loaded().length === 0) {
          fatal = `${host} HTTP ${pages[0]?.status ?? '—'} буцаалаа`;
        } else if (found === 0) {
          // 3) Нүүр хуудас (хараахан уншаагүй бол)
          const homeUrl = `${site.base}/`;
          if (!pages.some((p) => p.url === homeUrl) && allowed(homeUrl) && requests < site.maxRequests) found += collect(await get(homeUrl));
          const scan = () => {
            for (const p of loaded()) {
              for (const a of apiHints(p.text)) apis.add(a);
              for (const u of discoverUrls(p.text, homeUrl).filter(allowed)) if (!candidates.includes(u) && !pages.some((x) => x.url === u)) candidates.push(u);
            }
          };
          scan();

          // 4) HTML-д агуулгагүй SPA бол 1–2 үндсэн JS chunk-аас нийтийн GET endpoint хайна.
          const shell = loaded().find((p) => /html/i.test(p.contentType) || /<html/i.test(p.text));
          if (found === 0 && shell && textOf(shell.text).length < 400) {
            for (const src of mainScripts(shell.text, homeUrl, site.hostSuffix)) {
              if (requests >= site.maxRequests - 1) break;
              const js = await get(src);
              probes.push({ url: js.url, status: js.status, bytes: js.text.length || undefined });
              for (const a of apiHints(js.text)) apis.add(a);
              for (const u of discoverUrls(js.text, homeUrl).filter(allowed)) if (!candidates.includes(u)) candidates.push(u);
            }
          }

          // 5) Хуваарь / кино / салбарын нийтийн хуудас, API — үзвэр олдтол, хүсэлтийн хязгаарт багтаан.
          for (const url of candidates) {
            if (found > 0 || requests >= site.maxRequests) break;
            found += collect(await get(url));
          }
        }
        if (apis.size === 0) for (const p of pages) for (const a of apiHints(p.text)) apis.add(a);
      }
    } catch (err) {
      fatal = `Татах үед алдаа: ${err instanceof Error ? `${err.name} ${err.message}` : String(err)}`;
    }

    const showtimes = [...all.values()];
    const branchList = [...branches.values()];
    for (const name of textBranches) if (!branches.has(name)) branchList.push({ name, lat: null, lng: null });
    const waves = buildSiteWaves(site, showtimes, branchList, now);
    if (!fatal && showtimes.length === 0) fatal = `${host}-ээс киноны цагийн хуваарь задалж чадсангүй`;

    // Үзвэр задлагдаагүй эсвэл салбарын байршил баталгаажаагүй бол нэг удаагийн оношилгоо.
    let diagnostic: string | null = null;
    const loaded = pages.filter((p) => p.status === 200);
    if (loaded.length > 0 && (showtimes.length === 0 || waves.review.length > 0)) {
      const hasTime = (p: Page) => Number(/(?:1\d|2[0-3]):[0-5]\d/.test(p.text));
      const preferred = site.diagPath ? loaded.find((p) => p.url === `${site.base}${site.diagPath}`) : undefined;
      const best = preferred ?? [...loaded].sort((a, b) => Number(/json/i.test(b.contentType)) - Number(/json/i.test(a.contentType)) || hasTime(b) - hasTime(a))[0];
      const flight = flightSnippet(best.text, 700);
      diagnostic = formatSiteDiagnostic({
        label: site.label,
        siteType: detectSiteType(loaded[0].text),
        probes,
        candidates,
        apis: [...apis],
        branches: branchList.map((b) => (b.lat !== null ? `${b.name} (${b.lat}, ${b.lng})` : b.name)),
        keys: [...keys],
        snippetFrom: best.url,
        snippet: scheduleSnippet(best.text, best.contentType, flight ? 700 : 1200),
        flightSnippet: flight || undefined,
      });
    }

    const rows = fatal ? [] : waves.rows;
    const notes: string[] = [];
    if (!fatal) {
      if (rows.length === 0) {
        notes.push(
          waves.review.length > 0
            ? `Радарт оруулаагүй: ${waves.stats.inWindow} үзвэр уншсан ч салбарын байршил лавлахад баталгаажаагүй`
            : `Радарт орох давалгаа алга (өнөөдөр / маргаашийн ${waves.stats.inWindow} үзвэр)`,
        );
      }
      notes.push(`Эх сурвалж: ${[...sources].join(', ')}${assumedToday ? ' (хуудсанд огноо байгаагүй тул өнөөдрийнх гэж үзэв)' : ''}`);
      const titles = [...new Set(showtimes.map((s) => s.title))];
      notes.push(`Кинонууд (${titles.length}): ${titles.slice(0, 12).join(', ')}${titles.length > 12 ? '…' : ''}`);
      if (waves.outsideBranches.length) notes.push(`Орон нутгийн салбар алгассан (${waves.outsideBranches.length}): ${waves.outsideBranches.slice(0, 10).join(', ')}`);
    }
    if (waves.coordNotes.length) notes.push(`Координат зөрүүтэй (${waves.coordNotes.length}): ${waves.coordNotes.join(' ; ')}`);
    if (waves.review.length) notes.push(`Байршил шалгах (${waves.review.length}): ${waves.review.slice(0, 15).join(' ; ')}`);
    const detail = [[fatal, ...notes].filter(Boolean).join(' | '), diagnostic].filter(Boolean).join('\n') || null;

    try {
      // Зөвхөн эрүүл, давалгаатай синкийн дараа тухайн эх сурвалжийн хуучирсан мөрүүд нуугдана.
      const saved = await saveSync(site.source, rows, loaded.length, detail, !fatal && rows.length > 0);
      // Давалгаагүй (салбар баталгаажаагүй г.м.) синкийг лог «error» гэж тэмдэглэдэг ч энэ нь татах алдаа биш.
      const ok = !fatal && (rows.length === 0 || saved.status !== 'error');
      const perVenue = Object.entries(waves.stats.perVenue).map(([name, n]) => `${name}: ${n}`).join(', ');
      res.status(200).json({
        ok,
        status: saved.status,
        upserted: saved.upserted,
        deactivated: saved.deactivated,
        requests,
        showtimes: showtimes.length,
        unmapped: waves.review,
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
