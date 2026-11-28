import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import handler from '../api/sync-ticketmn';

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

const CRON = { authorization: 'Bearer cron-secret' };
const events = (n: number) => Array.from({ length: n }, (_, i) => ({ id: 3300 + i, name: `Эвент ${i}`, duration: 2, duration_by: 'цаг', category: 1 }));
const dates = (n: number, palace = 'UB Palace') => Array.from({ length: n }, (_, i) => ({ id: 14000 + i, event_id: 3300 + i, hall_id: 1, date: '2026-11-29T19:00:00+08:00', palace }));

describe('/api/sync-ticketmn', () => {
  let rpcCalls: { fn: string; args: Record<string, unknown>; headers: Record<string, string> }[];
  let outbound: { url: string; headers: Record<string, string> }[];
  let upstream: () => Response;

  beforeEach(() => {
    rpcCalls = [];
    outbound = [];
    process.env.CRON_SECRET = 'cron-secret';
    process.env.VITE_SUPABASE_URL = 'https://db.example';
    process.env.VITE_SUPABASE_ANON_KEY = 'anon';
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-28T10:00:00+08:00'));
    upstream = () => Response.json({ events: events(6), eventdates: dates(6), hall: [{ id: 1, name: 'Их танхим' }], categories: [{ id: 1, name: 'Концерт' }], museums: [], museums_eds: [] });

    vi.stubGlobal('fetch', async (input: string, init?: { body?: string; headers?: Record<string, string> }) => {
      const url = String(input);
      if (url.startsWith('https://db.example/rest/v1/rpc/')) {
        const fn = url.split('/rpc/')[1];
        const args = JSON.parse(init?.body ?? '{}') as Record<string, unknown>;
        rpcCalls.push({ fn, args, headers: init?.headers ?? {} });
        if (fn === 'ubzamch_admin_ping') {
          return Response.json(args.p_admin_pin === '221617' ? { ok: true } : { ok: false, error: 'Админ PIN буруу байна' });
        }
        const list = args.p_events as unknown[];
        return Response.json({ ok: true, status: list.length ? 'ok' : args.p_error ? 'error' : 'empty', upserted: list.length, skipped: 0, deactivated: args.p_replace ? 3 : 0 });
      }
      outbound.push({ url, headers: init?.headers ?? {} });
      if (url === 'https://ticket.mn/v1/upcoming_v3/') return upstream();
      return new Response('', { status: 404 });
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
    expect(outbound).toHaveLength(0);
  });

  it('syncs with exactly one request to ticket.mn and replaces stale rows', async () => {
    const out = await run({ method: 'GET', headers: CRON });
    expect(out.status).toBe(200);
    expect(out.body).toMatchObject({
      ok: true,
      upserted: 6,
      deactivated: 3,
      skippedOutside: 0,
      unmapped: [],
      error: null,
      summary: 'Дууслаа: 6 удахгүй болох УБ үзвэр хадгаллаа (0 орон нутаг / гадаад алгассан, 3 хуучирсан мөр нуусан)',
    });
    expect(outbound.map((o) => o.url)).toEqual(['https://ticket.mn/v1/upcoming_v3/']);
    expect(outbound[0].headers).toMatchObject({ Accept: 'application/json', Referer: 'https://ticket.mn/' });

    const sync = rpcCalls.find((c) => c.fn === 'ubzamch_sync_events_v2')!;
    expect(sync.headers['Content-Profile']).toBe('ubzamch_api');
    expect(sync.args).toMatchObject({ p_secret: 'cron-secret', p_source: 'ticket.mn', p_replace: true, p_error: null, p_fetched: 1 });
    expect((sync.args.p_events as { external_id: string; venue: string }[])[0]).toMatchObject({
      external_id: 'ticketmn:3300:2026-11-29T19:00+08:00',
      venue: 'UB Palace',
      duration_minutes: 120,
      needs_review: false,
    });
  });

  it('accepts a valid admin PIN via POST', async () => {
    const out = await run({ method: 'POST', body: JSON.stringify({ adminPin: '221617' }) });
    expect(out.body).toMatchObject({ ok: true, upserted: 6 });
  });

  it('reports skipped provinces and unmapped venues in the summary notes', async () => {
    upstream = () =>
      Response.json({
        events: events(7),
        eventdates: [...dates(5), { id: 1, event_id: 3305, date: '2026-11-29T19:00:00+08:00', palace: 'Дархан-Уул аймгийн театр' }, { id: 2, event_id: 3306, date: '2026-11-29T19:00:00+08:00', palace: 'Шинэ заал' }],
        hall: [],
        categories: [],
      });
    const out = await run({ method: 'GET', headers: CRON });
    expect(out.body).toMatchObject({ ok: true, upserted: 6, skippedOutside: 1, unmapped: ['Шинэ заал'] });
    expect(out.body.summary).toContain('6 удахгүй болох УБ үзвэр хадгаллаа (1 орон нутаг / гадаад алгассан');
    expect(out.body.error).toBe('Байршил шалгах (1): Шинэ заал\nОрон нутаг / гадаад гэж алгассан (1): Дархан-Уул аймгийн театр');
    const sync = rpcCalls.find((c) => c.fn === 'ubzamch_sync_events_v2')!;
    expect(sync.args.p_error).toBe('Байршил шалгах (1): Шинэ заал | Орон нутаг / гадаад гэж алгассан (1): Дархан-Уул аймгийн театр');
    expect((sync.args.p_events as { venue: string }[]).some((e) => /Дархан/.test(e.venue))).toBe(false);
  });

  it.each([
    ['HTTP error', () => new Response('', { status: 503 }), 'ticket.mn HTTP 503'],
    ['non-JSON body', () => new Response('<!doctype html><html>', { status: 200 }), 'JSON биш хариу'],
    ['changed shape', () => Response.json({ data: [] }), 'бүтэц өөрчлөгдсөн'],
    ['no upcoming events', () => Response.json({ events: events(2), eventdates: dates(2).map((d) => ({ ...d, date: '2026-01-01T19:00:00+08:00' })) }), 'үзвэр олдсонгүй'],
  ])('never hides existing rows on a bad response: %s', async (_name, response, message) => {
    upstream = response;
    const out = await run({ method: 'GET', headers: CRON });
    expect(out.body.ok).toBe(false);
    expect(String(out.body.error)).toContain(message);
    expect(String(out.body.summary)).toContain('Амжилтгүй');
    const sync = rpcCalls.find((c) => c.fn === 'ubzamch_sync_events_v2')!;
    expect(sync.args.p_replace).toBe(false);
    expect(sync.args.p_events).toEqual([]);
    expect(String(sync.args.p_error)).toContain(message);
  });
});
