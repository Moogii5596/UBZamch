import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import handler from '../api/sync-ticketmn';

const HOME = '<a href="/event/3353">Барилдаан</a><a href="/event/3360">Концерт</a><a href="/event/3353">давхар</a>';
const page = (title: string, venue: string, when: string, extra = '') =>
  `<h1>${title}</h1><p>Хаана: ${venue}</p><p>Хэзээ: ${when}</p>${extra}`;

interface Captured {
  status: number;
  body: Record<string, unknown>;
}

function run(req: { method: string; headers?: Record<string, string>; body?: unknown }): Promise<Captured> {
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
    void handler({ method: req.method, headers: req.headers ?? {}, body: req.body }, res);
  });
}

describe('/api/sync-ticketmn', () => {
  let rpcCalls: { fn: string; args: Record<string, unknown> }[];
  let ticketCalls: string[];
  let homeStatus: number;

  beforeEach(() => {
    rpcCalls = [];
    ticketCalls = [];
    homeStatus = 200;
    process.env.CRON_SECRET = 'cron-secret';
    process.env.VITE_SUPABASE_URL = 'https://db.example';
    process.env.VITE_SUPABASE_ANON_KEY = 'anon';
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-27T12:00:00+08:00'));

    vi.stubGlobal('fetch', async (input: string, init?: { body?: string }) => {
      const url = String(input);
      const text = (status: number, body: string) => new Response(body, { status });
      if (url.startsWith('https://db.example/rest/v1/rpc/')) {
        const fn = url.split('/rpc/')[1];
        const args = JSON.parse(init?.body ?? '{}') as Record<string, unknown>;
        rpcCalls.push({ fn, args });
        if (fn === 'ubzamch_admin_ping') {
          return Response.json(args.p_admin_pin === '221617' ? { ok: true } : { ok: false, error: 'Админ PIN буруу байна' });
        }
        const events = args.p_events as unknown[];
        return Response.json({ ok: true, status: events.length ? 'ok' : args.p_error ? 'error' : 'empty', upserted: events.length, skipped: 0 });
      }
      ticketCalls.push(url);
      if (url.endsWith('/robots.txt')) return text(200, 'User-agent: *\nDisallow: /admin\n');
      if (url === 'https://ticket.mn/') return text(homeStatus, HOME);
      if (url.endsWith('/event/3353')) return text(200, page('Барилдаан', 'Монгол бөхийн өргөө', '2026.11.28 13:00', '<p>Үргэлжлэх хугацаа: 8 Цаг</p><p>Үзвэрийн төрөл: Бөхийн барилдаан</p>'));
      if (url.endsWith('/event/3360')) return text(200, page('Өнгөрсөн концерт', 'UB Palace', '2026.11.20 19:00'));
      return text(404, '');
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('rejects requests without the cron secret or a valid admin PIN', async () => {
    expect((await run({ method: 'GET' })).status).toBe(401);
    expect((await run({ method: 'GET', headers: { authorization: 'Bearer wrong' } })).status).toBe(401);
    const bad = await run({ method: 'POST', body: { adminPin: '000000' } });
    expect(bad.status).toBe(401);
    expect(bad.body.error).toBe('Админ PIN буруу байна');
    expect(ticketCalls).toHaveLength(0);
  });

  it('syncs upcoming events for the cron secret and skips past ones', async () => {
    const out = await run({ method: 'GET', headers: { authorization: 'Bearer cron-secret' } });
    expect(out.status).toBe(200);
    expect(out.body).toMatchObject({ ok: true, fetched: 2, parsed: 1, upserted: 1 });

    const sync = rpcCalls.find((c) => c.fn === 'ubzamch_sync_events')!;
    expect(sync.args.p_secret).toBe('cron-secret');
    expect(sync.args.p_fetched).toBe(2);
    expect(sync.args.p_events).toEqual([
      {
        external_id: 'ticketmn:3353:2026-11-28T13:00+08:00',
        title: 'Барилдаан',
        venue: 'Монгол бөхийн өргөө',
        lat: 47.9177,
        lng: 106.9422,
        crowd_estimate: 2500,
        starts_at: '2026-11-28T13:00:00+08:00',
        duration_minutes: 480,
        category: 'Бөхийн барилдаан',
        ticket_url: 'https://ticket.mn/event/3353',
        needs_review: false,
      },
    ]);
    // давхардсан холбоосыг нэг л удаа татна
    expect(ticketCalls.filter((u) => u.includes('/event/'))).toHaveLength(2);
  });

  it('accepts a valid admin PIN via POST', async () => {
    const out = await run({ method: 'POST', body: JSON.stringify({ adminPin: '221617' }) });
    expect(out.status).toBe(200);
    expect(out.body.upserted).toBe(1);
  });

  it('runs SPA discovery when the home page is a JS shell', async () => {
    const shell = '<!doctype html><title>Ticket.mn</title><div id="root"></div><script type="module" crossorigin src="/assets/index-abc123.js"></script><script src="https://www.googletagmanager.com/gtag/js?id=G-1"></script>';
    const bundle = 'const c={baseURL:"https://api.ticket.mn/v1"};fetch(c.baseURL+"/events/upcoming");fetch(`/api/event/${id}`);const i="/assets/logo.png";';
    const original = globalThis.fetch;
    vi.stubGlobal('fetch', async (input: string, init?: { body?: string }) => {
      const url = String(input);
      if (url === 'https://ticket.mn/') return new Response(shell, { status: 200 });
      if (url === 'https://ticket.mn/sitemap.xml') return new Response('<urlset><url><loc>https://ticket.mn/event/3353</loc></url></urlset>', { status: 200 });
      if (url === 'https://ticket.mn/assets/index-abc123.js') return new Response(bundle, { status: 200 });
      return original(input, init);
    });
    const out = await run({ method: 'GET', headers: { authorization: 'Bearer cron-secret' } });
    const error = String(out.body.error);
    expect(out.body.ok).toBe(false);
    expect(error).toContain('[SPA оношилгоо]');
    expect(error).toContain('sitemap.xml: 200 → /event/3353');
    expect(error).toContain('/assets/index-abc123.js');
    expect(error).toContain('baseURL=https://api.ticket.mn/v1');
    expect(error).toContain('/events/upcoming');
    expect(error).not.toContain('logo.png');
    expect(error.length).toBeLessThanOrEqual(1900);
    const sync = rpcCalls.find((c) => c.fn === 'ubzamch_sync_events')!;
    expect(String(sync.args.p_error)).toContain('api.ticket.mn');
  });

  it('logs a diagnostic when the home page is blocked', async () => {
    homeStatus = 403;
    const out = await run({ method: 'GET', headers: { authorization: 'Bearer cron-secret' } });
    expect(out.body.ok).toBe(false);
    expect(String(out.body.error)).toContain('HTTP 403');
    const sync = rpcCalls.find((c) => c.fn === 'ubzamch_sync_events')!;
    expect(sync.args.p_events).toEqual([]);
    expect(String(sync.args.p_error)).toContain('HTTP 403');
  });
});
