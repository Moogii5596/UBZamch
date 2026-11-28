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
/** tengis.mn/film/{slug}-ийн бодит бүтэц: нэр · ангилал · салбар → огноо → цагууд · «Үргэлжлэх хугацаа:». */
const film = (title: string, branches: Record<string, Record<string, string[]>>, duration: string[]) =>
  `<html><head><title>${title} | Тэнгис</title></head><body><h1>${title}</h1><span>PG-13</span><span>Драм</span>${Object.entries(branches)
    .map(([b, days]) => `<h3>${b}</h3>${Object.entries(days).map(([d, ts]) => `<p>${d}</p>${ts.map((t) => `<button>${t}</button>`).join('')}`).join('')}`)
    .join('')}<div>Үргэлжлэх хугацаа:</div>${duration.map((x) => `<span>${x}</span>`).join('')}</body></html>`;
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
      '/': () =>
        html(`<a href="/film/zogsool">Zogsool</a><a href="/film/avatar">Аватар</a><a href="/film/zogsool">Zogsool</a><a href="/login">Нэвтрэх</a><a href="/order/seat/1">Суудал</a>
          <script id="__NEXT_DATA__" type="application/json">{"props":{"pageProps":{"films":[{"title":"Zogsool","slug":"zogsool"},{"title":"Аватар","slug":"avatar"}]}}}</script>`),
      '/film/zogsool': () => html(film('Zogsool', { 'Тэнгис 1': { '2026-11-28': ['11:00', '19:50'] }, 'Тэнгис Гэгээнтэн': { '2026-11-28': ['16:00'], '2026-11-29': ['16:30'] } }, ['1', 'цаг', '50', 'минут'])),
      '/film/avatar': () => html(film('Аватар', { 'Тэнгис 1': { '2026-11-28': ['19:00'] }, 'Тэнгис Гэгээнтэн': { '2026-11-28': ['15:10', '21:00'] } }, ['2', 'цаг', '40', 'минут'])),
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

  it('builds exit waves per branch from the film pages and syncs them under its own source', async () => {
    const out = await run({ method: 'GET', headers: CRON });
    expect(out.body).toMatchObject({ ok: true, upserted: 4, deactivated: 2, requests: 4, showtimes: 7, unmapped: [] });
    expect(out.body.summary).toBe(
      'Дууслаа: 7 үзвэрээс 4 тарах давалгаа хадгаллаа (Тэнгис кино театр: 1, Тэнгис Гэгээнтэн: 3; өдрийн ганц танхимын 1-г хассан, 2 хуучирсан мөр нуусан)',
    );
    expect(String(out.body.error)).toContain('Эх сурвалж: киноны хуудсууд');
    expect(String(out.body.error)).toContain('Кинонууд (2): Zogsool, Аватар');

    // Зөвхөн tengis.mn эх сурвалжаар, зөвхөн өөрийн мөрүүдийг сольж бичнэ.
    expect(sync().args).toMatchObject({ p_source: 'tengis.mn', p_replace: true, p_secret: 'cron-secret' });
    const rows = sync().args.p_events as Record<string, unknown>[];
    expect(rows.map((r) => [r.external_id, r.venue, r.title, r.crowd_estimate])).toEqual([
      // Гэгээнтэн: 16:00 + 110 + 10 = 18:00 ; 15:10 + 160 + 10 = 18:00 → 2 танхим зэрэг
      ['tengis:gegeenten:2026-11-28T18:00+08:00', 'Тэнгис Гэгээнтэн', '2 танхим зэрэг тарна (Zogsool, Аватар)', 160],
      // Тэнгис 1: 19:50 + 120 = 21:50 ; 19:00 + 170 = 21:50 → 2 танхим зэрэг
      ['tengis:main:2026-11-28T21:50+08:00', 'Тэнгис кино театр', '2 танхим зэрэг тарна (Zogsool, Аватар)', 160],
      // Гэгээнтэн: 21:00 + 170 = 23:50
      ['tengis:gegeenten:2026-11-28T23:50+08:00', 'Тэнгис Гэгээнтэн', 'Аватар', 80],
      // Гэгээнтэн маргааш: 16:30 + 120 = 18:30
      ['tengis:gegeenten:2026-11-29T18:30+08:00', 'Тэнгис Гэгээнтэн', 'Zogsool', 80],
    ]);
    expect(rows.filter((r) => r.venue === 'Тэнгис кино театр').every((r) => r.lat === 47.9228 && r.lng === 106.9048)).toBe(true);
    expect(rows.filter((r) => r.venue === 'Тэнгис Гэгээнтэн').every((r) => r.lat === 47.8977 && r.lng === 106.9089)).toBe(true);
    expect(rows.every((r) => r.category === 'Кино' && String(r.external_id).startsWith('tengis:'))).toBe(true);
  });

  it('finishes in a single page request when the home __NEXT_DATA__ already carries the schedule', async () => {
    const data = { props: { pageProps: { films: [{ title: 'Zogsool', duration: 110, slug: 'zogsool', schedules: [{ branch: 'Тэнгис 1', date: '2026-11-28', times: ['19:50'] }, { branch: 'Тэнгис Гэгээнтэн', date: '2026-11-28', times: ['20:00'] }] }] } } };
    site['/'] = () => html(`<a href="/film/zogsool">Zogsool</a><script id="__NEXT_DATA__" type="application/json">${JSON.stringify(data)}</script>`);
    const out = await run({ method: 'GET', headers: CRON });
    expect(out.body).toMatchObject({ ok: true, upserted: 2, requests: 2 });
    expect(outbound.map((o) => o.url)).toEqual(['https://tengis.mn/robots.txt', 'https://tengis.mn/']);
    expect(String(out.body.error)).toContain('Эх сурвалж: нүүр хуудасны __NEXT_DATA__');
    expect((sync().args.p_events as { external_id: string }[]).map((r) => r.external_id)).toEqual(['tengis:main:2026-11-28T21:50+08:00', 'tengis:gegeenten:2026-11-28T22:00+08:00']);
  });

  it('only makes polite GETs to public tengis.mn pages, never private ones', async () => {
    await run({ method: 'GET', headers: CRON });
    expect(outbound.map((o) => o.url).sort()).toEqual(['https://tengis.mn/', 'https://tengis.mn/film/avatar', 'https://tengis.mn/film/zogsool', 'https://tengis.mn/robots.txt']);
    expect(outbound.every((o) => o.method === 'GET')).toBe(true);
    expect(outbound.some((o) => /login|order|seat/.test(o.url))).toBe(false);
  });

  it('reads at most 25 film pages, at most 5 at a time', async () => {
    let active = 0;
    let peak = 0;
    site['/'] = () => html(Array.from({ length: 30 }, (_, i) => `<a href="/film/k${i}">Кино ${i}</a>`).join(''));
    const real = globalThis.fetch;
    vi.stubGlobal('fetch', async (input: string, init?: object) => {
      if (!String(input).includes('/film/')) return real(input, init);
      peak = Math.max(peak, ++active);
      await new Promise((r) => setTimeout(r, 5));
      active--;
      outbound.push({ url: String(input), method: 'GET' });
      return html(film(`Кино ${String(input).split('/film/k')[1]}`, { 'Тэнгис 1': { '2026-11-28': ['20:00'] } }, ['100', 'минут']));
    });
    const out = await run({ method: 'GET', headers: CRON });
    expect(outbound.filter((o) => o.url.includes('/film/'))).toHaveLength(25);
    expect(out.body.requests).toBe(27);
    expect(peak).toBeLessThanOrEqual(5);
    expect(peak).toBeGreaterThan(1);
    expect(out.body.ok).toBe(true);
    expect(String(out.body.error)).toContain('30 киноны хуудаснаас эхний 25-г уншлаа');
  });

  it('keeps old rows when a film page fails to load', async () => {
    site['/film/avatar'] = () => new Response('', { status: 503 });
    const out = await run({ method: 'GET', headers: CRON });
    expect(out.body.ok).toBe(true);
    expect(sync().args.p_replace).toBe(false);
    expect(String(out.body.error)).toContain('1 киноны хуудас нээгдсэнгүй');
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
    site['/robots.txt'] = () => new Response('User-agent: *\nDisallow: /film/\n', { status: 200 });
    await run({ method: 'GET', headers: CRON });
    expect(outbound.some((o) => o.url.includes('/film/'))).toBe(false);
  });

  it('returns a one-shot diagnostic and hides nothing when no showtimes parse', async () => {
    site['/film/zogsool'] = () => html('<h1>Zogsool</h1><p>Удахгүй дэлгэцнээ</p>');
    site['/film/avatar'] = () => html('<h1>Аватар</h1><p>Удахгүй дэлгэцнээ</p>');
    const out = await run({ method: 'GET', headers: CRON });
    const error = String(out.body.error);
    expect(out.body.ok).toBe(false);
    expect(out.body.summary).toBe('Амжилтгүй: tengis.mn-ээс киноны цагийн хуваарь задалж чадсангүй');
    expect(error).toContain('[Tengis оношилгоо]');
    expect(error).toContain('Сайтын төрөл: Next.js');
    expect(error).toContain('GET tengis.mn/ → 200 | text/html');
    expect(error).toContain('GET tengis.mn/film/zogsool → 200 | text/html');
    expect(error).toContain('Олдсон /film хуудас: tengis.mn/film/zogsool ; tengis.mn/film/avatar');
    expect(error).toContain('Удахгүй дэлгэцнээ');
    expect(error.length).toBeLessThanOrEqual(3200);
    expect(sync().args).toMatchObject({ p_source: 'tengis.mn', p_replace: false, p_events: [] });
    expect(String(sync().args.p_error)).toContain('[Tengis оношилгоо]');
  });

  it('reports unknown branches under "Байршил шалгах" without pinning them', async () => {
    site['/film/avatar'] = () => html(film('Аватар', { 'Тэнгис Hunnu Mall': { '2026-11-28': ['20:00'] } }, ['2', 'цаг']));
    const out = await run({ method: 'GET', headers: CRON });
    expect(out.body).toMatchObject({ ok: true, unmapped: ['Тэнгис Hunnu Mall'] });
    expect(String(out.body.error)).toContain('Байршил шалгах (1): Тэнгис Hunnu Mall');
    expect((sync().args.p_events as { venue: string }[]).every((r) => r.venue !== 'Тэнгис Hunnu Mall')).toBe(true);
  });
});
