import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Лавлахад Өргөөгийн салбар хараахан байхгүй (координатыг баталгаажуулаагүй). Зураглагдсан замыг
// шалгахын тулд ТЕСТЭД л нэг салбар нэмнэ.
vi.mock('../shared/venues', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../shared/venues')>();
  const imax = { name: 'Өргөө IMAX (тест)', shortName: 'Өргөө IMAX', category: 'cinema' as const, aliases: ['өргөө imax', 'urgoo imax'], lat: 47.9, lng: 106.85, crowd: 200 };
  return {
    ...actual,
    VENUES: [...actual.VENUES, imax],
    matchVenue: (raw: string | null | undefined) => (raw && /(?:өргөө|urgoo)\s+imax/i.test(raw) ? imax : actual.matchVenue(raw)),
  };
});

import handler from '../api/sync-urgoo';
import { apiHints, branchesFromJson, branchesFromText, buildUrgooWaves, discoverUrgooUrls, formatUrgooDiagnostic, mainScripts, urgooVenue } from '../api/_urgoo';
import { detectSiteType } from '../api/_cinemaRead';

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
const NOW = Date.parse('2026-11-28T10:00:00+08:00');
const html = (body: string) => new Response(body, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
const next = (data: unknown, extra = '') => html(`<html><div id="__next">${extra}</div><script id="__NEXT_DATA__" type="application/json">${JSON.stringify(data)}</script></html>`);

const SCHEDULE = {
  branches: [
    { id: 1, name: 'Өргөө IMAX', lat: 47.9133, lng: 106.8412 },
    { id: 2, name: 'Өргөө Хороолол' },
    { id: 3, name: 'Өргөө Эрдэнэт' },
    { id: 4, name: 'Өргөө Дархан', latitude: '49.4867', longitude: '105.9228' },
  ],
  movies: [
    { title: 'Дуна 3', duration: 155, sessions: [{ start_time: '2026-11-28 19:00', hall: 'IMAX', branch: 'Өргөө IMAX' }, { start_time: '2026-11-28 19:10', hall: '2', branch: 'Өргөө IMAX' }, { start_time: '2026-11-28 20:00', hall: '1', branch: 'Өргөө Хороолол' }, { start_time: '2026-11-28 20:00', hall: '1', branch: 'Өргөө Эрдэнэт' }] },
    { title: 'Аватар', duration: 160, sessions: [{ start_time: '2026-11-28 13:00', hall: '3', branch: 'Өргөө IMAX' }, { start_time: '2026-11-28 21:00', hall: '1', branch: 'Өргөө Дархан' }] },
  ],
};

describe('/api/sync-urgoo', () => {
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
    vi.setSystemTime(new Date(NOW));
    site = {
      '/robots.txt': () => new Response('User-agent: *\nDisallow: /admin\n', { status: 200 }),
      '/': () => next({ props: { pageProps: SCHEDULE } }, '<a href="/schedule">Цагийн хуваарь</a><a href="/login">Нэвтрэх</a>'),
    };

    vi.stubGlobal('fetch', async (input: string, init?: { body?: string; method?: string }) => {
      const url = String(input);
      if (url.startsWith('https://db.example/rest/v1/rpc/')) {
        const fn = url.split('/rpc/')[1];
        const args = JSON.parse(init?.body ?? '{}') as Record<string, unknown>;
        rpcCalls.push({ fn, args });
        if (fn === 'ubzamch_admin_ping') return Response.json(args.p_admin_pin === '221617' ? { ok: true } : { ok: false, error: 'Админ PIN буруу байна' });
        const list = args.p_events as unknown[];
        return Response.json({ ok: true, status: list.length ? 'ok' : args.p_error ? 'error' : 'empty', upserted: list.length, skipped: 0, deactivated: args.p_replace ? 1 : 0 });
      }
      outbound.push({ url, method: init?.method ?? 'GET' });
      const u = new URL(url);
      if (u.origin !== 'https://new.urgoo.mn') return new Response('', { status: 599 });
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

  it('syncs only under source urgoo.mn with urgoo-prefixed ids (isolated from ticket.mn, tengis.mn and admin rows)', async () => {
    const out = await run({ method: 'GET', headers: CRON });
    expect(out.body).toMatchObject({ ok: true, upserted: 1, deactivated: 1, requests: 2, showtimes: 6 });
    expect(sync().args).toMatchObject({ p_source: 'urgoo.mn', p_replace: true, p_secret: 'cron-secret' });
    const rows = sync().args.p_events as Record<string, unknown>[];
    // 19:00 + 155 + 10 = 21:45 ; 19:10 → 21:55 → нэг давалгаа, 2 танхим. 13:00-ийн ганц танхим (өдөр) хасагдана.
    expect(rows.map((r) => [r.external_id, r.venue, r.title, r.crowd_estimate, r.lat, r.lng, r.category, r.ticket_url])).toEqual([
      ['urgoo:өргөө-imax-тест:2026-11-28T21:45+08:00', 'Өргөө IMAX (тест)', '2 танхим зэрэг тарна (Дуна 3)', 160, 47.9, 106.85, 'Кино', 'https://new.urgoo.mn/'],
    ]);
    expect(rows.every((r) => String(r.external_id).startsWith('urgoo:'))).toBe(true);
    expect(rpcCalls.filter((c) => c.fn === 'ubzamch_sync_events_v2')).toHaveLength(1);
  });

  it('skips non-Ulaanbaatar branches and reports unverified UB branches without guessing coordinates', async () => {
    const out = await run({ method: 'GET', headers: CRON });
    expect(out.body.skippedOutside).toEqual(['Өргөө Эрдэнэт', 'Өргөө Дархан']);
    expect(out.body.unmapped).toEqual(['Өргөө Хороолол']);
    const error = String(out.body.error);
    expect(error).toContain('Орон нутгийн салбар алгассан (2): Өргөө Эрдэнэт, Өргөө Дархан');
    expect(error).toContain('Байршил шалгах (1): Өргөө Хороолол');
    // Баталгаажаагүй салбар байгаа тул оношилгоо мөн гарна; сайтын өгсөн координат салбарын нэртэй хамт.
    expect(error).toContain('[Urgoo оношилгоо]');
    expect(error).toContain('Салбарууд: Өргөө IMAX (47.9133, 106.8412) ; Өргөө Хороолол ; Өргөө Эрдэнэт ; Өргөө Дархан (49.4867, 105.9228)');
    const rows = sync().args.p_events as { venue: string }[];
    expect(rows.every((r) => r.venue === 'Өргөө IMAX (тест)')).toBe(true);
  });

  it('saves nothing and hides nothing when no branch is verified yet', async () => {
    const data = structuredClone(SCHEDULE);
    for (const m of data.movies) for (const s of m.sessions) if (s.branch === 'Өргөө IMAX') s.branch = 'Өргөө Шангри-Ла';
    data.branches[0] = { id: 1, name: 'Өргөө Шангри-Ла', lat: 47.9133, lng: 106.9205 };
    site['/'] = () => next({ props: { pageProps: data } });
    const out = await run({ method: 'GET', headers: CRON });
    expect(out.body).toMatchObject({ ok: true, upserted: 0, unmapped: ['Өргөө Шангри-Ла (47.9133, 106.9205)', 'Өргөө Хороолол'] });
    expect(String(out.body.error)).toContain('Радарт оруулаагүй: 4 үзвэр уншсан ч салбарын байршил лавлахад баталгаажаагүй');
    expect(sync().args).toMatchObject({ p_source: 'urgoo.mn', p_replace: false, p_events: [] });
  });

  it('only makes polite GETs: robots first, at most 8 requests, never private paths', async () => {
    site['/'] = () =>
      html(`${Array.from({ length: 12 }, (_, i) => `<a href="/movies/${i}">Кино ${i}</a>`).join('')}<a href="/login">Нэвтрэх</a><a href="/order/seat/3">Суудал</a><a href="/booking/cinema">Захиалга</a><a href="/cart/movies">Сагс</a><a href="/profile/movies">Профайл</a><a href="/payment/schedule">Төлбөр</a><p>${'текст '.repeat(100)}</p>`);
    const out = await run({ method: 'GET', headers: CRON });
    expect(outbound[0].url).toBe('https://new.urgoo.mn/robots.txt');
    expect(outbound).toHaveLength(8);
    expect(out.body.requests).toBe(8);
    expect(outbound.every((o) => o.method === 'GET' && o.url.startsWith('https://new.urgoo.mn/'))).toBe(true);
    expect(outbound.some((o) => /login|auth|order|seat|payment|booking|cart|profile/.test(o.url))).toBe(false);
    expect(out.body.ok).toBe(false);
  });

  it('respects robots.txt', async () => {
    site['/robots.txt'] = () => new Response('User-agent: *\nDisallow: /\n', { status: 200 });
    const out = await run({ method: 'GET', headers: CRON });
    expect(out.body.ok).toBe(false);
    expect(String(out.body.error)).toContain('robots.txt');
    expect(outbound.map((o) => o.url)).toEqual(['https://new.urgoo.mn/robots.txt']);
    expect(sync().args).toMatchObject({ p_source: 'urgoo.mn', p_replace: false, p_events: [] });
  });

  it('inspects up to two main chunks of an SPA and reads the public schedule API it finds', async () => {
    site['/'] = () => html('<div id="root"></div><script src="/assets/vendor-abc.js"></script><script src="/assets/index-9f3.js"></script><script src="https://cdn.other.com/x.js"></script>');
    site['/assets/index-9f3.js'] = () => new Response('const a=fetch("/api/v1/schedule?day=today");const b="/api/v1/user/profile";const c="https://api.urgoo.mn/v2/branches";', { status: 200, headers: { 'content-type': 'application/javascript' } });
    site['/api/v1/schedule?day=today'] = () => Response.json(SCHEDULE);
    const out = await run({ method: 'GET', headers: CRON });
    expect(outbound.map((o) => o.url)).toEqual(['https://new.urgoo.mn/robots.txt', 'https://new.urgoo.mn/', 'https://new.urgoo.mn/assets/index-9f3.js', 'https://new.urgoo.mn/api/v1/schedule?day=today']);
    expect(out.body).toMatchObject({ ok: true, upserted: 1, showtimes: 6 });
    expect(String(out.body.error)).toContain('Кодод дурдагдсан API: /api/v1/schedule?day=today ; https://api.urgoo.mn/v2/branches');
    expect(String(out.body.error)).not.toContain('profile');
  });

  it('returns a one-shot [Urgoo оношилгоо] block when no showtimes parse', async () => {
    site['/'] = () => next({ props: { pageProps: { theatres: [{ name: 'Өргөө 1' }, { name: 'Өргөө Эрдэнэт' }], kino: [{ ner: 'Дуна 3', tsag: '19:00' }] } } }, '<a href="/schedule">Цагийн хуваарь</a><h3>Өргөө Шангри-Ла</h3><p>Дуна 3 19:00</p>');
    site['/schedule'] = () => html('<h1>Хуваарь</h1><p>Дуна 3 — 19:00, 21:30</p>');
    const out = await run({ method: 'GET', headers: CRON });
    const error = String(out.body.error);
    expect(out.body.ok).toBe(false);
    expect(out.body.summary).toBe('Амжилтгүй: new.urgoo.mn-ээс киноны цагийн хуваарь задалж чадсангүй');
    expect(error).toContain('[Urgoo оношилгоо]');
    expect(error).toContain('Сайтын төрөл: Next.js');
    expect(error).toContain('GET new.urgoo.mn/ → 200 | text/html');
    expect(error).toContain('GET new.urgoo.mn/schedule → 200 | text/html');
    expect(error).toContain('Нийтийн хуудас / API (ижил хост): new.urgoo.mn/schedule');
    expect(error).toContain('Салбарууд: Өргөө 1 ; Өргөө Эрдэнэт ; Өргөө Шангри-Ла');
    expect(error).toContain('Байршил шалгах (2): Өргөө 1 ; Өргөө Шангри-Ла');
    expect(error).toContain('Дуна 3');
    expect(error.length).toBeLessThanOrEqual(3900);
    expect(sync().args).toMatchObject({ p_source: 'urgoo.mn', p_replace: false, p_events: [] });
    expect(String(sync().args.p_error)).toContain('[Urgoo оношилгоо]');
  });
});

describe('urgoo helpers', () => {
  it('matches only Urgoo cinemas from the directory and never another venue that shares a word', () => {
    expect(urgooVenue('Өргөө IMAX')?.name).toBe('Өргөө IMAX (тест)');
    expect(urgooVenue('IMAX')?.name).toBe('Өргөө IMAX (тест)');
    expect(urgooVenue('Шангри-Ла')).toBeNull(); // лавлахад зочид буудал л бий — кино театр биш
    expect(urgooVenue('Тэнгис 1')).toBeNull();
    expect(urgooVenue('Монгол бөхийн өргөө')).toBeNull();
    expect(urgooVenue('Өргөө 2')).toBeNull();
  });

  it('collects branch names and site-provided coordinates from JSON and text', () => {
    expect(branchesFromJson({ data: { cinemas: [{ title: 'Urgoo 1', latitude: 47.91, longitude: 106.84 }, { name: 'Urgoo 2' }], x: [{ branch: { name: 'Urgoo 3' } }, { cinema_name: 'Urgoo 4' }] } })).toEqual([
      { name: 'Urgoo 1', lat: 47.91, lng: 106.84 },
      { name: 'Urgoo 2', lat: null, lng: null },
      { name: 'Urgoo 3', lat: null, lng: null },
      { name: 'Urgoo 4', lat: null, lng: null },
    ]);
    expect(branchesFromText('<h3>Өргөө Шангри-Ла</h3><p>Urgoo IMAX</p><footer>Өргөө Синема ХХК</footer><p>Өргөө кино театрын өнөөдрийн маш урт тайлбар бичвэр энд байна</p>')).toEqual(['Өргөө Шангри-Ла', 'Urgoo IMAX']);
  });

  it('filters province branches by name or by coordinates outside Ulaanbaatar', () => {
    const r = buildUrgooWaves([], [{ name: 'Өргөө Эрдэнэт', lat: null, lng: null }, { name: 'Өргөө 5', lat: 49.03, lng: 104.04 }, { name: 'Өргөө 3', lat: 47.92, lng: 106.9 }], NOW);
    expect(r.outsideBranches).toEqual(['Өргөө Эрдэнэт', 'Өргөө 5']);
    expect(r.review).toEqual(['Өргөө 3 (47.92, 106.9)']);
    expect(r.rows).toEqual([]);
  });

  it('discovers same-host public URLs and lists API hints without private paths', () => {
    const page = `<a href="/schedule">Хуваарь</a><a href="/movies/now-showing">Кино</a><a href="/about">Тухай</a><a href="/login">Нэвтрэх</a><a href="/order/seat/5">Суудал</a>
      <script>fetch("/api/v1/showtimes?date=today");const u='/api/user/profile';const t="/api/movies/\${id}";const j="/data/schedule.json";const o="https://api.urgoo.mn/v1/movies"</script>`;
    const urls = discoverUrgooUrls(page, 'https://new.urgoo.mn/');
    expect(urls.slice(0, 3)).toEqual(['https://new.urgoo.mn/api/v1/showtimes?date=today', 'https://new.urgoo.mn/data/schedule.json', 'https://new.urgoo.mn/schedule']);
    expect(urls).toContain('https://new.urgoo.mn/movies/now-showing');
    expect(urls.join(' ')).not.toMatch(/login|order|seat|profile|about|api\.urgoo|\$\{/);
    expect(apiHints(page)).toEqual(expect.arrayContaining(['/api/v1/showtimes?date=today', 'https://api.urgoo.mn/v1/movies']));
    expect(apiHints(page).join(' ')).not.toMatch(/profile/);
  });

  it('picks main app chunks from urgoo.mn hosts only', () => {
    const page = '<script src="/_next/static/chunks/webpack-1.js"></script><script src="/_next/static/chunks/123-a.js"></script><script src="/_next/static/chunks/pages/_app-9.js"></script><script src="/_next/static/chunks/main-2.js"></script><script src="https://cdn.x.com/main.js"></script>';
    expect(mainScripts(page, 'https://new.urgoo.mn/')).toEqual(['https://new.urgoo.mn/_next/static/chunks/pages/_app-9.js', 'https://new.urgoo.mn/_next/static/chunks/main-2.js']);
  });

  it('detects Laravel and keeps the diagnostic within 3,500 characters', () => {
    expect(detectSiteType(`<meta name="csrf-token" content="x"><main>${'текст '.repeat(100)}</main>`)).toBe('Laravel');
    const text = formatUrgooDiagnostic({ siteType: 'Laravel', probes: [{ url: 'https://new.urgoo.mn/', status: 200, contentType: 'text/html', bytes: 10, showtimes: 0 }], candidates: [], apis: [], branches: ['Өргөө 1'], snippetFrom: 'https://new.urgoo.mn/', snippet: 'z'.repeat(9000) });
    expect(text.startsWith('[Urgoo оношилгоо]\nСайтын төрөл: Laravel\nGET new.urgoo.mn/ → 200 | text/html | 10 тэмдэгт | үзвэр: 0')).toBe(true);
    expect(text).toContain('Салбарууд: Өргөө 1');
    expect(text.length).toBe(3500);
  });
});
