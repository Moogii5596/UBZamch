import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import handler from '../api/sync-primecineplex';
import { PRIME, primeActiveTab, primeShowtimes, primeTomorrowUrl, siteVenue } from '../api/_cinemaSite';
import { CRON, NOW, html, run, stubWorld, unstubWorld, type World } from './helpers';

// www.primecineplex.mn нүүр хуудасны бодит текстийн бүтэц (оношилгооноос), тагуудыг мөр болгосны дараа.
const HOME_TEXT = `Prime Cineplex
Sat, 28 - Nov
Zootopia 2
2D / G 0+ / 1H 56mins
Zaisan - ЗАЙСАН
11:20
G
19:30
VIP
Encanto - ЭНКАНТО
19:35
AT
Botanic - БОТАНИК
13:00
P
Dragon - ДРАГОН
19:40
4DX
21:50
PC
G: General
AT: Atmos
VIP: VIP hall
10:00
Avatar: Fire and Ash
2D / PG13 13+ / 2H 38mins
Zaisan - ЗАЙСАН
18:50
G
Dragon - ДРАГОН
22:15 R
G: General
Sun, 29 - Nov
Zootopia 2
2D / G 0+ / 1H 56mins
Encanto - ЭНКАНТО
20:00
G
G: General
Ажиллах цаг
09:00`;
const asPage = (text: string, extra = '') => `<html><body><header><a href="/login">Login</a><a href="/booking/1">Book</a></header><main>${text.split('\n').map((l) => `<div>${l}</div>`).join('')}</main>${extra}</body></html>`;

describe('prime cineplex homepage parser', () => {
  const shows = primeShowtimes(asPage(HOME_TEXT), NOW);
  const fmt = (s: (typeof shows)[number]) => `${s.title}|${s.branch}|${s.startIso.slice(0, 16)}|${s.durationMin}`;

  it('reads "1H 56mins" / "2H 38mins" durations', () => {
    expect(new Map(shows.map((s) => [s.title, s.durationMin]))).toEqual(new Map([['Zootopia 2', 116], ['Avatar: Fire and Ash', 158]]));
    expect(primeShowtimes(asPage('Кино\n2D / G 0+\nZaisan - ЗАЙСАН\n19:00\nG'), NOW)[0].durationMin).toBeNull(); // → 115 мин гэж тооцогдоно
  });

  it('attaches times to all four branches and both day tabs', () => {
    expect(shows.map(fmt)).toEqual([
      'Zootopia 2|Zaisan - ЗАЙСАН|2026-11-28T11:20|116',
      'Zootopia 2|Zaisan - ЗАЙСАН|2026-11-28T19:30|116',
      'Zootopia 2|Encanto - ЭНКАНТО|2026-11-28T19:35|116',
      'Zootopia 2|Botanic - БОТАНИК|2026-11-28T13:00|116',
      'Zootopia 2|Dragon - ДРАГОН|2026-11-28T19:40|116',
      'Zootopia 2|Dragon - ДРАГОН|2026-11-28T21:50|116',
      'Avatar: Fire and Ash|Zaisan - ЗАЙСАН|2026-11-28T18:50|158',
      'Avatar: Fire and Ash|Dragon - ДРАГОН|2026-11-28T22:15|158',
      'Zootopia 2|Encanto - ЭНКАНТО|2026-11-29T20:00|116',
    ]);
  });

  it('stops at the "G: General" legend: later times are ignored until the next branch', () => {
    expect(shows.some((s) => s.startIso.includes('T10:00') || s.startIso.includes('T09:00'))).toBe(false);
    expect(shows.every((s) => !/General|Atmos|VIP/.test(s.title))).toBe(true);
  });

  it('treats consecutive date headers as day-picker tabs: today\'s list stays on 2026-11-28', () => {
    // Бодит нүүр хуудас: «Өдөр сонгох» табууд киноны жагсаалтын ӨМНӨ дараалан байрладаг.
    const page = asPage('Өдөр сонгох | Choose a day:\nSat, 28 - Nov\nSun, 29 - Nov\nMon, 30 - Nov\nZootopia 2\n2D / G 0+ / 1H 56mins\nZaisan - ЗАЙСАН\n11:20\nG\n19:30\nVIP\nG: General\nAvatar: Fire and Ash\n2D / PG13 13+ / 2H 38mins\nDragon - ДРАГОН\n22:15\nR');
    expect(primeShowtimes(page, NOW).map(fmt)).toEqual([
      'Zootopia 2|Zaisan - ЗАЙСАН|2026-11-28T11:20|116',
      'Zootopia 2|Zaisan - ЗАЙСАН|2026-11-28T19:30|116',
      'Avatar: Fire and Ash|Dragon - ДРАГОН|2026-11-28T22:15|158',
    ]);
  });

  it('uses the active tab when the page marks one, and still honours a real per-day section header', () => {
    const tabs = '<div>Өдөр сонгох | Choose a day:</div><button class="day">Sat, 28 - Nov</button><button class="day active"><span>Sun, 29 - Nov</span></button>';
    const list = 'Zootopia 2\n2D / G 0+ / 1H 56mins\nZaisan - ЗАЙСАН\n19:30\nG';
    expect(primeActiveTab(tabs)).toBe('sun, 29 - nov');
    expect(primeShowtimes(`${tabs}${asPage(list)}`, NOW).map(fmt)).toEqual(['Zootopia 2|Zaisan - ЗАЙСАН|2026-11-29T19:30|116']);
    expect(primeActiveTab('<li aria-selected="true">Sat, 28 - Nov</li><li>Sun, 29 - Nov</li>')).toBe('sat, 28 - nov');
    expect(primeActiveTab('<button>Sat, 28 - Nov</button>')).toBeNull();
    // Табуудын дараа өдөр бүр өөрийн жагсаалттай (ганц огнооны гарчиг) бол тус тусдаа уншина.
    const sections = asPage(`Sat, 28 - Nov\nSun, 29 - Nov\n${list}\nG: General\nSun, 29 - Nov\n${list.replace('19:30', '20:00')}`);
    expect(primeShowtimes(sections, NOW).map((s) => s.startIso.slice(0, 16))).toEqual(['2026-11-28T19:30', '2026-11-29T20:00']);
  });

  it('infers the year around New Year in Ulaanbaatar time', () => {
    const dec31 = Date.parse('2026-12-31T23:30:00+08:00');
    const page = asPage('Fri, 1 - Jan\nКино\n2D / G 0+ / 1H 30mins\nZaisan - ЗАЙСАН\n12:00\nG');
    expect(primeShowtimes(page, dec31)[0].startIso).toBe('2027-01-01T12:00:00+08:00');
    expect(primeShowtimes(asPage('Thu, 31 - Dec\nКино\n2D / G 0+ / 1H 30mins\nZaisan - ЗАЙСАН\n12:00'), Date.parse('2027-01-01T00:30:00+08:00'))[0].startIso).toBe('2026-12-31T12:00:00+08:00');
  });

  it('maps the four branch headers to their own venues', () => {
    const v = (b: string) => siteVenue(PRIME, b);
    expect(v('Zaisan - ЗАЙСАН')).toMatchObject({ name: 'Prime Cineplex Зайсан', category: 'cinema', lat: 47.8879, lng: 106.9114, crowd: 350 });
    expect(v('Encanto - ЭНКАНТО')).toMatchObject({ name: 'Prime Cineplex Энканто', lat: 47.9061, lng: 106.9317, crowd: 350 });
    expect(v('Botanic - БОТАНИК')).toMatchObject({ name: 'Prime Cineplex Ботаник', lat: 47.9172, lng: 106.9965, crowd: 300 });
    expect(v('Dragon - ДРАГОН')).toMatchObject({ name: 'Prime Cineplex Драгон', lat: 47.9116, lng: 106.829, crowd: 350 });
    expect(v('Прайм Зайсан')?.name).toBe('Prime Cineplex Зайсан');
    expect(v('Zaisan Hill')).toBeNull();
    expect(v('Hunnu - ХҮННҮ')).toBeNull();
    expect(v('Тэнгис 1')).toBeNull();
  });

  it('looks for a public GET page for tomorrow only when the homepage lacks it', () => {
    expect(primeTomorrowUrl(asPage(HOME_TEXT, '<a href="/?date=2026-11-29">Sun</a>'), NOW, shows)).toBeNull();
    const todayOnly = shows.filter((s) => s.startIso.startsWith('2026-11-28'));
    expect(primeTomorrowUrl('<a href="/?date=2026-11-28">Sat</a><a href="/?date=2026-11-29">Sun</a>', NOW, todayOnly)).toBe('https://www.primecineplex.mn/?date=2026-11-29');
    expect(primeTomorrowUrl('<a href="/booking?date=2026-11-29">x</a><a href="https://other.mn/?d=2026-11-29">y</a><a href="/movies">z</a>', NOW, todayOnly)).toBeNull();
  });
});

describe('/api/sync-primecineplex', () => {
  let w: World;
  beforeEach(() => {
    w = stubWorld(['https://www.primecineplex.mn']);
    w.site = { '/robots.txt': () => new Response('', { status: 404 }), '/': () => html(asPage(HOME_TEXT)) };
  });
  afterEach(unstubWorld);
  const sync = () => w.rpcCalls.find((c) => c.fn === 'ubzamch_sync_events_v2')!;

  it('requires the cron secret or the admin PIN', async () => {
    expect((await run(handler, { method: 'GET' })).status).toBe(401);
    expect(w.outbound).toHaveLength(0);
    expect((await run(handler, { method: 'POST', body: { adminPin: '221617' } })).body.ok).toBe(true);
  });

  it('writes per-branch exit waves only under source primecineplex.mn with prime: ids', async () => {
    const out = await run(handler, { method: 'GET', headers: CRON });
    expect(w.outbound).toEqual([{ url: 'https://www.primecineplex.mn/robots.txt', method: 'GET' }, { url: 'https://www.primecineplex.mn/', method: 'GET' }]);
    expect(out.body).toMatchObject({ ok: true, upserted: 6, deactivated: 1, requests: 2, showtimes: 9, unmapped: [], skippedOutside: [] });
    expect(out.body.summary).toBe(
      'Дууслаа: 9 үзвэрээс 6 тарах давалгаа хадгаллаа (Prime Cineplex Зайсан: 1, Prime Cineplex Энканто: 2, Prime Cineplex Драгон: 3; өдрийн ганц танхимын 2-г хассан, 1 хуучирсан мөр нуусан)',
    );
    expect(w.rpcCalls.filter((c) => c.fn === 'ubzamch_sync_events_v2')).toHaveLength(1);
    expect(sync().args).toMatchObject({ p_source: 'primecineplex.mn', p_replace: true });
    const rows = sync().args.p_events as Record<string, unknown>[];
    expect(rows.map((r) => [r.external_id, r.venue, r.title, r.crowd_estimate])).toEqual([
      // Zootopia 19:30 + 116 + 10 = 21:36 ; Avatar 18:50 + 158 + 10 = 21:38 → Зайсанд 2 танхим
      ['prime:prime-cineplex-зайсан:2026-11-28T21:36+08:00', 'Prime Cineplex Зайсан', '2 танхим зэрэг тарна (Zootopia 2, Avatar: Fire and Ash)', 160],
      ['prime:prime-cineplex-энканто:2026-11-28T21:41+08:00', 'Prime Cineplex Энканто', 'Zootopia 2', 80],
      ['prime:prime-cineplex-драгон:2026-11-28T21:46+08:00', 'Prime Cineplex Драгон', 'Zootopia 2', 80],
      // Драгон: 21:50 → 23:56 ; 22:15 + 168 = 01:03 → тусдаа давалгаа
      ['prime:prime-cineplex-драгон:2026-11-28T23:56+08:00', 'Prime Cineplex Драгон', 'Zootopia 2', 80],
      ['prime:prime-cineplex-драгон:2026-11-29T01:03+08:00', 'Prime Cineplex Драгон', 'Avatar: Fire and Ash', 80],
      ['prime:prime-cineplex-энканто:2026-11-29T22:06+08:00', 'Prime Cineplex Энканто', 'Zootopia 2', 80],
    ]);
    expect(rows.every((r) => String(r.external_id).startsWith('prime:') && r.category === 'Кино' && r.ticket_url === 'https://www.primecineplex.mn/')).toBe(true);
    expect(rows.find((r) => r.venue === 'Prime Cineplex Драгон')).toMatchObject({ lat: 47.9116, lng: 106.829 });
    expect(String(out.body.error)).toContain('Өдрүүд: 2026-11-28, 2026-11-29');
  });

  it('fetches at most one extra public page for tomorrow, never a private one', async () => {
    const today = HOME_TEXT.slice(0, HOME_TEXT.indexOf('Sun, 29 - Nov'));
    w.site['/'] = () => html(asPage(today, '<a href="/booking?date=2026-11-29">Book</a><a href="/?date=2026-11-29">Sun</a><a href="/?date=2026-11-30">Mon</a>'));
    w.site['/?date=2026-11-29'] = () => html(asPage('Sun, 29 - Nov\nZootopia 2\n2D / G 0+ / 1H 56mins\nEncanto - ЭНКАНТО\n20:00\nG'));
    const out = await run(handler, { method: 'GET', headers: CRON });
    expect(w.outbound.map((o) => o.url)).toEqual(['https://www.primecineplex.mn/robots.txt', 'https://www.primecineplex.mn/', 'https://www.primecineplex.mn/?date=2026-11-29']);
    expect(out.body).toMatchObject({ ok: true, upserted: 6, requests: 3, showtimes: 9 });

    // Маргаашийн хуудас нээгдээгүй бол өнөөдрийн давалгаа хадгалагдана, хуучин мөр нуугдахгүй.
    w.rpcCalls.length = 0;
    w.site['/?date=2026-11-29'] = () => new Response('', { status: 500 });
    const partial = await run(handler, { method: 'GET', headers: CRON });
    expect(partial.body).toMatchObject({ ok: true, upserted: 5 });
    expect(sync().args.p_replace).toBe(false);
    expect(String(partial.body.error)).toContain('Маргаашийн хуудас нээгдсэнгүй');
  });

  it('reports a new branch under "Байршил шалгах" and returns [Prime оношилгоо] when nothing parses', async () => {
    w.site['/'] = () => html(asPage(`${HOME_TEXT}\nSat, 28 - Nov\nШинэ кино\n2D / G 0+ / 1H 40mins\nHunnu - ХҮННҮ\n20:00\nG`));
    const withNew = await run(handler, { method: 'GET', headers: CRON });
    expect(withNew.body).toMatchObject({ ok: true, unmapped: ['Hunnu - ХҮННҮ'] });
    expect(String(withNew.body.error)).toContain('Байршил шалгах (1): Hunnu - ХҮННҮ');
    expect((sync().args.p_events as { venue: string }[]).some((r) => /Hunnu|ХҮННҮ/.test(r.venue))).toBe(false);

    w.rpcCalls.length = 0;
    w.site['/'] = () => html('<main><h1>Prime Cineplex</h1><p>Coming soon</p><p>19:00</p></main>');
    const out = await run(handler, { method: 'GET', headers: CRON });
    expect(out.body.ok).toBe(false);
    expect(out.body.summary).toBe('Амжилтгүй: www.primecineplex.mn-ээс киноны цагийн хуваарь задалж чадсангүй');
    expect(String(out.body.error)).toContain('[Prime оношилгоо]');
    expect(String(out.body.error)).toContain('Coming soon');
    expect(sync().args).toMatchObject({ p_source: 'primecineplex.mn', p_replace: false, p_events: [] });
  });
});
