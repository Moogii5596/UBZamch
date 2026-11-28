import { vi } from 'vitest';

export interface Captured {
  status: number;
  body: Record<string, unknown>;
}

type Handler = (req: { method: string; headers: Record<string, string>; body?: unknown }, res: never) => unknown;

export function run(handler: Handler, req: { method: string; headers?: Record<string, string>; body?: unknown }): Promise<Captured> {
  return new Promise((resolve) => {
    let status = 200;
    const res = {
      status(code: number) {
        status = code;
        return res;
      },
      json(body: unknown) {
        resolve({ status, body: body as Record<string, unknown> });
      },
      setHeader() {},
    };
    void handler({ method: req.method, headers: req.headers ?? {}, body: req.body }, res as never);
  });
}

export const CRON = { authorization: 'Bearer cron-secret' };
export const NOW = Date.parse('2026-11-28T10:00:00+08:00');
export const html = (body: string) => new Response(body, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });

/** Next.js App Router хуудас: өгөгдөл `self.__next_f.push([1,"…"])` flight мөрүүдэд, хэд хэдэн хэсэгт хуваагдсан. */
export function rscPage(rows: unknown[], body = ''): string {
  const flight = rows.map((r, i) => `${(i + 2).toString(16)}:${JSON.stringify(r)}\n`).join('');
  const mid = Math.floor(flight.length / 2);
  const push = (s: string) => `<script>self.__next_f.push([1,${JSON.stringify(s).replace(/</g, '\\u003c')}])</script>`;
  return `<html><body>${body}<script>(self.__next_f=self.__next_f||[]).push([0])</script>${push('1:"$Sreact.fragment"\n')}${push(flight.slice(0, mid))}${push(flight.slice(mid))}</body></html>`;
}

export interface World {
  rpcCalls: { fn: string; args: Record<string, unknown> }[];
  outbound: { url: string; method: string }[];
  site: Record<string, () => Response>;
}

/** Supabase RPC болон гадны сайтыг дуурайсан fetch. `origins`-оос бусад хост 599 буцаана. */
export function stubWorld(origins: string[], now: number = NOW): World {
  const w: World = { rpcCalls: [], outbound: [], site: {} };
  process.env.CRON_SECRET = 'cron-secret';
  process.env.VITE_SUPABASE_URL = 'https://db.example';
  process.env.VITE_SUPABASE_ANON_KEY = 'anon';
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(now));
  vi.stubGlobal('fetch', async (input: string, init?: { body?: string; method?: string }) => {
    const url = String(input);
    if (url.startsWith('https://db.example/rest/v1/rpc/')) {
      const fn = url.split('/rpc/')[1];
      const args = JSON.parse(init?.body ?? '{}') as Record<string, unknown>;
      w.rpcCalls.push({ fn, args });
      if (fn === 'ubzamch_admin_ping') return Response.json(args.p_admin_pin === '221617' ? { ok: true } : { ok: false, error: 'Админ PIN буруу байна' });
      const list = args.p_events as unknown[];
      return Response.json({ ok: true, status: list.length ? 'ok' : args.p_error ? 'error' : 'empty', upserted: list.length, skipped: 0, deactivated: args.p_replace ? 1 : 0 });
    }
    w.outbound.push({ url, method: init?.method ?? 'GET' });
    const u = new URL(url);
    if (!origins.includes(u.origin)) return new Response('', { status: 599 });
    const key = origins.length > 1 ? u.origin + u.pathname : u.pathname;
    return (w.site[key + u.search] ?? w.site[key] ?? (() => new Response('', { status: 404 })))();
  });
  return w;
}

export function unstubWorld(): void {
  vi.unstubAllGlobals();
  vi.useRealTimers();
}
