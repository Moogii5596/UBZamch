/**
 * /api/sync-ticketmn — ticket.mn-ийн удахгүй болох Улаанбаатарын үзвэрүүдийг `ubzamch_events`-д бичнэ.
 *
 * Эх сурвалж: `GET https://ticket.mn/v1/upcoming_v3/` — сайтын өөрийн нүүр хуудасны ашигладаг нийтийн
 *   JSON (events + eventdates + hall + categories). Нэг л хүсэлт; HTML / JS bundle задлахгүй.
 * Эрх:  (1) Vercel Cron: `Authorization: Bearer $CRON_SECRET`
 *       (2) /admin-ийн товч: POST { adminPin } — PIN-г Supabase RPC-ээр шалгана.
 * Бичилт: `ubzamch_sync_events_v2` RPC (CRON_SECRET-ийн hash-аар хамгаалагдсан). Эх сурвалжаас
 *   алга болсон автомат мөрүүдийг нууна; админы зассан / гараар нэмсэн мөрд хүрэхгүй.
 */
import { fillPctFromObject, formatSeatDiagnostic, occupancyFromPct, occupancyFromStats, scanSeatJson, type SeatProbe } from './_seats.js';
import { isUpcomingPayload, mapUpcomingV3, type UpcomingResult } from './_upcoming.js';

const SOURCE_URL = 'https://ticket.mn/v1/upcoming_v3/';
const UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';

/** Суудлын дүүргэлтийг зөвхөн ойрын 24 цагийн үзвэрт, нэг синкт дээд тал нь 15 үзвэрт шалгана. */
const SEAT_WINDOW_MS = 24 * 3_600_000;
const MAX_SEAT_SESSIONS = 15;
const MAX_SEAT_REQUESTS = 18;
/** Нийтэд (нэвтрэлтгүй) нээлттэй байж болох суудлын endpoint-ууд, туршиж үзэх дарааллаар. */
const SEAT_ENDPOINTS = [
  (id: string) => `https://ticket.mn/v1/eventdates/${id}/mixed-seatmap/`,
  (id: string) => `https://ticket.mn/v1/upcoming_v3/d/${id}/`,
];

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
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`Supabase ${fn}: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
  return (await res.json()) as T;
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

/** Эх сурвалжийг татна. Амжилтгүй бол алдааны тайлбар буцаана. */
async function fetchUpcoming(): Promise<{ json: unknown; error: string | null }> {
  try {
    const res = await fetch(SOURCE_URL, {
      headers: {
        'User-Agent': UA,
        Accept: 'application/json',
        'Accept-Language': 'mn-MN,mn;q=0.9,en;q=0.6',
        Referer: 'https://ticket.mn/',
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) return { json: null, error: `ticket.mn HTTP ${res.status} буцаалаа` };
    const text = await res.text();
    try {
      return { json: JSON.parse(text), error: null };
    } catch {
      return { json: null, error: `ticket.mn JSON биш хариу буцаалаа: ${text.slice(0, 80).replace(/\s+/g, ' ')}` };
    }
  } catch (err) {
    return { json: null, error: `ticket.mn руу хүрч чадсангүй: ${err instanceof Error ? err.name : String(err)}` };
  }
}

interface SeatOutcome {
  checked: number;
  filled: number;
  note: string | null;
  diagnostic: string | null;
}

/**
 * Өнөөдрийн (ойрын 24 цагийн) суудалтай үзвэрүүдийн дүүргэлтийг нийтийн endpoint-оос уншиж,
 * мөрүүдийн `fill_pct` / `crowd_estimate`-ийг ТОЙМОЛСОН утгаар шинэчилнэ.
 *  - 401 / 403 буцаасан endpoint-ийг тэр дор нь орхино (нэвтрэлт тойрохгүй).
 *  - Эхний 3 хүртэл үзвэр дээр аль endpoint ажилладгийг тогтоож, бусдад нь нэг нэг хүсэлт илгээнэ.
 */
async function enrichSeats(mapped: UpcomingResult, now: number): Promise<SeatOutcome> {
  const rowById = new Map(mapped.rows.map((r) => [r.external_id, r]));
  const targets = mapped.sessions
    .filter((x) => !x.mapless && x.endMs > now && x.startMs <= now + SEAT_WINDOW_MS && rowById.get(x.externalId)?.fill_pct === null)
    .sort((a, b) => a.startMs - b.startMs)
    .slice(0, MAX_SEAT_SESSIONS);
  const out: SeatOutcome = { checked: targets.length, filled: 0, note: null, diagnostic: null };
  if (targets.length === 0) return out;

  let requests = 0;
  const dead = new Set<number>();
  let authBlocked = false;
  const probes: SeatProbe[] = [];
  const done = new Set<string>();

  const read = async (url: string): Promise<{ status: number | string; json: unknown; text: string }> => {
    requests++;
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': UA, Accept: 'application/json', 'Accept-Language': 'mn-MN,mn;q=0.9,en;q=0.6', Referer: 'https://ticket.mn/' },
        redirect: 'follow',
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) return { status: res.status, json: undefined, text: '' };
      const text = await res.text();
      try {
        return { status: res.status, json: JSON.parse(text), text };
      } catch {
        return { status: `${res.status} (JSON биш)`, json: undefined, text: text.slice(0, 300) };
      }
    } catch (err) {
      return { status: err instanceof Error ? err.name : 'алдаа', json: undefined, text: '' };
    }
  };

  const apply = (target: (typeof targets)[number], json: unknown, scan = scanSeatJson(json)): boolean => {
    const row = rowById.get(target.externalId);
    if (!row) return false;
    const pct = json && typeof json === 'object' && !Array.isArray(json) ? fillPctFromObject(json as Record<string, unknown>) : null;
    const occ = scan.stats ? occupancyFromStats(scan.stats, target.capacity) : pct !== null ? occupancyFromPct(pct, target.capacity) : null;
    if (!occ) return false;
    row.fill_pct = occ.fillPct;
    row.crowd_estimate = occ.crowd;
    done.add(target.externalId);
    out.filled++;
    return true;
  };

  // 1) Аль endpoint суудлын мэдээлэл өгдгийг эхний цөөн үзвэр дээр тогтооно.
  let endpoint: ((id: string) => string) | null = null;
  for (const [n, sample] of targets.slice(0, 3).entries()) {
    for (const [i, make] of SEAT_ENDPOINTS.entries()) {
      if (dead.has(i) || requests >= MAX_SEAT_REQUESTS) continue;
      const url = make(sample.eventdateId);
      const r = await read(url);
      if (r.status === 401 || r.status === 403) {
        dead.add(i);
        authBlocked = true;
      }
      const scan = r.json === undefined ? undefined : scanSeatJson(r.json);
      if (n === 0) {
        probes.push({
          url,
          status: r.status,
          keys: r.json && typeof r.json === 'object' ? (Array.isArray(r.json) ? ['(array)'] : Object.keys(r.json)) : undefined,
          scan,
          snippet: r.json !== undefined ? JSON.stringify(Array.isArray(r.json) ? r.json[0] : r.json)?.slice(0, 300) : r.text,
        });
      }
      if (r.json !== undefined && apply(sample, r.json, scan)) {
        endpoint = make;
        break;
      }
    }
    if (endpoint || dead.size === SEAT_ENDPOINTS.length) break;
  }

  // 2) Үлдсэн үзвэрүүдэд нэг нэг хүсэлт (зэрэг 3).
  if (endpoint) {
    const make = endpoint;
    const rest = targets.filter((x) => !done.has(x.externalId));
    let next = 0;
    await Promise.all(
      Array.from({ length: Math.min(3, rest.length) }, async () => {
        while (next < rest.length && requests < MAX_SEAT_REQUESTS) {
          const target = rest[next++];
          const r = await read(make(target.eventdateId));
          if (r.json !== undefined) apply(target, r.json);
        }
      }),
    );
  }

  if (out.filled > 0) out.note = `Суудлын дүүргэлт: 24 цагийн доторх ${targets.length} үзвэрээс ${out.filled}-д тооцов`;
  else {
    out.note = authBlocked
      ? 'Суудлын мэдээлэл нэвтрэлт шаардаж байна (401/403) — алгасав, газрын анхдагч тоог ашиглана'
      : `Суудлын дүүргэлт тооцож чадсангүй (24 цагийн доторх ${targets.length} үзвэр) — газрын анхдагч тоог ашиглана`;
    out.diagnostic = formatSeatDiagnostic(targets[0].eventdateId, probes);
  }
  return out;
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
  const source = await fetchUpcoming();
  let fatal = source.error;
  let mapped: ReturnType<typeof mapUpcomingV3> | null = null;

  if (!fatal) {
    if (!isUpcomingPayload(source.json)) {
      const keys = source.json && typeof source.json === 'object' ? Object.keys(source.json).slice(0, 12).join(', ') : typeof source.json;
      fatal = `upcoming_v3-ийн бүтэц өөрчлөгдсөн байна (events / eventdates алга). Түлхүүрүүд: ${keys}`;
    } else {
      mapped = mapUpcomingV3(source.json, Date.now());
      if (mapped.rows.length === 0) {
        fatal = `Удахгүй болох УБ-ын үзвэр олдсонгүй (eventdates: ${mapped.stats.eventdates}, өнгөрсөн: ${mapped.stats.past}, орон нутаг / гадаад: ${mapped.stats.outside}, хүчингүй: ${mapped.stats.invalid})`;
      }
    }
  }

  const rows = mapped?.rows ?? [];
  const notes: string[] = [];
  let seats: SeatOutcome = { checked: 0, filled: 0, note: null, diagnostic: null };
  if (mapped && rows.length > 0) {
    try {
      seats = await enrichSeats(mapped, Date.now());
    } catch (err) {
      seats.note = `Суудлын шалгалт алдаатай: ${err instanceof Error ? err.message : String(err)}`;
    }
    if (seats.note) notes.push(seats.note);
    if (mapped.unmapped.length) notes.push(`Байршил шалгах (${mapped.unmapped.length}): ${mapped.unmapped.slice(0, 25).join(', ')}`);
    if (mapped.outsideVenues.length) notes.push(`Орон нутаг / гадаад гэж алгассан (${mapped.stats.outside}): ${mapped.outsideVenues.slice(0, 12).join(', ')}`);
  }
  const logText = [[fatal, ...notes].filter(Boolean).join(' | '), seats.diagnostic].filter(Boolean).join('\n') || null;

  try {
    const saved = await rpc<{ ok: boolean; status: string; upserted: number; skipped: number; deactivated: number }>(
      'ubzamch_sync_events_v2',
      {
        p_secret: secret,
        p_source: 'ticket.mn',
        p_events: rows,
        p_fetched: fatal && !mapped ? 0 : 1,
        p_error: logText,
        // Зөвхөн эрүүл хариутай үед хуучирсан мөрүүдийг нууна.
        p_replace: !fatal,
      },
    );
    const ok = !fatal && saved.status === 'ok';
    res.status(200).json({
      ok,
      status: saved.status,
      upserted: saved.upserted,
      deactivated: saved.deactivated,
      skippedOutside: mapped?.stats.outside ?? 0,
      unmapped: mapped?.unmapped ?? [],
      seatChecked: seats.checked,
      seatFilled: seats.filled,
      summary: ok
        ? `Дууслаа: ${rows.length} удахгүй болох УБ үзвэр хадгаллаа (${mapped?.stats.outside ?? 0} орон нутаг / гадаад алгассан${saved.deactivated ? `, ${saved.deactivated} хуучирсан мөр нуусан` : ''})`
        : `Амжилтгүй: ${fatal ?? 'хадгалах үед алдаа гарлаа'}`,
      // Амжилттай үед зөвхөн анхаарах зүйлс; амжилтгүй үед шалтгаан.
      error: ok ? ([...notes, seats.diagnostic].filter(Boolean).join('\n') || null) : (fatal ?? 'Хадгалах үед алдаа гарлаа'),
    });
  } catch (err) {
    res.status(502).json({
      ok: false,
      status: 'error',
      upserted: 0,
      summary: 'Амжилтгүй: хадгалж чадсангүй',
      error: `Хадгалж чадсангүй: ${err instanceof Error ? err.message : String(err)}${fatal ? `\n${fatal}` : ''}`,
    });
  }
}
