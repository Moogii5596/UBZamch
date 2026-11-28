import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Лавлахад Prime Cineplex-ийн салбар хараахан байхгүй (координатыг баталгаажуулаагүй). Зураглагдсан замыг,
// id-ийн угтварыг шалгахын тулд ТЕСТЭД л нэг салбар нэмнэ.
vi.mock('../shared/venues', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../shared/venues')>();
  const zaisan = { name: 'Prime Cineplex Zaisan (тест)', shortName: 'Prime', category: 'cinema' as const, aliases: ['prime cineplex zaisan'], lat: 47.89, lng: 106.91, crowd: 150 };
  return {
    ...actual,
    VENUES: [...actual.VENUES, zaisan],
    matchVenue: (raw: string | null | undefined) => (raw && /prime\s+cineplex\s+zaisan/i.test(raw) ? zaisan : actual.matchVenue(raw)),
  };
});

import handler from '../api/sync-primecineplex';
import { PRIME, siteVenue } from '../api/_cinemaSite';
import { CRON, html, rscPage, run, stubWorld, unstubWorld, type World } from './helpers';

const DATA = {
  branches: [{ name: 'Prime Cineplex Zaisan', lat: 47.8891, lng: 106.9102 }, { name: 'Prime Cineplex Darkhan' }, { name: 'Prime Cineplex Tokyo Street' }],
  movies: [
    { title: 'Дуна 3', duration: 155, sessions: [{ start_time: '2026-11-28 19:00', hall: '1', cinema: 'Prime Cineplex Zaisan' }, { start_time: '2026-11-28 19:05', hall: '2', cinema: 'Prime Cineplex Zaisan' }, { start_time: '2026-11-28 19:10', hall: '3', cinema: 'Prime Cineplex Zaisan' }, { start_time: '2026-11-28 20:00', hall: '1', cinema: 'Prime Cineplex Darkhan' }] },
    { title: 'Аватар', duration: 160, sessions: [{ start_time: '2026-11-28 21:00', hall: '1', cinema: 'Prime Cineplex Tokyo Street' }] },
  ],
};
const nextData = (data: unknown) => html(`<html><div id="__next"><a href="/schedule">Хуваарь</a></div><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: data } })}</script></html>`);

describe('/api/sync-primecineplex', () => {
  let w: World;
  beforeEach(() => {
    w = stubWorld(['https://www.primecineplex.mn']);
    w.site = { '/robots.txt': () => new Response('', { status: 404 }), '/': () => nextData(DATA) };
  });
  afterEach(unstubWorld);
  const sync = () => w.rpcCalls.find((c) => c.fn === 'ubzamch_sync_events_v2')!;

  it('requires the cron secret or the admin PIN', async () => {
    expect((await run(handler, { method: 'GET' })).status).toBe(401);
    expect(w.outbound).toHaveLength(0);
    expect((await run(handler, { method: 'POST', body: { adminPin: '221617' } })).body.ok).toBe(true);
  });

  it('writes only under source primecineplex.mn with prime: ids (isolated from every other source)', async () => {
    const out = await run(handler, { method: 'GET', headers: CRON });
    expect(out.body).toMatchObject({ ok: true, upserted: 1, deactivated: 1, requests: 2, showtimes: 5 });
    const calls = w.rpcCalls.filter((c) => c.fn === 'ubzamch_sync_events_v2');
    expect(calls).toHaveLength(1);
    expect(sync().args).toMatchObject({ p_source: 'primecineplex.mn', p_replace: true });
    const rows = sync().args.p_events as Record<string, unknown>[];
    // 3 танхим × 80 = 240 → салбарын багтаамж 150-аар хязгаарлагдана.
    expect(rows.map((r) => [r.external_id, r.venue, r.title, r.crowd_estimate, r.ticket_url, r.category])).toEqual([
      ['prime:prime-cineplex-zaisan-тест:2026-11-28T21:45+08:00', 'Prime Cineplex Zaisan (тест)', '3 танхим зэрэг тарна (Дуна 3)', 150, 'https://www.primecineplex.mn/', 'Кино'],
    ]);
    expect(rows.every((r) => String(r.external_id).startsWith('prime:'))).toBe(true);
    expect(w.outbound.every((o) => o.method === 'GET' && o.url.startsWith('https://www.primecineplex.mn/'))).toBe(true);
  });

  it('skips province branches and reports unverified UB branches without guessing coordinates', async () => {
    const out = await run(handler, { method: 'GET', headers: CRON });
    expect(out.body.skippedOutside).toEqual(['Prime Cineplex Darkhan']);
    expect(out.body.unmapped).toEqual(['Prime Cineplex Tokyo Street']);
    const error = String(out.body.error);
    expect(error).toContain('Байршил шалгах (1): Prime Cineplex Tokyo Street');
    expect(error).toContain('[Prime оношилгоо]');
    expect(error).toContain('Салбарууд: Prime Cineplex Zaisan (47.8891, 106.9102) ; Prime Cineplex Darkhan ; Prime Cineplex Tokyo Street');
    expect(error).toMatch(/Координат зөрүүтэй \(1\): Prime Cineplex Zaisan \(тест\) — сайт: 47\.8891, 106\.9102/);
  });

  it('with the real venue list (no Prime branch verified yet) nothing is saved or hidden', async () => {
    w.site['/'] = () => nextData({ ...DATA, movies: [DATA.movies[1]] });
    const out = await run(handler, { method: 'GET', headers: CRON });
    expect(out.body).toMatchObject({ ok: true, upserted: 0, unmapped: ['Prime Cineplex Tokyo Street'] });
    expect(String(out.body.error)).toContain('Радарт оруулаагүй: 1 үзвэр уншсан ч салбарын байршил лавлахад баталгаажаагүй');
    expect(sync().args).toMatchObject({ p_source: 'primecineplex.mn', p_replace: false, p_events: [] });
    expect(siteVenue(PRIME, 'Тэнгис 1')).toBeNull();
    expect(siteVenue(PRIME, 'Өргөө 7')).toBeNull();
  });

  it('also reads App Router flight payloads, same-host JSON APIs and clean SSR HTML', async () => {
    w.site['/'] = () => html(rscPage([['$', 'div', null, { data: DATA }]]));
    expect((await run(handler, { method: 'GET', headers: CRON })).body).toMatchObject({ ok: true, upserted: 1, requests: 2 });

    w.rpcCalls.length = 0;
    w.site['/'] = () => html('<div id="root"></div><script src="/assets/index-1.js"></script>');
    w.site['/assets/index-1.js'] = () => new Response('fetch("/api/v1/schedule")', { status: 200 });
    w.site['/api/v1/schedule'] = () => Response.json(DATA);
    const api = await run(handler, { method: 'GET', headers: CRON });
    expect(api.body).toMatchObject({ ok: true, upserted: 1, requests: 4 });
    expect(String(api.body.error)).toContain('Эх сурвалж: JSON API');

    w.rpcCalls.length = 0;
    w.site['/'] = () => html('<main><h2>Дуна 3</h2><p>2 цаг 35 мин</p><b>Prime Cineplex Zaisan</b><i>2026-11-28</i><span>19:00</span><span>19:05</span><h2>Аватар</h2><p>2 цаг 40 мин</p><b>Prime Cineplex Zaisan</b><i>2026-11-28</i><span>22:00</span></main>');
    const ssr = await run(handler, { method: 'GET', headers: CRON });
    expect(ssr.body).toMatchObject({ ok: true, upserted: 2, showtimes: 3 });
    expect(String(ssr.body.error)).toContain('Эх сурвалж: хуудасны текст');
  });

  it('returns [Prime оношилгоо] within 10 polite requests when no showtimes parse', async () => {
    w.site['/'] = () => html(`<main><h1>Prime Cineplex</h1>${Array.from({ length: 15 }, (_, i) => `<a href="/movies/${i}">Кино ${i}</a>`).join('')}<a href="/booking/1">Захиалах</a><a href="/profile">Профайл</a><p>Prime Cineplex Zaisan</p><p>${'текст '.repeat(90)}</p><script>const a="/api/schedule/list"</script></main>`);
    const out = await run(handler, { method: 'GET', headers: CRON });
    const error = String(out.body.error);
    expect(out.body.ok).toBe(false);
    expect(out.body.summary).toBe('Амжилтгүй: www.primecineplex.mn-ээс киноны цагийн хуваарь задалж чадсангүй');
    expect(error).toContain('[Prime оношилгоо]');
    expect(error).toContain('Сайтын төрөл: SSR HTML');
    expect(error).toContain('Кодод дурдагдсан API: /api/schedule/list');
    expect(error).toContain('Салбарууд: Prime Cineplex Zaisan');
    expect(w.outbound).toHaveLength(10);
    expect(w.outbound[0].url).toBe('https://www.primecineplex.mn/robots.txt');
    expect(w.outbound.some((o) => /login|auth|order|seat|payment|booking|cart|profile/.test(o.url))).toBe(false);
    expect(sync().args).toMatchObject({ p_source: 'primecineplex.mn', p_replace: false, p_events: [] });
  });
});
