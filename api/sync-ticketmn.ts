/**
 * /api/sync-ticketmn — ticket.mn-ээс удахгүй болох эвентүүдийг татаж `ubzamch_events`-д бичнэ.
 *
 * Эрх:  (1) Vercel Cron: `Authorization: Bearer $CRON_SECRET`
 *       (2) /admin-ийн товч: POST { adminPin } — PIN-г Supabase RPC-ээр шалгана.
 * Бичилт: `ubzamch_sync_events` RPC (CRON_SECRET-ийн hash-аар хамгаалагдсан) — энэ функц
 *         зөвхөн ubzamch_events / ubzamch_sync_logs-д бичих эрхтэй, service role key хэрэггүй.
 */
import { extractScriptUrls, extractSitemapUrls, formatDiscovery, rankScripts, scanBundle, type DiscoveryInput } from './_discover.js';
import { buildEventRows, extractEventIds, htmlToText, parseEventPage, type SyncEventRow } from './_ticketmn.js';

const BASE = 'https://ticket.mn';
const UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
const MAX_EVENTS = 40;
const CONCURRENCY = 4;
const BUNDLE_CAP = 2 * 1024 * 1024;
const MAX_BUNDLES = 2;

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
async function fetchCapped(url: string, cap: number, timeoutMs = 12000): Promise<{ status: number; text: string; bytes: number; truncated: boolean }> {
  const res = await fetch(url, {
    headers: { 'User-Agent': UA, Accept: '*/*' },
    redirect: 'follow',
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok || !res.body) return { status: res.status, text: '', bytes: 0, truncated: false };
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  let truncated = false;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    bytes += value.byteLength;
    if (bytes >= cap) {
      truncated = true;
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
  return { status: res.status, text: new TextDecoder().decode(buf), bytes, truncated };
}

/** Нүүр хуудас JS shell байвал: sitemap + үндсэн bundle-аас API-ийн ул мөр хайна. */
async function discoverSpa(homeHtml: string): Promise<string> {
  const d: DiscoveryInput = { scripts: extractScriptUrls(homeHtml, `${BASE}/`), sitemap: { status: '—', urls: [] }, bundles: [] };
  try {
    const sm = await fetchText(`${BASE}/sitemap.xml`, 6000);
    d.sitemap = { status: sm.status, urls: sm.status === 200 ? extractSitemapUrls(sm.text) : [] };
  } catch (err) {
    d.sitemap.status = err instanceof Error ? err.name : 'алдаа';
  }
  for (const url of rankScripts(d.scripts, BASE).slice(0, MAX_BUNDLES)) {
    try {
      const b = await fetchCapped(url, BUNDLE_CAP);
      d.bundles.push({ url, status: b.status, bytes: b.bytes, truncated: b.truncated, scan: b.text ? scanBundle(b.text) : null });
    } catch (err) {
      d.bundles.push({ url, status: err instanceof Error ? err.name : 'алдаа', bytes: 0, truncated: false, scan: null });
    }
  }
  return formatDiscovery(d);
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
  const notes: string[] = [];
  const rows: SyncEventRow[] = [];
  let fetched = 0;
  let fatal: string | null = null;
  let discovery: string | null = null;

  try {
    // 1) robots.txt-ийг хүндэтгэнэ (уншиж чадаагүй бол үргэлжлүүлнэ).
    try {
      const robots = await fetchText(`${BASE}/robots.txt`, 5000);
      if (robots.status === 200 && robotsDisallows(robots.text)) {
        fatal = 'ticket.mn-ийн robots.txt эвентийн хуудсыг автоматаар уншихыг хориглосон байна';
      }
    } catch {
      /* robots.txt байхгүй / хүрэхгүй */
    }

    if (!fatal) {
      // 2) Нүүр хуудаснаас эвентийн холбоосууд.
      const home = await fetchText(`${BASE}/`);
      if (home.status !== 200) {
        fatal = `Нүүр хуудас HTTP ${home.status} буцаалаа (бот хаалт эсвэл сайт унасан байж болно)`;
      } else {
        const ids = extractEventIds(home.text, MAX_EVENTS);
        if (ids.length === 0) {
          const shell = /__NEXT_DATA__|__NUXT__|id=["'](?:root|app|__next)["']/.test(home.text);
          fatal =
            `Нүүр хуудаснаас /event/{id} холбоос олдсонгүй (HTML ${home.text.length} тэмдэгт` +
            `${shell ? ', client-side JS апп шиг харагдаж байна' : ''}). Эхлэл: «${htmlToText(home.text).slice(0, 160)}»`;
          try {
            discovery = await discoverSpa(home.text);
          } catch (err) {
            discovery = `[SPA оношилгоо] ажиллаж чадсангүй: ${err instanceof Error ? err.message : String(err)}`;
          }
        } else {
          // 3) Эвент бүрийн хуудас — зэрэг 4 хүсэлт.
          const now = Date.now();
          const results = await pool(ids, CONCURRENCY, async (id) => {
            try {
              const page = await fetchText(`${BASE}/event/${id}`);
              if (page.status !== 200) return { id, note: `#${id}: HTTP ${page.status}`, rows: [] as SyncEventRow[], ok: false };
              const parsed = parseEventPage(page.text);
              const built = buildEventRows(id, parsed, now);
              let note: string | null = null;
              if (!parsed.title) note = `#${id}: гарчиг олдсонгүй`;
              else if (parsed.startTimes.length === 0) note = `#${id}: огноо/цаг олдсонгүй`;
              else if (built.some((r) => r.needs_review)) note = `#${id}: «${parsed.venue ?? '?'}» газар лавлахад алга`;
              return { id, note, rows: built, ok: true };
            } catch (err) {
              return { id, note: `#${id}: ${err instanceof Error ? err.name : 'алдаа'}`, rows: [] as SyncEventRow[], ok: false };
            }
          });
          for (const r of results) {
            if (r.ok) fetched++;
            if (r.note) notes.push(r.note);
            rows.push(...r.rows);
          }
          if (rows.length === 0) {
            notes.unshift(`${ids.length} эвентийн хуудаснаас удахгүй болох үзвэр задалж чадсангүй`);
          }
        }
      }
    }
  } catch (err) {
    fatal = `Татах үед алдаа: ${err instanceof Error ? `${err.name} ${err.message}` : String(err)}`;
  }

  const errorText =
    [[fatal, ...notes.slice(0, 15)].filter(Boolean).join(' | '), discovery].filter(Boolean).join('\n') || null;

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
      error: `Хадгалж чадсангүй: ${err instanceof Error ? err.message : String(err)}`,
    });
  }
}
