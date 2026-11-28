import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import handler from '../api/sync-urgoo';
import { URGOO, buildSiteWaves, formatSiteDiagnostic, rscDateToUbIso, siteVenue, urgooShowtimes } from '../api/_cinemaSite';
import { CRON, html, rscPage, run, stubWorld, unstubWorld, type World } from './helpers';

const NOW = Date.parse('2026-12-18T10:00:00+08:00');
const st = (cinemaId: string, cinemaName: string, screenName: string, startsAt: string) => ({ cinemaId, cinemaName, screenName, startsAt: `$D${startsAt}`, seatsAvailable: 57 });
const IMAX = 'Өргөө 1,5 IMAX Хороолол';
const PARK = 'Өргөө 7 Парк-Од';

// new.urgoo.mn/schedule-ийн RSC flight дэх бодит хэлбэр (оношилгооноос): огноо нь "$D…Z" (UTC).
const AVENGERS = { title: 'Avengers: Doomsday', runtimeMinutes: 165, showtimes: [st('0001', IMAX, 'ТАНХИМ-3', '2026-12-18T13:10:00.000Z')] };
const MOVIES = [
  { ...AVENGERS, showtimes: [...AVENGERS.showtimes, st('0001', IMAX, 'IMAX', '2026-12-18T13:15:00.000Z'), st('0007', PARK, 'ТАНХИМ-1', '2026-12-18T11:00:00.000Z'), st('0004', 'Өргөө 4 Эрдэнэт Хот', 'ТАНХИМ-1', '2026-12-18T12:00:00.000Z'), st('0001', IMAX, 'ТАНХИМ-3', '2026-12-18T17:30:00.000Z')] },
  { title: 'Zootopia 2', runtimeMinutes: 108, showtimes: [st('0001', IMAX, 'ТАНХИМ-2', '2026-12-18T05:00:00.000Z'), st('0006', 'Өргөө 6 Дархан Хот', 'ТАНХИМ-2', '2026-12-18T12:00:00.000Z'), st('0007', PARK, 'ТАНХИМ-2', '2026-12-17T16:30:00.000Z')] },
];
// UI-ийн шүүлтүүр: «Бүх салбар», «0001» мэт шошго — салбар гэж авах ёсгүй.
const FILTER = { cinemas: [{ id: '0001', name: 'Салбар' }, { name: 'Бүх салбар' }, { name: '0001' }], cinemaName: 'Бүх салбар' };
const schedulePage = (movies: unknown) => rscPage([['$', 'main', null, { children: [['$', '$L7', null, { filter: FILTER }], ['$', '$L8', null, { movies }]] }]], '<a href="/login">Нэвтрэх</a><a href="/cinemas">Салбар</a>');

describe('urgoo /schedule RSC parser', () => {
  it('strips the "$D" date prefix and converts UTC to Ulaanbaatar time', () => {
    expect(rscDateToUbIso('$D2026-12-18T13:10:00.000Z')).toBe('2026-12-18T21:10:00+08:00');
    expect(rscDateToUbIso('$D2026-12-18T17:30:00.000Z')).toBe('2026-12-19T01:30:00+08:00');
    expect(rscDateToUbIso('2026-12-18T13:10:00.000Z')).toBe('2026-12-18T21:10:00+08:00');
    expect(rscDateToUbIso('$undefined')).toBeNull();
    expect(rscDateToUbIso(null)).toBeNull();
  });

  it('reads the exact fixture: title, runtimeMinutes, cinemaName, screenName, startsAt', () => {
    expect(urgooShowtimes(rscPage([['$', 'div', null, { movies: [AVENGERS] }]]))).toEqual([
      { title: 'Avengers: Doomsday', startIso: '2026-12-18T21:10:00+08:00', durationMin: 165, hall: 'ТАНХИМ-3', branch: IMAX },
    ]);
  });

  it('takes branches only from showtimes[].cinemaName, follows "$id" row references and ignores seat counts', () => {
    const shows = urgooShowtimes(schedulePage(MOVIES));
    expect(shows).toHaveLength(8);
    expect([...new Set(shows.map((s) => s.branch))]).toEqual([IMAX, PARK, 'Өргөө 4 Эрдэнэт Хот', 'Өргөө 6 Дархан Хот']);
    expect(shows.every((s) => !('seatsAvailable' in s))).toBe(true);
    // showtimes өөр мөрөнд гарч, "$a" холбоосоор заагдсан тохиолдол.
    const split = '<script>self.__next_f.push([1,"a:[{\\"cinemaName\\":\\"Өргөө 7 Парк-Од\\",\\"screenName\\":\\"ТАНХИМ-1\\",\\"startsAt\\":\\"$D2026-12-18T11:00:00.000Z\\"}]\\nb:{\\"title\\":\\"Кино\\",\\"runtimeMinutes\\":100,\\"showtimes\\":\\"$a\\"}\\n"])</script>';
    expect(urgooShowtimes(split)).toEqual([{ title: 'Кино', startIso: '2026-12-18T19:00:00+08:00', durationMin: 100, hall: 'ТАНХИМ-1', branch: PARK }]);
    expect(urgooShowtimes('<html>no flight</html>')).toEqual([]);
  });
});

describe('/api/sync-urgoo', () => {
  let w: World;
  beforeEach(() => {
    w = stubWorld(['https://new.urgoo.mn'], NOW);
    w.site = { '/robots.txt': () => new Response('User-agent: *\nDisallow: /admin\n', { status: 200 }), '/schedule': () => html(schedulePage(MOVIES)) };
  });
  afterEach(unstubWorld);
  const sync = () => w.rpcCalls.find((c) => c.fn === 'ubzamch_sync_events_v2')!;

  it('requires the cron secret or the admin PIN', async () => {
    expect((await run(handler, { method: 'GET' })).status).toBe(401);
    expect((await run(handler, { method: 'POST', body: { adminPin: '000000' } })).status).toBe(401);
    expect(w.outbound).toHaveLength(0);
    expect((await run(handler, { method: 'POST', body: { adminPin: '221617' } })).body.ok).toBe(true);
  });

  it('fetches only robots.txt + /schedule', async () => {
    const out = await run(handler, { method: 'GET', headers: CRON });
    expect(w.outbound).toEqual([{ url: 'https://new.urgoo.mn/robots.txt', method: 'GET' }, { url: 'https://new.urgoo.mn/schedule', method: 'GET' }]);
    expect(out.body.requests).toBe(2);
  });

  it('pulses both UB branches under source urgoo.mn and skips Erdenet / Darkhan', async () => {
    const out = await run(handler, { method: 'GET', headers: CRON });
    expect(out.body).toMatchObject({ ok: true, upserted: 3, deactivated: 1, showtimes: 8, unmapped: [], skippedOutside: ['Өргөө 4 Эрдэнэт Хот', 'Өргөө 6 Дархан Хот'] });
    // Цонхонд: IMAX 21:10, 21:15, 13:00, маргааш 01:30 + Парк-Од 19:00 = 5. Өчигдрийн 00:30 болон орон нутгийнх орохгүй.
    expect(out.body.summary).toBe(`Дууслаа: 5 үзвэрээс 3 тарах давалгаа хадгаллаа (${IMAX}: 2, ${PARK}: 1; өдрийн ганц танхимын 1-г хассан, 1 хуучирсан мөр нуусан)`);
    expect(sync().args).toMatchObject({ p_source: 'urgoo.mn', p_replace: true, p_secret: 'cron-secret' });
    const rows = sync().args.p_events as Record<string, unknown>[];
    expect(rows.map((r) => [r.external_id, r.venue, r.title, r.crowd_estimate, r.lat, r.lng])).toEqual([
      // 19:00 + 165 + 10 = 21:55
      ['urgoo:өргөө-7-парк-од:2026-12-18T21:55+08:00', PARK, 'Avengers: Doomsday', 80, 47.9025, 106.9425],
      // 21:10 / 21:15 + 175 = 00:05 / 00:10 → 2 танхим
      ['urgoo:өргөө-1-5-imax-хороолол:2026-12-19T00:05+08:00', IMAX, '2 танхим зэрэг тарна (Avengers: Doomsday)', 160, 47.9233, 106.8748],
      // маргааш 01:30 + 175 = 04:25
      ['urgoo:өргөө-1-5-imax-хороолол:2026-12-19T04:25+08:00', IMAX, 'Avengers: Doomsday', 80, 47.9233, 106.8748],
    ]);
    expect(rows.every((r) => r.category === 'Кино' && r.ticket_url === 'https://new.urgoo.mn/' && String(r.external_id).startsWith('urgoo:'))).toBe(true);
    const error = String(out.body.error);
    expect(error).toContain('Орон нутгийн салбар алгассан (2): Өргөө 4 Эрдэнэт Хот, Өргөө 6 Дархан Хот');
    expect(error).not.toMatch(/Байршил шалгах|оношилгоо|Бүх салбар|0001/);
  });

  it('reports a new, unverified branch without pinning it', async () => {
    w.site['/schedule'] = () => html(schedulePage([{ title: 'Кино', runtimeMinutes: 100, showtimes: [st('0009', 'Өргөө 9 Шинэ салбар', 'ТАНХИМ-1', '2026-12-18T12:00:00.000Z')] }]));
    const out = await run(handler, { method: 'GET', headers: CRON });
    expect(out.body).toMatchObject({ ok: true, upserted: 0, unmapped: ['Өргөө 9 Шинэ салбар'] });
    expect(String(out.body.error)).toContain('Байршил шалгах (1): Өргөө 9 Шинэ салбар');
    expect(String(out.body.error)).toContain('[Urgoo оношилгоо]');
    expect(sync().args).toMatchObject({ p_source: 'urgoo.mn', p_replace: false, p_events: [] });
  });

  it('returns [Urgoo оношилгоо] with the /schedule RSC snippet when the schema changes', async () => {
    w.site['/schedule'] = () => html(rscPage([['$', 'div', null, { films: [{ name: 'Кино', sessions: [{ cinemaName: IMAX, beginAt: '$D2026-12-18T13:10:00.000Z' }] }] }]], '<h1>Хуваарь</h1>'));
    const out = await run(handler, { method: 'GET', headers: CRON });
    const error = String(out.body.error);
    expect(out.body.ok).toBe(false);
    expect(out.body.summary).toBe('Амжилтгүй: new.urgoo.mn-ээс киноны цагийн хуваарь задалж чадсангүй');
    expect(error).toContain('[Urgoo оношилгоо]');
    expect(error).toContain('Сайтын төрөл: Next.js (App Router, RSC)');
    expect(error).toContain('GET new.urgoo.mn/schedule → 200 | text/html');
    expect(error).toContain('RSC (__next_f):');
    expect(error).toContain('"beginAt":"$D2026-12-18T13:10:00.000Z"');
    expect(error).toContain('beginAt×1="$D2026-12-18T13:10:00.000Z"');
    expect(w.outbound).toHaveLength(2);
    expect(sync().args).toMatchObject({ p_source: 'urgoo.mn', p_replace: false, p_events: [] });
  });

  it('respects robots.txt', async () => {
    w.site['/robots.txt'] = () => new Response('User-agent: *\nDisallow: /schedule\n', { status: 200 });
    const out = await run(handler, { method: 'GET', headers: CRON });
    expect(out.body.ok).toBe(false);
    expect(String(out.body.error)).toContain('robots.txt');
    expect(w.outbound.map((o) => o.url)).toEqual(['https://new.urgoo.mn/robots.txt']);
  });
});

describe('urgoo branches', () => {
  it('maps the confirmed UB branches and nothing else', () => {
    const name = (b: string | null) => siteVenue(URGOO, b)?.name ?? null;
    for (const b of [IMAX, 'Өргөө 1', 'Өргөө 1,5', 'өргөө хороолол', 'Urgoo 1', 'Urgoo IMAX']) expect([b, name(b)]).toEqual([b, IMAX]);
    for (const b of [PARK, 'Өргөө 7', 'Парк-Од', 'Park Od', 'Urgoo 7']) expect([b, name(b)]).toEqual([b, PARK]);
    // Хороолол: сайтын яг координат. Парк-Од: сайт Дарханы координат хавсаргасан тул бидний утга хэвээр.
    expect(siteVenue(URGOO, IMAX)).toMatchObject({ category: 'cinema', crowd: 400, lat: 47.9233, lng: 106.8748 });
    expect(siteVenue(URGOO, PARK)).toMatchObject({ category: 'cinema', crowd: 400, lat: 47.9025, lng: 106.9425 });
    for (const b of ['Бүх салбар', 'Салбар', '0001', 'Тэнгис 1', 'Монгол бөхийн өргөө', 'Өргөө 4 Эрдэнэт Хот', 'Өргөө 6 Дархан Хот', null]) expect([b, name(b)]).toEqual([b, null]);
  });

  it('splits province branches from unverified UB ones', () => {
    const show = (branch: string) => ({ title: 'X', startIso: '2026-12-18T20:00:00+08:00', durationMin: 100, hall: '1', branch });
    const r = buildSiteWaves(URGOO, [show('Өргөө 4 Эрдэнэт Хот'), show('Өргөө 6 Дархан Хот'), show('Өргөө 3'), show(PARK)], NOW);
    expect(r.outsideBranches).toEqual(['Өргөө 4 Эрдэнэт Хот', 'Өргөө 6 Дархан Хот']);
    expect(r.unmappedBranches).toEqual(['Өргөө 3']);
    expect(r.rows.map((x) => x.venue)).toEqual([PARK]);
  });

  it('keeps the diagnostic within 3,500 characters', () => {
    const text = formatSiteDiagnostic({ label: 'Urgoo', siteType: 'Next.js', probes: [{ url: 'https://new.urgoo.mn/schedule', status: 200, contentType: 'text/html', bytes: 10, showtimes: 0 }], branches: ['Өргөө 1'], keys: [], snippetFrom: 'https://new.urgoo.mn/schedule', snippet: 'z'.repeat(9000) });
    expect(text.startsWith('[Urgoo оношилгоо]\nСайтын төрөл: Next.js\nGET new.urgoo.mn/schedule → 200 | text/html | 10 тэмдэгт | үзвэр: 0')).toBe(true);
    expect(text.length).toBe(3500);
  });
});
