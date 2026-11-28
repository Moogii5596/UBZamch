/**
 * Синкийн function-уудын хуваалцдаг хэсэг: эрх шалгах, Supabase RPC дуудах.
 *
 * Эрх:  (1) Vercel Cron: `Authorization: Bearer $CRON_SECRET`
 *       (2) /admin-ийн товч: POST { adminPin } — PIN-г Supabase RPC-ээр шалгана.
 */
export const UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';

export interface Req {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
}
export interface Res {
  status: (code: number) => Res;
  json: (body: unknown) => void;
  setHeader: (name: string, value: string) => void;
}

export async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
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

/** Зөвшөөрөгдсөн бол null, үгүй бол татгалзсан шалтгаан. */
export async function authorize(req: Req): Promise<string | null> {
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

/** Эрхийг шалгаж, татгалзвал хариуг нь өөрөө илгээнэ. Үргэлжлүүлж болох бол true. */
export async function guard(req: Req, res: Res): Promise<boolean> {
  res.setHeader('Cache-Control', 'no-store');
  let denied: string | null;
  try {
    denied = await authorize(req);
  } catch (err) {
    res.status(502).json({ ok: false, error: err instanceof Error ? err.message : 'Алдаа гарлаа' });
    return false;
  }
  if (denied) {
    res.status(401).json({ ok: false, error: denied });
    return false;
  }
  return true;
}

export interface SavedSync {
  ok: boolean;
  status: string;
  upserted: number;
  skipped: number;
  deactivated: number;
}

/** Мөрүүдийг хадгалж, лог бичнэ. `replace` үед зөвхөн ТУХАЙН эх сурвалжийн хуучирсан автомат мөрүүд нуугдана. */
export function saveSync(source: string, rows: unknown[], fetched: number, logText: string | null, replace: boolean): Promise<SavedSync> {
  return rpc<SavedSync>('ubzamch_sync_events_v2', {
    p_secret: process.env.CRON_SECRET!,
    p_source: source,
    p_events: rows,
    p_fetched: fetched,
    p_error: logText,
    p_replace: replace,
  });
}
