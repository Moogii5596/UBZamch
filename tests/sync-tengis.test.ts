import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import handler from '../api/sync-tengis';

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
const html = (body: string) => new Response(body, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });

describe('/api/sync-tengis', () => {
  let rpcCalls: { fn: string; args: Record<string, unknown> }[];
  let outbound: { url: string; method: string }[];
  let site: Record<string, () => Response>;

  beforeEach(() => {
    rpcCalls = [];
    outbound = [];
    process.env.CRON_SECRET = 'cron-secret';
    process.env.VITE_SUPABASE_URL = 'https://db.example';
    process.env.VITE_SUPABASE_ANON_KEY = 'anon';
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-28T10:00:00+08:00'));
    site = {
      '/robots.txt': () => new Response('User-agent: *\nDisallow: /admin\n', { status: 200 }),
      '/': () => html('<a href="/schedule">Цагийн хуваарь</a><a href="/login">Нэвтрэх</a><a href="/order/seat/1">Суудал</a><script src="/static/app.js"></script><main>Тавтай морил</main>'),
      '/schedule': () =>
        html(`<h2>Цагийн хуваарь</h2>
          <div><h3>Дуна 3</h3><span>155 мин</span><a>11:00</a><a>19:00</a></div>
          <div><h3>Аватар</h3><span>160 мин</span><a>18:55</a><a>22:00</a></div>
          <div><h3>Хүүхэлдэй</h3><span>90 мин</span><a>14:30</a></div>`),
    };

    vi.stubGlobal('fetch', async (input: string, init?: { body?: string; method?: string }) => {
      const url = String(input);
      if (url.startsWith('https://db.example/rest/v1/rpc/')) {
        const fn = url.split('/rpc/')[1];
        const args = JSON.parse(init?.body ?? '{}') as Record<string, unknown>;
        rpcCalls.push({ fn, args });
        if (fn === 'ubzamch_admin_ping') return Response.json(args.p_admin_pin === '221617' ? { ok: true } : { ok: false, error: 'Админ PIN буруу байна' });
        const list = args.p_events as unknown[];
        return Response.json({ ok: true, status: list.length ? 'ok' : args.p_error ? 'error' : 'empty', upserted: list.length, skipped: 0, deactivated: args.p_replace ? 2 : 0 });
      }
      outbound.push({ url, method: init?.method ?? 'GET' });
      const u = new URL(url);
      if (u.origin !== 'https://tengis.mn') return new Response('', { status: 599 });
      return (site[u.pathname + u.search] ?? site[u.pathname] ?? (() => new Response('', { status: 404 })))();
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  const sync = () => rpcCalls.find((c) => c.fn === 'ubzamch_sync_events_v2')!;

  it('requires the cron secret or the admin PIN', async () => {
    expect((await run({ method: 'GET' })).status).toBe(401);
    expect((await run({ method: 'POST', body: { adminPin: '000000' } })).status).toBe(401);
    expect(outbound).toHaveLength(0);
    expect((await run({ method: 'POST', body: { adminPin: '221617' } })).body.ok).toBe(true);
  });

  it('builds exit waves for the Tengis venue and syncs them under its own source', async () => {
    const out = await run({ method: 'GET', headers: CRON });
    expect(out.body).toMatchObject({ ok: true, upserted: 2, deactivated: 2, requests: 3, showtimes: 5, unmapped: [] });
    expect(out.body.summary).toBe('Дууслаа: 5 үзвэрээс 2 тарах давалгаа хадгаллаа (өдрийн ганц танхимын 2-г хассан, 2 хуучирсан мөр нуусан)');
    expect(String(out.body.error)).toContain('Кинонууд (3): Дуна 3, Аватар, Хүүхэлдэй');

    // Зөвхөн tengis.mn эх сурвалжаар, зөвхөн өөрийн мөрүүдийг сольж бичнэ.
    expect(sync().args).toMatchObject({ p_source: 'tengis.mn', p_replace: true, p_secret: 'cron-secret' });
    const rows = sync().args.p_events as Record<string, unknown>[];
    expect(rows.map((r) => [r.external_id, r.title, r.crowd_estimate])).toEqual([
      // 19:00 + 155 + 10 = 21:45 ; 18:55 + 160 + 10 = 21:45 → 2 танхим зэрэг
      ['tengis:main:2026-11-28T21:45+08:00', '2 танхим зэрэг тарна (Дуна 3, Аватар)', 160],
      // 22:00 + 160 + 10 = 00:50
      ['tengis:main:2026-11-29T00:50+08:00', 'Аватар', 80],
    ]);
    expect(rows.every((r) => r.venue === 'Тэнгис кино театр' && r.lat === 47.9244 && r.lng === 106.906 && r.category === 'Кино')).toBe(true);
    expect(rows.every((r) => String(r.external_id).startsWith('tengis:'))).toBe(true);
  });

  it('only makes polite GETs to public tengis.mn pages, never private ones', async () => {
    await run({ method: 'GET', headers: CRON });
    expect(outbound.map((o) => o.url)).toEqual(['https://tengis.mn/robots.txt', 'https://tengis.mn/', 'https://tengis.mn/schedule']);
    expect(outbound.every((o) => o.method === 'GET')).toBe(true);
    expect(outbound.some((o) => /login|order|seat/.test(o.url))).toBe(false);
  });

  it('never exceeds six requests', async () => {
    site['/'] = () => html(Array.from({ length: 20 }, (_, i) => `<a href="/movies/${i}">Кино ${i}</a>`).join(''));
    const out = await run({ method: 'GET', headers: CRON });
    expect(outbound).toHaveLength(6);
    expect(out.body.requests).toBe(6);
    expect(out.body.ok).toBe(false);
  });

  it('respects robots.txt', async () => {
    site['/robots.txt'] = () => new Response('User-agent: *\nDisallow: /\n', { status: 200 });
    const out = await run({ method: 'GET', headers: CRON });
    expect(out.body.ok).toBe(false);
    expect(String(out.body.error)).toContain('robots.txt');
    expect(outbound.map((o) => o.url)).toEqual(['https://tengis.mn/robots.txt']);
    expect(sync().args).toMatchObject({ p_replace: false, p_events: [] });

    rpcCalls.length = 0;
    outbound.length = 0;
    site['/robots.txt'] = () => new Response('User-agent: *\nDisallow: /schedule\n', { status: 200 });
    await run({ method: 'GET', headers: CRON });
    expect(outbound.some((o) => o.url.endsWith('/schedule'))).toBe(false);
  });

  it('returns a one-shot diagnostic and hides nothing when no showtimes parse', async () => {
    site['/'] = () => html('<div id="root"></div><script src="/static/js/main.abc.js"></script><script>window.cfg={api:"/api/v2/schedule/today"}</script>');
    site['/api/v2/schedule/today'] = () => Response.json({ success: true, result: [{ kino: 'Дуна 3', tsag: '19:00' }] });
    const out = await run({ method: 'GET', headers: CRON });
    const error = String(out.body.error);
    expect(out.body.ok).toBe(false);
    expect(out.body.summary).toBe('Амжилтгүй: tengis.mn-ээс киноны цагийн хуваарь задалж чадсангүй');
    expect(error).toContain('[Tengis оношилгоо]');
    expect(error).toContain('Сайтын төрөл: SPA');
    expect(error).toContain('GET tengis.mn/ → 200 | text/html');
    expect(error).toContain('GET tengis.mn/api/v2/schedule/today → 200 | application/json');
    expect(error).toContain('Олдсон хуваарь / API URL: tengis.mn/api/v2/schedule/today');
    expect(error).toContain("js/main.abc.js");
    expect(error).toContain('{"success":true,"result":[{"kino":"Дуна 3","tsag":"19:00"}]}');
    expect(error.length).toBeLessThanOrEqual(3200);
    expect(sync().args).toMatchObject({ p_source: 'tengis.mn', p_replace: false, p_events: [] });
    expect(String(sync().args.p_error)).toContain('[Tengis оношилгоо]');
  });

  it('reports extra branches under "Байршил шалгах" without pinning them', async () => {
    site['/'] = () => html('<script>fetch("/api/schedule")</script>');
    site['/api/schedule'] = () =>
      Response.json([
        { movie: { title: 'Дуна 3', duration: 155 }, start_time: '2026-11-28 19:00', hall: '1', cinema: 'Тэнгис кино театр' },
        { movie: { title: 'Аватар', duration: 160 }, start_time: '2026-11-28 20:00', hall: '1', cinema: 'Tengis Hunnu Mall' },
      ]);
    const out = await run({ method: 'GET', headers: CRON });
    expect(out.body).toMatchObject({ ok: true, upserted: 1, unmapped: ['Tengis Hunnu Mall'] });
    expect(String(out.body.error)).toContain('Байршил шалгах (1): Tengis Hunnu Mall');
    expect((sync().args.p_events as { title: string }[]).map((r) => r.title)).toEqual(['Дуна 3']);
  });
});
