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
  describe('today-only seat occupancy', () => {
    // now = 2026-11-28 10:00 УБ. Өнөөдрийн 3 үзвэр, 2 хоногийн дараах 6 үзвэр, зураглалгүй 1.
    const today = [
      { id: 501, event_id: 3300, date: '2026-11-28T19:00:00+08:00', palace: 'UB Palace', seatmap_type: 'seatmap' },
      { id: 502, event_id: 3301, date: '2026-11-28T20:00:00+08:00', palace: 'Улсын драмын эрдмийн театр', seatmap_type: 'seatmap' },
      { id: 503, event_id: 3302, date: '2026-11-29T09:00:00+08:00', palace: 'UG Arena', seatmap_type: 'no_seatmap' },
      { id: 504, event_id: 3303, date: '2026-11-28T21:00:00+08:00', palace: 'Монгол бөхийн өргөө' },
    ];
    const later = Array.from({ length: 6 }, (_, i) => ({ id: 600 + i, event_id: 3304 + i, date: '2026-11-30T19:00:00+08:00', palace: 'UB Palace' }));
    const seatmap = (sold: number, free: number) => ({
      sectors: [{ rows: [{ seats: [...Array.from({ length: sold }, (_, i) => ({ row: 1, number: i, status: 'sold' })), ...Array.from({ length: free }, (_, i) => ({ row: 2, number: i, status: 'available' }))] }] }],
    });
    let seatResponse: (url: string) => Response;

    beforeEach(() => {
      upstream = () => Response.json({ events: events(10), eventdates: [...today, ...later], hall: [], categories: [] });
      const original = globalThis.fetch;
      vi.stubGlobal('fetch', async (input: string, init?: { body?: string; headers?: Record<string, string> }) => {
        const url = String(input);
        if (/ticket\.mn\/v1\/(?:eventdates\/\d+\/mixed-seatmap|upcoming_v3\/d\/\d+)\/$/.test(url)) {
          outbound.push({ url, headers: init?.headers ?? {} });
          return seatResponse(url);
        }
        return original(input, init);
      });
    });

    const synced = () => rpcCalls.find((c) => c.fn === 'ubzamch_sync_events_v2')!.args.p_events as { external_id: string; fill_pct: number | null; crowd_estimate: number | null }[];
    const rowOf = (eventId: number) => synced().find((e) => e.external_id.startsWith(`ticketmn:${eventId}:`))!;

    it('reads seats only for seated sessions within 24 hours and stores rounded values', async () => {
      seatResponse = (url) => {
        if (url.includes('/eventdates/501/')) return Response.json(seatmap(1583, 517));
        if (url.includes('/eventdates/502/')) return Response.json(seatmap(120, 480));
        if (url.includes('/eventdates/504/')) return Response.json(seatmap(700, 1800));
        return new Response('', { status: 404 });
      };
      const out = await run({ method: 'GET', headers: CRON });
      expect(out.body).toMatchObject({ ok: true, seatChecked: 3, seatFilled: 3 });
      expect(rowOf(3300)).toMatchObject({ fill_pct: 75, crowd_estimate: 1600 });
      expect(rowOf(3301)).toMatchObject({ fill_pct: 20, crowd_estimate: 120 });
      expect(rowOf(3303)).toMatchObject({ fill_pct: 30, crowd_estimate: 700 });
      // Зураглалгүй үзвэр: газрын анхдагч тоо. Хол байгаа үзвэр: шалгаагүй.
      expect(rowOf(3302)).toMatchObject({ fill_pct: null, crowd_estimate: 3000 });
      expect(rowOf(3304)).toMatchObject({ fill_pct: null, crowd_estimate: 2000 });
      const seatCalls = outbound.map((o) => o.url).filter((u) => u.includes('seatmap') || u.includes('/d/'));
      expect(seatCalls.sort()).toEqual([
        'https://ticket.mn/v1/eventdates/501/mixed-seatmap/',
        'https://ticket.mn/v1/eventdates/502/mixed-seatmap/',
        'https://ticket.mn/v1/eventdates/504/mixed-seatmap/',
      ]);
      expect(String(out.body.error)).toContain('Суудлын дүүргэлт: 24 цагийн доторх 3 үзвэрээс 3-д тооцов');
      // Яг зарагдсан тоо хаана ч гарахгүй.
      expect(JSON.stringify(out.body) + JSON.stringify(synced())).not.toMatch(/1583|517/);
    });

    it('stops at 401/403 and keeps venue defaults, with a one-session diagnostic', async () => {
      seatResponse = (url) => new Response('{"detail":"Authentication credentials were not provided."}', { status: url.includes('seatmap') ? 401 : 403 });
      const out = await run({ method: 'GET', headers: CRON });
      expect(out.body).toMatchObject({ ok: true, seatChecked: 3, seatFilled: 0 });
      expect(rowOf(3300)).toMatchObject({ fill_pct: null, crowd_estimate: 2000 });
      const seatCalls = outbound.map((o) => o.url).filter((u) => u.includes('seatmap') || u.includes('/d/'));
      // Нэг үзвэр дээр хоёр endpoint-ийг нэг нэг удаа асуугаад л зогсоно.
      expect(seatCalls).toEqual(['https://ticket.mn/v1/eventdates/501/mixed-seatmap/', 'https://ticket.mn/v1/upcoming_v3/d/501/']);
      const error = String(out.body.error);
      expect(error).toContain('нэвтрэлт шаардаж байна (401/403)');
      expect(error).toContain('[Суудлын оношилгоо] eventdate id=501');
      expect(error).toContain('GET ticket.mn/v1/eventdates/501/mixed-seatmap/ → 401');
      expect(error).toContain('GET ticket.mn/v1/upcoming_v3/d/501/ → 403');
    });

    it('prints the status distribution and one seat when statuses cannot be classified', async () => {
      seatResponse = (url) =>
        url.includes('seatmap')
          ? Response.json({ data: Array.from({ length: 60 }, (_, i) => ({ row: 1, number: i, status: i < 40 ? 2 : 1, price: 30000 })) })
          : Response.json({ id: 501, palace: 'UB Palace', seatmap_type: 'seatmap' });
      const out = await run({ method: 'GET', headers: CRON });
      expect(out.body).toMatchObject({ ok: true, seatFilled: 0 });
      const error = String(out.body.error);
      expect(error).toContain('[Суудлын оношилгоо] eventdate id=501');
      expect(error).toContain('→ 200 | keys: data | суудлын объект: 60 (status=2:40, status=1:20)');
      expect(error).toContain('нэг суудал: {"row":1,"number":0,"status":2,"price":30000}');
      expect(error).toContain('GET ticket.mn/v1/upcoming_v3/d/501/ → 200 | keys: id,palace,seatmap_type');
      // Тайлагдаагүй тул 3 хүртэл үзвэрээр туршаад зогсоно (үзвэр бүрт 2 endpoint).
      expect(outbound.filter((o) => o.url.includes('seatmap') || o.url.includes('/d/')).length).toBeLessThanOrEqual(6);
    });

    it('never checks more than 15 sessions in one sync', async () => {
      const many = Array.from({ length: 30 }, (_, i) => ({ id: 700 + i, event_id: 3300 + (i % 10), date: `2026-11-28T${String(11 + (i % 12)).padStart(2, '0')}:${i < 12 ? '00' : i < 24 ? '15' : '30'}:00+08:00`, palace: 'UB Palace' }));
      upstream = () => Response.json({ events: events(10), eventdates: many, hall: [], categories: [] });
      seatResponse = () => Response.json(seatmap(300, 300));
      const out = await run({ method: 'GET', headers: CRON });
      expect(out.body).toMatchObject({ seatChecked: 15, seatFilled: 15 });
      expect(outbound.filter((o) => o.url.includes('seatmap')).length).toBe(15);
      expect(synced().filter((e) => e.fill_pct !== null)).toHaveLength(15);
    });
  });
});
