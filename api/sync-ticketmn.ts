/**
 * /api/sync-ticketmn — ticket.mn-ээс удахгүй болох эвентүүдийг татаж `ubzamch_events`-д бичнэ.
 *
 * Эрх:  (1) Vercel Cron: `Authorization: Bearer $CRON_SECRET`
 *       (2) /admin-ийн товч: POST { adminPin } — PIN-г Supabase RPC-ээр шалгана.
 * Бичилт: `ubzamch_sync_events` RPC (CRON_SECRET-ийн hash-аар хамгаалагдсан) — энэ функц
 *         зөвхөн ubzamch_events / ubzamch_sync_logs-д бичих эрхтэй, service role key хэрэггүй.
 *
 * Эх сурвалж:
 *   A) Нүүр хуудасны HTML-д /event/{id} холбоос байвал хуудсуудыг задална (хуучин зам).
 *   B) Нүүр хуудас JS shell (SPA) бол: bundle-аас API-ийн baseUrl, endpoint-уудыг олж,
 *      нийтийн JSON API-аас эвентүүдийг уншина. Юу ч задлагдахгүй бол оношилгоо буцаана.
 */
import { extractScriptUrls, rankScripts } from './_discover.js';
import {
  buildDetailTemplates,
  buildListCandidates,
  compactSample,
  extractApiPaths,
  extractBaseUrls,
  extractSitemapEventIds,
  FALLBACK_PATHS,
  findEventArray,
  findEventObject,
  formatApiDiagnostic,
  isAssetHost,
  isTicketHost,
  withFallbackBases,
  mapJsonEvent,
  venueSchemaSnippet,
  type ApiPath,
  type Probe,
} from './_ticketapi.js';
import { buildEventRows, extractEventIds, htmlToText, parseEventPage, type SyncEventRow } from './_ticketmn.js';

const BASE = 'https://ticket.mn';
const UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
const MAX_EVENTS = 40;
const CONCURRENCY = 4;
const BUNDLE_CAP = 2 * 1024 * 1024;
const MAX_BUNDLES = 5;
const MAX_LIST_PROBES = 18;
/** Нийт ажиллах хугацааны хязгаар (Vercel maxDuration 60с-ээс доогуур). */
const TIME_BUDGET_MS = 45_000;

interface Req {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
}
interface Res {
  status: (code: number) => Res;
  json: (body: unknown) => void;
  setHeader: (name: string, value: string) => void;
}

interface Outcome {
  rows: SyncEventRow[];
  fetched: number;
  fatal: string | null;
  notes: string[];
  diagnostic: string | null;
}

async function fetchText(url: string, timeoutMs = 9000): Promise<{ status: number; text: string }> {
  const res = await fetch(url, {
    headers: {
      'User-Agent': UA,
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'mn-MN,mn;q=0.9,en;q=0.6',
    },
    redirect: 'follow',
    signal: AbortSignal.timeout(timeoutMs),
  });
  return { status: res.status, text: res.ok ? await res.text() : '' };
}

/** Хариуг дээд тал нь `cap` байт хүртэл уншина (том JS bundle-д). */
async function fetchCapped(url: string, cap: number, timeoutMs = 12000): Promise<{ status: number; text: string }> {
  const res = await fetch(url, {
    headers: { 'User-Agent': UA, Accept: '*/*' },
    redirect: 'follow',
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok || !res.body) return { status: res.status, text: '' };
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    bytes += value.byteLength;
    if (bytes >= cap) {
      await reader.cancel().catch(() => {});
      break;
    }
  }
  const buf = new Uint8Array(bytes);
  let off = 0;
  for (const c of chunks) {
    buf.set(c, off);
    off += c.byteLength;
  }
  return { status: res.status, text: new TextDecoder().decode(buf) };
}

/** Нийтийн JSON endpoint-ийг сайтын өөрийн frontend шиг дуудна. */
async function fetchJson(url: string, timeoutMs = 9000): Promise<{ status: number | string; json: unknown }> {
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': UA,
        Accept: 'application/json, text/plain, */*',
        'Accept-Language': 'mn-MN,mn;q=0.9,en;q=0.6',
        Origin: BASE,
        Referer: `${BASE}/`,
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return { status: res.status, json: undefined };
    const text = await res.text();
    try {
      return { status: res.status, json: JSON.parse(text) };
    } catch {
      return { status: `${res.status} (JSON биш: ${text.slice(0, 40).replace(/\s+/g, ' ')})`, json: undefined };
    }
  } catch (err) {
    return { status: err instanceof Error ? err.name : 'алдаа', json: undefined };
  }
}

/** robots.txt нь бүх роботод /event эсвэл / -г хориглосон эсэх. */
function robotsDisallows(robots: string): boolean {
  let applies = false;
  for (const line of robots.split('\n')) {
    const [k, ...rest] = line.split(':');
    const key = k.trim().toLowerCase();
    const value = rest.join(':').split('#')[0].trim();
    if (key === 'user-agent') applies = value === '*';
    else if (applies && key === 'disallow' && (value === '/' || value === '/event' || value === '/event/')) return true;
  }
  return false;
}

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const url = process.env.VITE_SUPABASE_URL?.trim().replace(/\/+$/, '');
  const key = process.env.VITE_SUPABASE_ANON_KEY?.trim();
  if (!url || !key) throw new Error('Supabase env хувьсагч тохируулаагүй байна');
  const res = await fetch(`${url}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    // Data API-д зөвхөн ubzamch_api schema нээлттэй.
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      'Content-Profile': 'ubzamch_api',
    },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`Supabase ${fn}: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
  return (await res.json()) as T;
}

async function pool<T, R>(items: T[], size: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}

async function authorize(req: Req): Promise<string | null> {
  const secret = process.env.CRON_SECRET;
  if (!secret) return 'CRON_SECRET тохируулаагүй байна';
  const auth = req.headers.authorization;
  if (typeof auth === 'string' && auth === `Bearer ${secret}`) return null;

  if (req.method === 'POST') {
    let body = req.body;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch {
        body = null;
      }
    }
    const pin = (body as { adminPin?: unknown } | null)?.adminPin;
    if (typeof pin === 'string' && pin.length >= 4 && pin.length <= 12) {
      const r = await rpc<{ ok: boolean; error?: string }>('ubzamch_admin_ping', { p_admin_pin: pin });
      return r.ok ? null : (r.error ?? 'Админ PIN буруу байна');
    }
  }
  return 'Зөвшөөрөлгүй';
}

// ---------------------------------------------------------------------------
// A) HTML хуудсуудаас
// ---------------------------------------------------------------------------

async function syncFromHtml(ids: string[]): Promise<Outcome> {
  const now = Date.now();
  const out: Outcome = { rows: [], fetched: 0, fatal: null, notes: [], diagnostic: null };
  const results = await pool(ids, CONCURRENCY, async (id) => {
    try {
      const page = await fetchText(`${BASE}/event/${id}`);
      if (page.status !== 200) return { note: `#${id}: HTTP ${page.status}`, rows: [] as SyncEventRow[], ok: false };
      const parsed = parseEventPage(page.text);
      const built = buildEventRows(id, parsed, now);
      let note: string | null = null;
      if (!parsed.title) note = `#${id}: гарчиг олдсонгүй`;
      else if (parsed.startTimes.length === 0) note = `#${id}: огноо/цаг олдсонгүй`;
      else if (built.some((r) => r.needs_review)) note = `#${id}: «${parsed.venue ?? '?'}» газар лавлахад алга`;
      return { note, rows: built, ok: true };
    } catch (err) {
      return { note: `#${id}: ${err instanceof Error ? err.name : 'алдаа'}`, rows: [] as SyncEventRow[], ok: false };
    }
  });
  for (const r of results) {
    if (r.ok) out.fetched++;
    if (r.note) out.notes.push(r.note);
    out.rows.push(...r.rows);
  }
  if (out.rows.length === 0) out.notes.unshift(`${ids.length} эвентийн хуудаснаас удахгүй болох үзвэр задалж чадсангүй`);
  return out;
}

// ---------------------------------------------------------------------------
// B) SPA: bundle → JSON API
// ---------------------------------------------------------------------------

async function syncFromApi(homeHtml: string, deadline: number): Promise<Outcome> {
  const now = Date.now();
  const out: Outcome = { rows: [], fetched: 0, fatal: null, notes: [], diagnostic: null };
  const timeLeft = () => deadline - Date.now();

  // 1) Нүүр хуудасны бүх script — index-*, home-shared-*, home-route-* түрүүнд.
  //    ticket.mn bundle-уудаа CDN-ээс (*.germedia.uk) түгээдэг тул түүнийг зөвшөөрнө.
  const scripts = rankScripts(extractScriptUrls(homeHtml, `${BASE}/`), BASE).filter(isAssetHost);
  const priority = [
    ...scripts.filter((u) => /\/index[-.]/i.test(u)),
    ...scripts.filter((u) => /\/home[-.]/i.test(u)),
    ...scripts.filter((u) => !/\/(?:index|home)[-.]/i.test(u)),
  ].slice(0, MAX_BUNDLES);
  const bundles = await pool(priority, 3, async (url) => {
    try {
      return { url, ...(await fetchCapped(url, BUNDLE_CAP)) };
    } catch {
      return { url, status: 0, text: '' };
    }
  });
  const allJs = bundles.map((b) => b.text).join('\n');

  // 2) baseUrl + endpoint замууд.
  //    API дуудлага зөвхөн *.ticket.mn руу; tapi0 / tapi0/v1-ийг заавал оролдоно.
  const foundBases = extractBaseUrls(allJs);
  const bases = withFallbackBases(foundBases).filter(isTicketHost);
  const foundPaths: ApiPath[] = extractApiPaths(allJs);
  const paths = foundPaths.length > 0 ? foundPaths : FALLBACK_PATHS;

  // 3) sitemap.xml — /event/{id} холбоосууд (нэмэлт эх сурвалж).
  let sitemapNote = '—';
  let sitemapIds: string[] = [];
  try {
    const sm = await fetchCapped(`${BASE}/sitemap.xml`, 1024 * 1024, 7000);
    // Шинэ эвент (том ID) түрүүнд — дэлгэрэнгүй fallback хуучин жилүүдийн ID-г асуухгүй.
    sitemapIds = sm.status === 200 ? extractSitemapEventIds(sm.text, MAX_EVENTS) : [];
    sitemapNote = `HTTP ${sm.status}${sm.status === 200 ? `, хамгийн шинэ /event/ ID: ${sitemapIds.slice(0, 6).join(', ') || 'олдсонгүй'}` : ''}`;
  } catch (err) {
    sitemapNote = err instanceof Error ? err.name : 'алдаа';
  }

  const probes: Probe[] = [];
  const rows = new Map<string, SyncEventRow>();
  const needDetail = new Set<string>();
  const add = (list: SyncEventRow[]) => list.forEach((r) => rows.set(r.external_id, r));
  // Байршил нь тогтоогдоогүй эхний эвентийн түүхий JSON — схемийг нь оношилгоонд харуулна.
  let unresolved: Record<string, unknown> | null = null;
  const mapItem = (item: Record<string, unknown>) => {
    const mapped = mapJsonEvent(item, now);
    if (!unresolved && mapped.rows.some((r) => r.needs_review)) unresolved = item;
    return mapped;
  };

  // 4) Жагсаалтын endpoint-ууд.
  const candidates = buildListCandidates(bases, paths, MAX_LIST_PROBES);
  await pool(candidates, CONCURRENCY, async (url) => {
    if (timeLeft() < 12_000) return;
    const r = await fetchJson(url);
    const probe: Probe = { url, status: r.status };
    probes.push(probe);
    if (r.json === undefined) return;
    out.fetched++;
    probe.keys = Array.isArray(r.json) ? ['(array)'] : typeof r.json === 'object' && r.json ? Object.keys(r.json) : [typeof r.json];
    const items = findEventArray(r.json);
    if (!items) {
      probe.sample = compactSample(Array.isArray(r.json) ? r.json[0] : r.json, 300);
      return;
    }
    probe.items = items.length;
    probe.sample = compactSample(items[0]);
    const reasons: Record<string, number> = {};
    let made = 0;
    for (const item of items.slice(0, 200)) {
      const mapped = mapItem(item);
      add(mapped.rows);
      made += mapped.rows.length;
      if (mapped.reason) reasons[mapped.reason] = (reasons[mapped.reason] ?? 0) + 1;
      // Жагсаалтад огноо байхгүй бол дэлгэрэнгүйг нь дараа татна.
      if (mapped.reason === 'no-dates' && mapped.id) needDetail.add(mapped.id);
    }
    probe.rows = made;
    probe.reasons = Object.entries(reasons).map(([k, v]) => `${k}:${v}`).join(',');
  });

  // 5) Дэлгэрэнгүй endpoint: жагсаалтад огноогүй эвентүүд + (мөр огт гараагүй бол) sitemap-ийн ID-ууд.
  const detailIds = [...needDetail, ...(rows.size === 0 ? sitemapIds : [])].filter((v, i, a) => a.indexOf(v) === i).slice(0, MAX_EVENTS);
  const templates = buildDetailTemplates(bases, paths);
  if (detailIds.length > 0 && templates.length > 0 && timeLeft() > 12_000) {
    let working: string | null = null;
    for (const tpl of templates) {
      if (timeLeft() < 10_000) break;
      const url = `${tpl.replace(/\/+$/, '')}/${detailIds[0]}/`;
      const r = await fetchJson(url);
      const obj = r.json === undefined ? null : findEventObject(r.json);
      const mapped = obj ? mapItem(obj) : null;
      probes.push({
        url,
        status: r.status,
        keys: obj ? Object.keys(obj) : undefined,
        items: obj ? 1 : undefined,
        rows: mapped?.rows.length,
        reasons: mapped?.reason ?? undefined,
        sample: obj ? compactSample(obj) : r.json !== undefined ? compactSample(r.json, 300) : undefined,
      });
      if (mapped && (mapped.rows.length > 0 || mapped.reason === 'past')) {
        working = tpl;
        add(mapped.rows);
        out.fetched++;
        break;
      }
    }
    if (working) {
      const tpl = working.replace(/\/+$/, '');
      await pool(detailIds.slice(1), CONCURRENCY, async (id) => {
        if (timeLeft() < 6_000) return;
        const r = await fetchJson(`${tpl}/${id}/`);
        const obj = r.json === undefined ? null : findEventObject(r.json);
        if (!obj) return;
        out.fetched++;
        add(mapItem(obj).rows);
      });
    }
  }

  out.rows = [...rows.values()];
  if (out.rows.length > 0) {
    const good = probes.filter((p) => (p.rows ?? 0) > 0).map((p) => p.url.replace(/^https?:\/\//, ''));
    out.notes.push(`JSON API: ${good.slice(0, 3).join(', ')}`);
    const review = out.rows.filter((r) => r.needs_review);
    if (review.length) {
      out.notes.push(`Байршил шалгах (${review.length}/${out.rows.length}): ${[...new Set(review.map((r) => r.venue))].slice(0, 8).join(', ')}`);
      if (unresolved) out.diagnostic = `[Байршлын схем — лавлахад таараагүй эвентийн жишээ]\n${venueSchemaSnippet(unresolved)}`;
    }
  } else {
    out.fatal = 'ticket.mn SPA: JSON API-аас удахгүй болох эвент задалж чадсангүй';
    probes.sort((a, b) => (b.items ?? -1) - (a.items ?? -1) || Number(b.status === 200) - Number(a.status === 200));
    out.diagnostic = formatApiDiagnostic({
      bases: bases.map((b) => (foundBases.includes(b) ? b : `${b} (fallback)`)),
      paths: foundPaths.length > 0 ? foundPaths : FALLBACK_PATHS.map((p) => ({ ...p, path: `${p.path}(fallback)` })),
      scripts: bundles.map((b) => `${b.url.split('/').pop()}(${b.status})`),
      sitemap: sitemapNote,
      probes,
    });
  }
  return out;
}

// ---------------------------------------------------------------------------

export default async function handler(req: Req, res: Res): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  let denied: string | null;
  try {
    denied = await authorize(req);
  } catch (err) {
    res.status(502).json({ ok: false, error: err instanceof Error ? err.message : 'Алдаа гарлаа' });
    return;
  }
  if (denied) {
    res.status(401).json({ ok: false, error: denied });
    return;
  }

  const secret = process.env.CRON_SECRET!;
  const deadline = Date.now() + TIME_BUDGET_MS;
  let outcome: Outcome = { rows: [], fetched: 0, fatal: null, notes: [], diagnostic: null };

  try {
    // robots.txt-ийг хүндэтгэнэ (уншиж чадаагүй бол үргэлжлүүлнэ).
    try {
      const robots = await fetchText(`${BASE}/robots.txt`, 5000);
      if (robots.status === 200 && robotsDisallows(robots.text)) {
        outcome.fatal = 'ticket.mn-ийн robots.txt эвентийн хуудсыг автоматаар уншихыг хориглосон байна';
      }
    } catch {
      /* robots.txt байхгүй / хүрэхгүй */
    }

    if (!outcome.fatal) {
      const home = await fetchText(`${BASE}/`);
      if (home.status !== 200) {
        outcome.fatal = `Нүүр хуудас HTTP ${home.status} буцаалаа (бот хаалт эсвэл сайт унасан байж болно)`;
      } else {
        const ids = extractEventIds(home.text, MAX_EVENTS);
        if (ids.length > 0) {
          outcome = await syncFromHtml(ids);
        } else if (extractScriptUrls(home.text, `${BASE}/`).length > 0) {
          outcome = await syncFromApi(home.text, deadline);
        } else {
          outcome.fatal = `Нүүр хуудаснаас /event/{id} холбоос ч, script ч олдсонгүй (HTML ${home.text.length} тэмдэгт). Эхлэл: «${htmlToText(home.text).slice(0, 160)}»`;
        }
      }
    }
  } catch (err) {
    outcome.fatal = `Татах үед алдаа: ${err instanceof Error ? `${err.name} ${err.message}` : String(err)}`;
  }

  const { rows, fetched } = outcome;
  const errorText =
    [[outcome.fatal, ...outcome.notes.slice(0, 15)].filter(Boolean).join(' | '), outcome.diagnostic].filter(Boolean).join('\n') || null;

  try {
    const saved = await rpc<{ ok: boolean; status: string; upserted: number; skipped: number }>(
      'ubzamch_sync_events',
      { p_secret: secret, p_source: 'ticket.mn', p_events: rows, p_fetched: fetched, p_error: errorText },
    );
    res.status(200).json({
      ok: saved.status !== 'error',
      status: saved.status,
      fetched,
      parsed: rows.length,
      upserted: saved.upserted,
      skipped: saved.skipped,
      error: errorText,
    });
  } catch (err) {
    res.status(502).json({
      ok: false,
      status: 'error',
      fetched,
      parsed: rows.length,
      upserted: 0,
      error: `Хадгалж чадсангүй: ${err instanceof Error ? err.message : String(err)}\n${errorText ?? ''}`,
    });
  }
}
