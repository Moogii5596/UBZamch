/**
 * /api/sync-urgoo — new.urgoo.mn (Өргөө кино театр)-ийн НИЙТИЙН хуваариас салбар тус бүрийн
 * «тарах давалгаа»-г `ubzamch_events`-д (source = 'urgoo.mn') бичнэ.
 *
 * Дараалал: robots.txt → нүүр хуудас → (SPA бол 1–2 үндсэн JS chunk) → хуваарь / кино / салбарын
 * нийтийн хуудас эсвэл GET API. Нийт дээд тал нь 8 хүсэлт, үзвэр олдмогц зогсоно.
 * Ёс зүй: robots.txt-ийг дагана; зөвхөн GET; нэвтрэлт, захиалга, суудал, төлбөр, сагс, профайлын замд хүрэхгүй.
 * Эрх ба бичилт: api/_sync.ts (cron secret эсвэл админ PIN; зөвхөн urgoo.mn-ийн хуучирсан мөр нуугдана).
 */
import { UA, guard, saveSync, type Req, type Res } from './_sync.js';
import { PRIVATE_PATH, detectSiteType, embeddedJson, robotsAllows, scheduleSnippet, showtimesFromJson, textOf, type Probe } from './_cinemaRead.js';
import type { Showtime } from './_cinemaWaves.js';
import { URGOO_BASE, apiHints, branchesFromJson, branchesFromText, buildUrgooWaves, discoverUrgooUrls, formatUrgooDiagnostic, mainScripts, type UrgooBranch } from './_urgoo.js';

export const MAX_REQUESTS = 8;
const MAX_BODY = 2_000_000;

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
  const probes: Probe[] = [];
  const pages: Page[] = [];

  const get = async (url: string): Promise<Page> => {
    requests++;
    try {
      const r = await fetch(url, {
        headers: { 'User-Agent': UA, Accept: 'text/html,application/json;q=0.9,*/*;q=0.8', 'Accept-Language': 'mn-MN,mn;q=0.9,en;q=0.6' },
        redirect: 'follow',
        signal: AbortSignal.timeout(6500),
      });
      const text = r.ok ? (await r.text()).slice(0, MAX_BODY) : '';
      return { url, status: r.status, text, contentType: r.headers.get('content-type') ?? '' };
    } catch (err) {
      return { url, status: err instanceof Error ? err.name : 'алдаа', text: '', contentType: '' };
    }
  };

  let fatal: string | null = null;
  const all = new Map<string, Showtime>();
  const branches = new Map<string, UrgooBranch>();
  const textBranches = new Set<string>();

  /** Хуудаснаас үзвэр (зөвхөн огноо нь тодорхой JSON-оос) болон салбарын нэрсийг цуглуулна. */
  const collect = (page: Page): number => {
    let found: Showtime[] = [];
    if (page.status === 200) {
      const body = page.text.trim();
      let docs: unknown[] = [];
      if (/json/i.test(page.contentType) || /^[[{]/.test(body)) {
        try {
          docs = [JSON.parse(body)];
        } catch {
          /* JSON биш */
        }
      }
      if (docs.length === 0) {
        docs = embeddedJson(page.text);
        for (const b of branchesFromText(page.text)) textBranches.add(b);
      }
      found = docs.flatMap((j) => showtimesFromJson(j, null));
      for (const j of docs) for (const b of branchesFromJson(j)) if (!branches.has(b.name) || b.lat !== null) branches.set(b.name, b);
    }
    for (const s of found) all.set(`${s.title}|${s.startIso}|${s.hall ?? ''}|${s.branch ?? ''}`, s);
    probes.push({ url: page.url, status: page.status, contentType: page.contentType || undefined, bytes: page.text.length || undefined, showtimes: page.status === 200 ? found.length : undefined });
    pages.push(page);
    return found.length;
  };

  let candidates: string[] = [];
  const apis = new Set<string>();
  let home: Page | null = null;
  try {
    // 1) robots.txt
    const robotsPage = await get(`${URGOO_BASE}/robots.txt`);
    const robots = robotsPage.status === 200 && !/<html/i.test(robotsPage.text) ? robotsPage.text : '';
    const allowed = (url: string) => {
      const u = new URL(url);
      return !PRIVATE_PATH.test(u.pathname + u.search) && robotsAllows(robots, u.pathname);
    };

    if (!allowed(`${URGOO_BASE}/`)) {
      fatal = 'new.urgoo.mn-ийн robots.txt автомат уншилтыг хориглосон байна';
    } else {
      // 2) Нүүр хуудас
      home = await get(`${URGOO_BASE}/`);
      if (home.status !== 200) {
        probes.push({ url: home.url, status: home.status });
        fatal = `new.urgoo.mn нүүр хуудас HTTP ${home.status} буцаалаа`;
      } else {
        let found = collect(home);
        for (const a of apiHints(home.text)) apis.add(a);
        candidates = discoverUrgooUrls(home.text, `${URGOO_BASE}/`).filter(allowed);

        // 3) HTML-д агуулгагүй SPA бол 1–2 үндсэн JS chunk-аас нийтийн GET endpoint хайна.
        if (found === 0 && textOf(home.text).length < 400) {
          for (const src of mainScripts(home.text, `${URGOO_BASE}/`)) {
            if (requests >= MAX_REQUESTS - 1) break;
            const js = await get(src);
            probes.push({ url: js.url, status: js.status, bytes: js.text.length || undefined });
            for (const a of apiHints(js.text)) apis.add(a);
            for (const u of discoverUrgooUrls(js.text, `${URGOO_BASE}/`).filter(allowed)) if (!candidates.includes(u)) candidates.push(u);
          }
        }

        // 4) Хуваарь / кино / салбарын нийтийн хуудас, API — үзвэр олдтол, хүсэлтийн хязгаарт багтаан.
        for (const url of candidates) {
          if (found > 0 || requests >= MAX_REQUESTS) break;
          found += collect(await get(url));
        }
      }
    }
  } catch (err) {
    fatal = `Татах үед алдаа: ${err instanceof Error ? `${err.name} ${err.message}` : String(err)}`;
  }

  const showtimes = [...all.values()];
  const branchList = [...branches.values()];
  for (const name of textBranches) if (!branches.has(name)) branchList.push({ name, lat: null, lng: null });
  const waves = buildUrgooWaves(showtimes, branchList, now);
  if (!fatal && showtimes.length === 0) fatal = 'new.urgoo.mn-ээс киноны цагийн хуваарь задалж чадсангүй';

  // Үзвэр задлагдаагүй эсвэл салбарын байршил баталгаажаагүй бол нэг удаагийн оношилгоо.
  let diagnostic: string | null = null;
  if (home && (showtimes.length === 0 || waves.review.length > 0)) {
    const hasTime = (p: Page) => Number(/(?:1\d|2[0-3]):[0-5]\d/.test(p.text));
    const best = [...pages].filter((p) => p.status === 200).sort((a, b) => Number(/json/i.test(b.contentType)) - Number(/json/i.test(a.contentType)) || hasTime(b) - hasTime(a))[0];
    diagnostic = formatUrgooDiagnostic({
      siteType: detectSiteType(home.text),
      probes,
      candidates,
      apis: [...apis],
      branches: branchList.map((b) => (b.lat !== null ? `${b.name} (${b.lat}, ${b.lng})` : b.name)),
      snippetFrom: best?.url ?? `${URGOO_BASE}/`,
      snippet: best ? scheduleSnippet(best.text, best.contentType, 1200) : '(хариу алга)',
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
    const titles = [...new Set(showtimes.map((s) => s.title))];
    notes.push(`Кинонууд (${titles.length}): ${titles.slice(0, 12).join(', ')}${titles.length > 12 ? '…' : ''}`);
    if (waves.outsideBranches.length) notes.push(`Орон нутгийн салбар алгассан (${waves.outsideBranches.length}): ${waves.outsideBranches.slice(0, 10).join(', ')}`);
  }
  if (waves.review.length) notes.push(`Байршил шалгах (${waves.review.length}): ${waves.review.slice(0, 15).join(' ; ')}`);
  const detail = [[fatal, ...notes].filter(Boolean).join(' | '), diagnostic].filter(Boolean).join('\n') || null;

  try {
    // Зөвхөн эрүүл, давалгаатай синкийн дараа urgoo.mn-ийн хуучирсан мөрүүд нуугдана.
    const saved = await saveSync('urgoo.mn', rows, pages.filter((p) => p.status === 200).length, detail, !fatal && rows.length > 0);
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
}
