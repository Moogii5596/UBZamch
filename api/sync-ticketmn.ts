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
  FALLBACK_PATHS,
  applyVenueHint,
  buildDetailTemplates,
  buildHighSignalList,
  buildListCandidates,
  buildRefTemplates,
  buildSecondaryTemplates,
  buildVenueAttempts,
  collectStarts,
  collectVenueHints,
  compactSample,
  extractApiPaths,
  extractBaseUrls,
  extractChunkRefs,
  extractDataUrls,
  extractSitemapEventIds,
  findEventItems,
  findEventObject,
  findVenueRef,
  firstVenueHint,
  formatApiDiagnostic,
  formatVenueSourceDiagnostic,
  homeDataStrings,
  joinUrl,
  palaceContextSnippets,
  hasVenue,
  isAssetHost,
  isTicketHost,
  mapJsonEvent,
  rankChunks,
  sessionIds,
  templateUrl,
  venueObjectHint,
  withFallbackBases,
  type ApiPath,
  type Probe,
  type VenueHint,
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
const MAX_LAZY_CHUNKS = 4;
const MAX_VENUE_PROBES = 28;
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
  type Json = Record<string, unknown>;
  const now = Date.now();
  const out: Outcome = { rows: [], fetched: 0, fatal: null, notes: [], diagnostic: null };
  const timeLeft = () => deadline - Date.now();
  const getBundle = async (url: string) => {
    try {
      return { url, ...(await fetchCapped(url, BUNDLE_CAP)) };
    } catch {
      return { url, status: 0, text: '' };
    }
  };

  // 1) Нүүр хуудасны script-үүд — index-*, home-shared-*, home-route-* түрүүнд.
  //    ticket.mn bundle-уудаа CDN-ээс (*.germedia.uk) түгээдэг тул түүнийг зөвшөөрнө.
  const scripts = rankScripts(extractScriptUrls(homeHtml, `${BASE}/`), BASE).filter(isAssetHost);
  const priority = [
    ...scripts.filter((u) => /\/index[-.]/i.test(u)),
    ...scripts.filter((u) => /\/home[-.]/i.test(u)),
    ...scripts.filter((u) => !/\/(?:index|home)[-.]/i.test(u)),
  ].slice(0, MAX_BUNDLES);
  const bundles = await pool(priority, 3, getBundle);

  // 1b) index-*.js доторх lazy chunk-ууд — `/event/:id` хуудасных түрүүнд (байршлын endpoint тэнд байж болно).
  const known = new Set(bundles.map((b) => b.url));
  const chunkRefs = [...new Set(bundles.filter((b) => /\/index[-.]/i.test(b.url)).flatMap((b) => extractChunkRefs(b.text, b.url)))]
    .filter(isAssetHost)
    .filter((u) => !known.has(u));
  const lazyUrls = rankChunks(chunkRefs).slice(0, MAX_LAZY_CHUNKS);
  const lazy = timeLeft() > 30_000 ? await pool(lazyUrls, 3, getBundle) : [];
  const allJs = [...bundles, ...lazy].map((b) => b.text).join('\n');

  // 2) baseUrl + endpoint замууд. API дуудлага зөвхөн *.ticket.mn руу.
  const foundBases = extractBaseUrls(allJs);
  const bases = withFallbackBases(foundBases).filter(isTicketHost);
  const foundPaths: ApiPath[] = extractApiPaths(allJs);
  const paths = foundPaths.length > 0 ? [...foundPaths, ...FALLBACK_PATHS.filter((f) => !foundPaths.some((p) => p.path === f.path && p.dynamic === f.dynamic))] : FALLBACK_PATHS;

  // 3) sitemap.xml — шинэ эвентийн ID-ууд (нөөц эх сурвалж).
  let sitemapNote = '—';
  let sitemapIds: string[] = [];
  try {
    const sm = await fetchCapped(`${BASE}/sitemap.xml`, 1024 * 1024, 7000);
    sitemapIds = sm.status === 200 ? extractSitemapEventIds(sm.text, MAX_EVENTS) : [];
    sitemapNote = `HTTP ${sm.status}${sm.status === 200 ? `, хамгийн шинэ /event/ ID: ${sitemapIds.slice(0, 6).join(', ') || 'олдсонгүй'}` : ''}`;
  } catch (err) {
    sitemapNote = err instanceof Error ? err.name : 'алдаа';
  }

  const probes: Probe[] = [];
  /** Эвентийн түүхий JSON (ID-аар). Жагсаалт + дэлгэрэнгүйг нэгтгэнэ. */
  const raw = new Map<string, Json>();
  /** Аль ч хариунаас олдсон байршил: `e:{eventId}` / `d:{eventdateId}`. */
  const venueHints = new Map<string, VenueHint>();
  const merge = (item: Json) => {
    const id = mapJsonEvent(item, now).id;
    if (id) raw.set(id, { ...raw.get(id), ...item });
  };

  /** Танхим / газрын ID → байршил (`api/halls/` жагсаалт эсвэл `api/halls/{id}/`-аас). */
  const refCache = new Map<string, VenueHint | null>();

  // 4) Жагсаалтын endpoint-ууд: эвент + (байвал) байршлыг нэг дор авна.
  //    Эхлээд ticket.mn-ийн өөрийн кодоос уншсан эх сурвалжууд: `upcoming_v3` (index-ийн RTK
  //    тодорхойлолт) болон home-shared / home-route chunk-ийн татдаг өгөгдлийн URL-ууд
  //    (`palace`, `w3w`, `map_url` тэндээс ирдэг). Дараа нь bundle-аас олдсон цөөн жагсаалтын зам.
  const homeChunks = [...bundles, ...lazy].filter((b) => /\/home[-.]/i.test(b.url) && b.text);
  const dataUrls = [...new Set(homeChunks.flatMap((b) => extractDataUrls(b.text, b.url, allJs)))].slice(0, 8);
  const highList = [...new Set([...buildHighSignalList(), ...bases.map((b) => joinUrl(b, 'upcoming_v3/')), ...dataUrls])];
  const candidates = [...new Set([...highList, ...buildListCandidates(bases, paths, MAX_LIST_PROBES)])].slice(0, highList.length + 6);
  await pool(candidates, CONCURRENCY + 1, async (url) => {
    if (timeLeft() < 22_000) return;
    const r = await fetchJson(url, 6500);
    const probe: Probe = { url, status: r.status };
    probes.push(probe);
    if (r.json === undefined) return;
    out.fetched++;
    probe.keys = Array.isArray(r.json) ? ['(array)'] : typeof r.json === 'object' && r.json ? Object.keys(r.json) : [typeof r.json];
    probe.venues = collectVenueHints(r.json, venueHints);
    const found = findEventItems(r.json);
    const items = found.length > 0 ? found : null;
    if (!items) {
      probe.sample = compactSample(Array.isArray(r.json) ? r.json[0] : r.json, 300);
      return;
    }
    probe.items = items.length;
    probe.sample = compactSample(items[0]);
    const reasons: Record<string, number> = {};
    let made = 0;
    for (const item of items.slice(0, 200)) {
      const mapped = mapJsonEvent(item, now);
      made += mapped.rows.length;
      if (mapped.reason) reasons[mapped.reason] = (reasons[mapped.reason] ?? 0) + 1;
      if (mapped.id && mapped.reason !== 'past') merge(item);
    }
    probe.rows = made;
    probe.reasons = Object.entries(reasons).map(([k, v]) => `${k}:${v}`).join(',');
  });

  // 5) Дэлгэрэнгүй endpoint: огноогүй эвентүүд + (жагсаалтаас юу ч гараагүй бол) sitemap-ийн шинэ ID-ууд.
  const lacking = [...raw.entries()].filter(([, item]) => collectStarts(item).length === 0).map(([id]) => id);
  // Жагсаалт олон жилийн эвент агуулж болох тул шинэ (том ID) эвентүүдийг түрүүлнэ.
  const newestFirst = (a: string, b: string) => (Number(b) || 0) - (Number(a) || 0);
  // Жагсаалт хангалттай (≥20 огноотой эвент) бол sitemap-аар нэмж хайхгүй — хүсэлт хэмнэнэ.
  const dated = [...raw.values()].filter((item) => collectStarts(item).length > 0).length;
  const extraIds = dated >= 20 ? [] : sitemapIds.filter((id) => !raw.has(id));
  const detailIds = [...new Set([...lacking.sort(newestFirst), ...extraIds])].slice(0, MAX_EVENTS);
  let mainTemplate: string | null = null;
  if (detailIds.length > 0 && timeLeft() > 18_000) {
    for (const tpl of buildDetailTemplates(bases, paths)) {
      if (timeLeft() < 16_000) break;
      const url = templateUrl(tpl, detailIds[0]);
      const r = await fetchJson(url);
      const obj = r.json === undefined ? null : findEventObject(r.json);
      const mapped = obj ? mapJsonEvent(obj, now) : null;
      probes.push({
        url,
        status: r.status,
        keys: obj ? Object.keys(obj) : undefined,
        items: obj ? 1 : undefined,
        rows: mapped?.rows.length,
        reasons: mapped?.reason ?? undefined,
        sample: obj ? compactSample(obj) : r.json !== undefined ? compactSample(r.json, 300) : undefined,
      });
      if (obj && mapped && (mapped.rows.length > 0 || mapped.reason === 'past')) {
        mainTemplate = tpl;
        out.fetched++;
        collectVenueHints(r.json, venueHints);
        if (mapped.reason !== 'past') merge(obj);
        break;
      }
    }
    if (mainTemplate) {
      const tpl = mainTemplate;
      await pool(detailIds.slice(1), CONCURRENCY, async (id) => {
        if (timeLeft() < 14_000) return;
        const r = await fetchJson(templateUrl(tpl, id));
        const obj = r.json === undefined ? null : findEventObject(r.json);
        if (!obj) return;
        out.fetched++;
        collectVenueHints(r.json, venueHints);
        if (mapJsonEvent(obj, now).reason !== 'past') merge(obj);
      });
    }
  }

  // 6) Байршил: эхлээд бусад хариунаас цуглуулсан зураглал (эвентийн эсвэл үзвэрийн өдрийн ID-аар).
  const applyHints = () => {
    for (const [id, item] of raw) {
      if (hasVenue(item)) continue;
      const hint =
        venueHints.get(`e:${id}`) ??
        sessionIds(item).map((d) => venueHints.get(`d:${d}`)).find(Boolean) ??
        venueHints.get(`x:${id}`) ??
        sessionIds(item).map((d) => venueHints.get(`x:${d}`)).find(Boolean);
      if (hint) applyVenueHint(item, hint);
    }
  };
  applyHints();

  // 6b) Үлдсэнд нь: per-event / per-date endpoint-ууд. High-signal загварууд (`/v1/event/date/`,
  //     `/v1/event/datx/`, `/v1/edtd/`, `/event/ula/`) түрүүнд, дараа нь bundle-аас олдсон бусад нь.
  //     Хариу нь зөвхөн байршлын ID (`hall: 12`) агуулвал `api/halls/{id}/`-аар нэрийг нь авна.
  const venueProbes: Probe[] = [];
  const refTemplates = buildRefTemplates(paths);
  const ref = { working: null as string | null };
  const lookupRef = async (refId: string): Promise<VenueHint | null> => {
    if (refCache.has(refId)) return refCache.get(refId)!;
    let hint: VenueHint | null = null;
    for (const tpl of ref.working ? [ref.working] : refTemplates) {
      if (timeLeft() < 5_000) break;
      const r = await fetchJson(templateUrl(tpl, refId), 6000);
      if (!ref.working) {
        venueProbes.push({
          url: `${templateUrl(tpl, refId)} (hall id)`,
          status: r.status,
          keys: r.json && typeof r.json === 'object' ? Object.keys(r.json) : undefined,
          sample: r.json === undefined ? undefined : compactSample(r.json, 220),
        });
      }
      hint = r.json === undefined ? null : venueObjectHint(r.json);
      if (hint) {
        ref.working = tpl;
        break;
      }
    }
    refCache.set(refId, hint);
    return hint;
  };
  const venueFrom = async (json: unknown): Promise<VenueHint | null> => {
    const direct = firstVenueHint(json);
    if (direct) return direct;
    const refId = findVenueRef(json);
    return refId ? lookupRef(refId) : null;
  };

  let unresolvedIds = [...raw.entries()].filter(([, item]) => !hasVenue(item)).map(([id]) => id);
  if (unresolvedIds.length > 0 && timeLeft() > 12_000) {
    const sampleId = unresolvedIds[0];
    const sampleDate = sessionIds(raw.get(sampleId)!)[0] ?? null;
    const attempts = buildVenueAttempts(sampleId, sampleDate, buildSecondaryTemplates(bases, paths, mainTemplate)).slice(0, MAX_VENUE_PROBES);
    // Зэрэг туршиж, дарааллаар нь эхний амжилттайг сонгоно.
    const results = await pool(attempts, CONCURRENCY + 1, async (a) => {
      if (timeLeft() < 9_000) return null;
      const r = await fetchJson(a.url, 6500);
      const first = Array.isArray(r.json) ? r.json[0] : r.json;
      if (r.json !== undefined) collectVenueHints(r.json, venueHints);
      const hint = r.json === undefined ? null : await venueFrom(r.json);
      return {
        attempt: a,
        hint,
        probe: {
          url: `${a.url} (${a.by} id)`,
          status: r.status,
          keys: r.json === undefined ? undefined : Array.isArray(r.json) ? ['(array)'] : typeof r.json === 'object' && r.json ? Object.keys(r.json) : [typeof r.json],
          venues: hint ? 1 : 0,
          sample: r.json === undefined ? undefined : compactSample(first, 220),
        } satisfies Probe,
      };
    });
    for (const r of results) if (r) venueProbes.push(r.probe);
    const hit = results.find((r) => r?.hint);
    if (hit?.hint) {
      const w = hit.attempt;
      out.fetched++;
      applyVenueHint(raw.get(sampleId)!, hit.hint);
      await pool(unresolvedIds.slice(1, MAX_EVENTS + 20), CONCURRENCY + 1, async (id) => {
        if (timeLeft() < 5_000) return;
        const item = raw.get(id)!;
        const key = w.by === 'event' ? id : sessionIds(item)[0];
        if (!key) return;
        const r = await fetchJson(templateUrl(w.tpl, key), 6500);
        if (r.json === undefined) return;
        out.fetched++;
        const hint = await venueFrom(r.json);
        if (hint) applyVenueHint(item, hint);
      });
      const shown = /[?&][A-Za-z0-9_]+=$/.test(w.tpl) ? `${w.tpl}{${w.by}_id}` : `${w.tpl.replace(/\/+$/, '')}/{${w.by}_id}/`;
      out.notes.push(`Байршлын endpoint: ${shown.replace(/^https?:\/\//, '')}${ref.working ? ` → ${ref.working.replace(/^https?:\/\//, '')}{id}/` : ''}`);
    }
    applyHints();
    unresolvedIds = [...raw.entries()].filter(([, item]) => !hasVenue(item)).map(([id]) => id);
  }

  // 7) Мөр болгох.
  const rows = new Map<string, SyncEventRow>();
  let unresolvedSample: Json | null = null;
  for (const item of raw.values()) {
    const mapped = mapJsonEvent(item, now);
    for (const r of mapped.rows) rows.set(r.external_id, r);
    if (!unresolvedSample && mapped.rows.some((r) => r.needs_review)) unresolvedSample = item;
  }
  out.rows = [...rows.values()];

  const allPaths = foundPaths.length > 0 ? foundPaths : FALLBACK_PATHS.map((p) => ({ ...p, path: `${p.path}(fallback)` }));
  const scriptNote = [...bundles, ...lazy].map((b) => `${b.url.split('/').pop()}(${b.status})`);

  if (out.rows.length > 0) {
    const good = probes.filter((p) => (p.rows ?? 0) > 0).map((p) => p.url.replace(/^https?:\/\//, ''));
    out.notes.unshift(`JSON API: ${good.slice(0, 3).join(', ')}`);
    const review = out.rows.filter((r) => r.needs_review);
    if (review.length) {
      out.notes.push(`Байршил шалгах (${review.length}/${out.rows.length}): ${[...new Set(review.map((r) => r.venue))].slice(0, 8).join(', ')}`);
      // Байршил бүрэн тайлагдаагүй: home chunk нь `palace: b?.palace, w3w: b?.w3w, map_url: b?.map_url`
      // гэж угсардаг тул (a) тэр мөрийн ӨМНӨХ 600 тэмдэгт (b нь хаанаас ирдгийг харах), (b) home chunk
      // доторх өгөгдлийн бүх string, (c) зөвхөн шинээр олдсон URL + upcoming_v3 оролдлогуудыг харуулна.
      const highSet = new Set(highList);
      const homeJs = homeChunks.map((b) => b.text).join('\n');
      const sampleNote = unresolvedSample ? `жишээ эвент id=${String(unresolvedSample.id ?? '?')}, eventdate id=${sessionIds(unresolvedSample)[0] ?? '?'}` : '';
      const strings = homeDataStrings(homeJs);
      out.diagnostic = formatVenueSourceDiagnostic({
        header: `[Байршлын схем — palace эх сурвалж] ${sampleNote} | baseUrl: ${foundBases.map((b) => b.replace(/^https?:\/\//, '')).join(', ') || 'тайлагдсангүй'} | home chunks: ${homeChunks.map((b) => b.url.split('/').pop()).join(', ') || 'олдсонгүй'}`,
        probes: [...probes.filter((p) => highSet.has(p.url)), ...venueProbes],
        sections: [
          { title: 'home: palace-ийн өмнөх 600 тэмдэгт', snippets: palaceContextSnippets(homeJs) },
          { title: 'home: .json / upcoming / files / fetch( / API зам', snippets: strings.length ? [strings.join(' ; ').slice(0, 750)] : [] },
        ],
      });
    }
  } else {
    out.fatal = 'ticket.mn SPA: JSON API-аас удахгүй болох эвент задалж чадсангүй';
    probes.sort((a, b) => (b.items ?? -1) - (a.items ?? -1) || Number(b.status === 200) - Number(a.status === 200));
    out.diagnostic = formatApiDiagnostic({
      bases: bases.map((b) => (foundBases.includes(b) ? b : `${b} (fallback)`)),
      paths: allPaths,
      scripts: scriptNote,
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
