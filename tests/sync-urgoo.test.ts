import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import handler from '../api/sync-urgoo';
import { URGOO, apiHints, branchesFromJson, branchesFromText, buildSiteWaves, discoverUrls, formatSiteDiagnostic, mainScripts, siteVenue } from '../api/_cinemaSite';
import { detectSiteType } from '../api/_cinemaRead';
import { CRON, NOW, html, rscPage, run, stubWorld, unstubWorld, type World } from './helpers';

const session = (branch: string, start: string, hall: string) => ({ branch: { name: branch }, start_time: `2026-11-28 ${start}`, hall });
const SCHEDULE = ['$', 'main', null, { children: ['$', '$L9', null, {
  movies: [
    { title: 'Дуна 3', duration: 155, sessions: [session('Өргөө 1,5 IMAX Хороолол', '19:00', 'IMAX'), session('Өргөө 1,5 IMAX Хороолол', '19:10', '2'), session('Өргөө 7 Парк-Од', '20:00', '1'), session('Өргөө Эрдэнэт', '20:00', '1')] },
    { title: 'Аватар', duration: 160, sessions: [session('Өргөө 1,5 IMAX Хороолол', '13:00', '3'), session('Өргөө Дархан', '21:00', '1'), session('Өргөө 9 Шинэ салбар', '20:30', '1')] },
  ],
}] }];
const CINEMAS = ['$', 'section', null, { children: [['$', '$La', null, { cinemas: [
  { name: 'Өргөө 1,5 IMAX Хороолол', lat: 47.9221, lng: 106.8731 },
  { name: 'Өргөө 7 Парк-Од', latitude: '47.9026', longitude: '106.9424' },
  { name: 'Өргөө Эрдэнэт' },
  { name: 'Өргөө Дархан', lat: 49.4867, lng: 105.9228 },
  { name: 'Өргөө 9 Шинэ салбар', lat: 47.91, lng: 106.93 },
] }]] }];

describe('/api/sync-urgoo', () => {
  let w: World;
  beforeEach(() => {
    w = stubWorld(['https://new.urgoo.mn']);
    w.site = {
      '/robots.txt': () => new Response('User-agent: *\nDisallow: /admin\n', { status: 200 }),
      '/schedule': () => html(rscPage([SCHEDULE], '<a href="/login">Нэвтрэх</a>')),
      '/cinemas': () => html(rscPage([CINEMAS])),
    };
  });
  afterEach(unstubWorld);
  const sync = () => w.rpcCalls.find((c) => c.fn === 'ubzamch_sync_events_v2')!;

  it('requires the cron secret or the admin PIN', async () => {
    expect((await run(handler, { method: 'GET' })).status).toBe(401);
    expect((await run(handler, { method: 'POST', body: { adminPin: '000000' } })).status).toBe(401);
    expect(w.outbound).toHaveLength(0);
    expect((await run(handler, { method: 'POST', body: { adminPin: '221617' } })).body.ok).toBe(true);
  });

  it('reads /schedule and /cinemas flight payloads and pulses both UB branches under source urgoo.mn', async () => {
    const out = await run(handler, { method: 'GET', headers: CRON });
    expect(w.outbound.map((o) => o.url)).toEqual(['https://new.urgoo.mn/robots.txt', 'https://new.urgoo.mn/schedule', 'https://new.urgoo.mn/cinemas']);
    expect(out.body).toMatchObject({ ok: true, upserted: 2, deactivated: 1, requests: 3, showtimes: 7 });
    expect(out.body.summary).toBe('Дууслаа: 5 үзвэрээс 2 тарах давалгаа хадгаллаа (Өргөө 1,5 IMAX Хороолол: 1, Өргөө 7 Парк-Од: 1; өдрийн ганц танхимын 1-г хассан, 1 хуучирсан мөр нуусан)');
    expect(sync().args).toMatchObject({ p_source: 'urgoo.mn', p_replace: true, p_secret: 'cron-secret' });
    const rows = sync().args.p_events as Record<string, unknown>[];
    expect(rows.map((r) => [r.external_id, r.venue, r.title, r.crowd_estimate, r.lat, r.lng, r.category, r.ticket_url])).toEqual([
      // 19:00 + 155 + 10 = 21:45 ; 19:10 → 21:55 → нэг давалгаа, 2 танхим
      ['urgoo:өргөө-1-5-imax-хороолол:2026-11-28T21:45+08:00', 'Өргөө 1,5 IMAX Хороолол', '2 танхим зэрэг тарна (Дуна 3)', 160, 47.9234, 106.8794, 'Кино', 'https://new.urgoo.mn/'],
      // 20:00 + 155 + 10 = 22:45
      ['urgoo:өргөө-7-парк-од:2026-11-28T22:45+08:00', 'Өргөө 7 Парк-Од', 'Дуна 3', 80, 47.9025, 106.9425, 'Кино', 'https://new.urgoo.mn/'],
    ]);
    expect(rows.every((r) => String(r.external_id).startsWith('urgoo:'))).toBe(true);
    expect(String(out.body.error)).toContain('Эх сурвалж: хуудсанд суулгасан өгөгдөл');
  });

  it('skips province branches, reports unverified ones and coordinates that differ from ours', async () => {
    const out = await run(handler, { method: 'GET', headers: CRON });
    const error = String(out.body.error);
    expect(out.body.skippedOutside).toEqual(['Өргөө Эрдэнэт', 'Өргөө Дархан']);
    expect(out.body.unmapped).toEqual(['Өргөө 9 Шинэ салбар (47.91, 106.93)']);
    expect(error).toContain('Орон нутгийн салбар алгассан (2): Өргөө Эрдэнэт, Өргөө Дархан');
    expect(error).toContain('Байршил шалгах (1): Өргөө 9 Шинэ салбар (47.91, 106.93)');
    // Хороолол: сайтын координат ~490 м зөрсөн → мэдээлнэ. Парк-Од: ~13 м → мэдээлэхгүй.
    expect(error).toMatch(/Координат зөрүүтэй \(1\): Өргөө 1,5 IMAX Хороолол — сайт: 47\.9221, 106\.8731 \(одоо 47\.9234, 106\.8794; \d{3} м зөрүү\)/);
    expect(error).not.toMatch(/Координат зөрүүтэй.*Парк-Од —/);
    expect(error).toContain('[Urgoo оношилгоо]');
  });

  it('falls back to the /schedule text tokens when the flight carries no showtimes', async () => {
    w.site['/schedule'] = () =>
      html(rscPage([{ nav: 'x' }], '<h3>Zogsool</h3><p>1 цаг 56 мин</p><b>Өргөө 7 Парк-Од</b><i>2026-11-28</i><a>19:30</a><a>21:40</a><h3>Аватар</h3><p>2 цаг 40 мин</p><b>Өргөө 1 Хороолол</b><i>2026-11-28</i><a>20:00</a>'));
    w.site['/cinemas'] = () => html('<main><h2>Өргөө 7 Парк-Од</h2><h2>Өргөө 1,5 IMAX Хороолол</h2></main>');
    const out = await run(handler, { method: 'GET', headers: CRON });
    expect(out.body).toMatchObject({ ok: true, upserted: 3, showtimes: 3, unmapped: [] });
    expect(String(out.body.error)).toContain('Эх сурвалж: хуудасны текст');
    expect((sync().args.p_events as { external_id: string; venue: string }[]).map((r) => `${r.venue} ${r.external_id.slice(-22, -6)}`)).toEqual([
      'Өргөө 7 Парк-Од 2026-11-28T21:36', // 19:30 + 116 + 10
      'Өргөө 1,5 IMAX Хороолол 2026-11-28T22:50', // 20:00 + 160 + 10
      'Өргөө 7 Парк-Од 2026-11-28T23:46',
    ]);
  });

  it('dumps the /schedule text + RSC snippet and data keys when nothing parses', async () => {
    w.site['/schedule'] = () => html(rscPage([['$', 'div', null, { kino: [{ ner: 'Дуна 3', tsag: '19:00', movieName: 'Dune', showDate: '2026-11-28' }] }]], `<h1>Хуваарь</h1><p>Дуна 3 — 19:00, 21:30 цагт</p><a href="/movies">Кино</a><p>${'текст '.repeat(90)}</p>`));
    w.site['/'] = () => html('<main>Нүүр</main>');
    const out = await run(handler, { method: 'GET', headers: CRON });
    const error = String(out.body.error);
    expect(out.body.ok).toBe(false);
    expect(out.body.summary).toBe('Амжилтгүй: new.urgoo.mn-ээс киноны цагийн хуваарь задалж чадсангүй');
    expect(error).toContain('[Urgoo оношилгоо]');
    expect(error).toContain('Сайтын төрөл: Next.js (App Router, RSC)');
    expect(error).toContain('GET new.urgoo.mn/schedule → 200 | text/html');
    expect(error).toContain('Хэсэг (new.urgoo.mn/schedule):');
    expect(error).toContain('Дуна 3 — 19:00, 21:30 цагт');
    expect(error).toContain('RSC (__next_f):');
    expect(error).toContain('"tsag":"19:00"');
    expect(error).toMatch(/Өгөгдлийн түлхүүрүүд: .*movieName×1="Dune"/);
    expect(error).toContain('showDate×1="2026-11-28"');
    expect(error.length).toBeLessThanOrEqual(3900);
    expect(w.outbound.length).toBeLessThanOrEqual(8);
    expect(sync().args).toMatchObject({ p_source: 'urgoo.mn', p_replace: false, p_events: [] });
  });

  it('only makes polite GETs: robots first, at most 8 requests, never private paths', async () => {
    const links = `${Array.from({ length: 12 }, (_, i) => `<a href="/movies/${i}">Кино ${i}</a>`).join('')}<a href="/login">Нэвтрэх</a><a href="/order/seat/3">Суудал</a><a href="/booking/cinema">Захиалга</a><a href="/cart/movies">Сагс</a><a href="/profile/movies">Профайл</a><a href="/payment/schedule">Төлбөр</a><p>${'текст '.repeat(100)}</p>`;
    w.site['/schedule'] = () => html(links);
    w.site['/cinemas'] = () => html('<main>Салбарууд</main>');
    const out = await run(handler, { method: 'GET', headers: CRON });
    expect(w.outbound[0].url).toBe('https://new.urgoo.mn/robots.txt');
    expect(w.outbound).toHaveLength(8);
    expect(out.body.requests).toBe(8);
    expect(w.outbound.every((o) => o.method === 'GET' && o.url.startsWith('https://new.urgoo.mn/'))).toBe(true);
    expect(w.outbound.some((o) => /login|auth|order|seat|payment|booking|cart|profile/.test(o.url))).toBe(false);
    expect(out.body.ok).toBe(false);
  });

  it('respects robots.txt', async () => {
    w.site['/robots.txt'] = () => new Response('User-agent: *\nDisallow: /\n', { status: 200 });
    const out = await run(handler, { method: 'GET', headers: CRON });
    expect(out.body.ok).toBe(false);
    expect(String(out.body.error)).toContain('robots.txt');
    expect(w.outbound.map((o) => o.url)).toEqual(['https://new.urgoo.mn/robots.txt']);
    expect(sync().args).toMatchObject({ p_source: 'urgoo.mn', p_replace: false, p_events: [] });
  });
});

describe('urgoo branches', () => {
  it('maps the confirmed UB branches by their aliases and nothing else', () => {
    const name = (b: string | null) => siteVenue(URGOO, b)?.name ?? null;
    for (const b of ['Өргөө 1,5 IMAX Хороолол', 'Өргөө 1', 'Өргөө 1,5', 'өргөө хороолол', 'Urgoo 1', 'Urgoo IMAX', 'Өргөө IMAX', 'IMAX']) expect([b, name(b)]).toEqual([b, 'Өргөө 1,5 IMAX Хороолол']);
    for (const b of ['Өргөө 7 Парк-Од', 'Өргөө 7', 'Парк-Од', 'Park Od', 'Urgoo 7']) expect([b, name(b)]).toEqual([b, 'Өргөө 7 Парк-Од']);
    expect(siteVenue(URGOO, 'Өргөө 7')).toMatchObject({ category: 'cinema', crowd: 400, lat: 47.9025, lng: 106.9425 });
    expect(siteVenue(URGOO, 'Өргөө 1')).toMatchObject({ category: 'cinema', crowd: 400, lat: 47.9234, lng: 106.8794 });
    for (const b of ['Шангри-Ла', 'Тэнгис 1', 'Монгол бөхийн өргөө', 'Өргөө Эрдэнэт', 'Өргөө 9', null]) expect([b, name(b)]).toEqual([b, null]);
  });

  it('collects branch names and site-provided coordinates from JSON and text', () => {
    expect(branchesFromJson({ data: { cinemas: [{ title: 'Urgoo 1', latitude: 47.91, longitude: 106.84 }, { name: 'Urgoo 2' }], x: [{ branch: { name: 'Urgoo 3' } }, { cinema_name: 'Urgoo 4' }] } })).toEqual([
      { name: 'Urgoo 1', lat: 47.91, lng: 106.84 },
      { name: 'Urgoo 2', lat: null, lng: null },
      { name: 'Urgoo 3', lat: null, lng: null },
      { name: 'Urgoo 4', lat: null, lng: null },
    ]);
    // Жагсаалтын түлхүүр танигдахгүй ч сүлжээний нэртэй, координаттай объектыг салбар гэж авна.
    expect(branchesFromJson({ items: [{ name: 'Өргөө 7 Парк-Од', lat: 47.9, lng: 106.94 }, { name: 'Попкорн', lat: 1.5, lng: 2.5 }] }, URGOO)).toEqual([{ name: 'Өргөө 7 Парк-Од', lat: 47.9, lng: 106.94 }]);
    expect(branchesFromText('<h3>Өргөө Шангри-Ла</h3><p>Urgoo IMAX</p><p>Парк-Од</p><footer>Өргөө Синема ХХК</footer><p>Өргөө кино театрын өнөөдрийн маш урт тайлбар бичвэр энд байна</p>', URGOO)).toEqual(['Өргөө Шангри-Ла', 'Urgoo IMAX', 'Парк-Од']);
  });

  it('filters province branches by name or by coordinates outside Ulaanbaatar', () => {
    const r = buildSiteWaves(URGOO, [], [{ name: 'Өргөө Эрдэнэт', lat: null, lng: null }, { name: 'Өргөө 5', lat: 49.03, lng: 104.04 }, { name: 'Өргөө 3', lat: 47.92, lng: 106.9 }], NOW);
    expect(r.outsideBranches).toEqual(['Өргөө Эрдэнэт', 'Өргөө 5']);
    expect(r.review).toEqual(['Өргөө 3 (47.92, 106.9)']);
    expect(r.rows).toEqual([]);
  });

  it('discovers same-host public URLs and lists API hints without private paths', () => {
    const page = `<a href="/schedule">Хуваарь</a><a href="/movies/now-showing">Кино</a><a href="/about">Тухай</a><a href="/login">Нэвтрэх</a><a href="/order/seat/5">Суудал</a>
      <script>fetch("/api/v1/showtimes?date=today");const u='/api/user/profile';const t="/api/movies/\${id}";const j="/data/schedule.json";const o="https://api.urgoo.mn/v1/movies"</script>`;
    const urls = discoverUrls(page, 'https://new.urgoo.mn/');
    expect(urls.slice(0, 3)).toEqual(['https://new.urgoo.mn/api/v1/showtimes?date=today', 'https://new.urgoo.mn/data/schedule.json', 'https://new.urgoo.mn/schedule']);
    expect(urls).toContain('https://new.urgoo.mn/movies/now-showing');
    expect(urls.join(' ')).not.toMatch(/login|order|seat|profile|about|api\.urgoo|\$\{/);
    expect(apiHints(page)).toEqual(expect.arrayContaining(['/api/v1/showtimes?date=today', 'https://api.urgoo.mn/v1/movies']));
    expect(apiHints(page).join(' ')).not.toMatch(/profile/);
  });

  it('picks main app chunks from the site host only', () => {
    const page = '<script src="/_next/static/chunks/webpack-1.js"></script><script src="/_next/static/chunks/123-a.js"></script><script src="/_next/static/chunks/pages/_app-9.js"></script><script src="/_next/static/chunks/main-2.js"></script><script src="https://cdn.x.com/main.js"></script>';
    expect(mainScripts(page, 'https://new.urgoo.mn/', 'urgoo.mn')).toEqual(['https://new.urgoo.mn/_next/static/chunks/pages/_app-9.js', 'https://new.urgoo.mn/_next/static/chunks/main-2.js']);
  });

  it('detects Laravel and keeps the diagnostic within 3,500 characters', () => {
    expect(detectSiteType(`<meta name="csrf-token" content="x"><main>${'текст '.repeat(100)}</main>`)).toBe('Laravel');
    const text = formatSiteDiagnostic({ label: 'Urgoo', siteType: 'Laravel', probes: [{ url: 'https://new.urgoo.mn/', status: 200, contentType: 'text/html', bytes: 10, showtimes: 0 }], candidates: [], apis: [], branches: ['Өргөө 1'], keys: [], snippetFrom: 'https://new.urgoo.mn/', snippet: 'z'.repeat(9000) });
    expect(text.startsWith('[Urgoo оношилгоо]\nСайтын төрөл: Laravel\nGET new.urgoo.mn/ → 200 | text/html | 10 тэмдэгт | үзвэр: 0')).toBe(true);
    expect(text).toContain('Салбарууд: Өргөө 1');
    expect(text.length).toBe(3500);
  });
});
