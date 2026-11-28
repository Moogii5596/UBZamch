import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MOVIE_MIN,
  EXIT_BUFFER_MIN,
  buildWaves,
  detectSiteType,
  embeddedJson,
  exitTimeMs,
  formatTengisDiagnostic,
  groupWaves,
  isEveningExit,
  isMainBranch,
  robotsAllows,
  scheduleSnippet,
  showtimesFromJson,
  showtimesFromFilmPage,
  showtimesFromNextData,
  filmDuration,
  filmUrlsFromHome,
  branchVenue,
  waveTitle,
  type Showtime,
} from '../api/_tengis';

const NOW = Date.parse('2026-11-28T10:00:00+08:00');
const at = (hhmm: string, day = '2026-11-28') => `${day}T${hhmm}:00+08:00`;
const show = (title: string, hhmm: string, durationMin: number | null = 120, hall: string | null = null, extra: Partial<Showtime> = {}): Showtime => ({
  title,
  startIso: at(hhmm),
  durationMin,
  hall,
  branch: null,
  ...extra,
});
const clock = (ms: number) => new Date(ms + 8 * 3_600_000).toISOString().slice(11, 16);

describe('exit time: duration + 10 minute buffer', () => {
  it('adds the buffer to the film length', () => {
    expect(clock(exitTimeMs(show('A', '19:00', 120)))).toBe('21:10');
    expect(clock(exitTimeMs(show('A', '22:30', 95)))).toBe('00:15');
    expect(EXIT_BUFFER_MIN).toBe(10);
  });

  it('falls back to 115 minutes when the duration is missing', () => {
    expect(DEFAULT_MOVIE_MIN).toBe(115);
    expect(clock(exitTimeMs(show('A', '19:00', null)))).toBe('21:05');
  });

  it('classifies evening and after-midnight exits', () => {
    const end = (hhmm: string, day?: string) => Date.parse(at(hhmm, day));
    expect(isEveningExit(end('17:29'))).toBe(false);
    expect(isEveningExit(end('17:30'))).toBe(true);
    expect(isEveningExit(end('23:59'))).toBe(true);
    expect(isEveningExit(end('00:40', '2026-11-29'))).toBe(true);
    expect(isEveningExit(end('04:59', '2026-11-29'))).toBe(true);
    expect(isEveningExit(end('05:00', '2026-11-29'))).toBe(false);
    expect(isEveningExit(end('13:00'))).toBe(false);
  });
});

describe('15-minute exit waves', () => {
  it('groups screenings whose exits fall within 15 minutes of the first one', () => {
    const waves = groupWaves([
      show('Кино 1', '19:00', 120, 'Танхим 1'), // 21:10
      show('Кино 2', '19:20', 110, 'Танхим 2'), // 21:20
      show('Кино 3', '19:10', 125, 'Танхим 3'), // 21:25  (+15 from 21:10 → same wave)
      show('Кино 4', '19:30', 107, 'Танхим 4'), // 21:27  (+17 → new wave)
      show('Кино 1', '21:30', 120, 'Танхим 1'), // 23:40
    ]);
    expect(waves.map((w) => `${clock(w.endMs)}×${w.hallCount}`)).toEqual(['21:10×3', '21:27×1', '23:40×1']);
    expect(waves[0].titles).toEqual(['Кино 1', 'Кино 2', 'Кино 3']);
    expect(clock(waves[0].startMs)).toBe('19:00');
  });

  it('counts halls: named halls once, unnamed screenings one hall each', () => {
    const [w] = groupWaves([show('A', '19:00', 120, 'Танхим 1'), show('A', '19:05', 120, 'Танхим 1'), show('B', '19:10', 115), show('C', '19:10', 115)]);
    expect(w.hallCount).toBe(3);
    expect(w.screenings).toBe(4);
    expect(groupWaves([show('A', '19:00'), show('B', '19:05')])[0].hallCount).toBe(2);
  });

  it('titles a single-hall wave with the film and a multi-hall wave with the count', () => {
    expect(waveTitle({ venue: 'Тэнгис кино театр', endMs: 0, startMs: 0, titles: ['Дуна 3'], hallCount: 1, screenings: 1 })).toBe('Дуна 3');
    expect(waveTitle({ venue: 'Тэнгис кино театр', endMs: 0, startMs: 0, titles: ['Кино 1', 'Кино 2', 'Кино 3'], hallCount: 3, screenings: 3 })).toBe('3 танхим зэрэг тарна (Кино 1, Кино 2, Кино 3)');
    expect(waveTitle({ venue: 'Тэнгис кино театр', endMs: 0, startMs: 0, titles: ['A', 'B', 'C', 'D'], hallCount: 4, screenings: 4 })).toBe('4 танхим зэрэг тарна (A, B, C…)');
  });
});

describe('buildWaves: evening and multi-hall filtering', () => {
  const result = buildWaves(
    [
      show('Өглөөний кино', '11:00', 100, 'Танхим 1'), // 12:50, ганц танхим → хасна
      show('Өдрийн A', '13:00', 110, 'Танхим 1'), // 15:00
      show('Өдрийн B', '13:05', 112, 'Танхим 2'), // 15:07 → өдрийн 2 танхим → үлдэнэ
      show('Оройн кино', '17:00', 100, 'Танхим 3'), // 18:50 → орой → үлдэнэ
      show('Шөнийн A', '21:40', 125, 'Танхим 1'), // 23:55
      show('Шөнийн B', '22:00', 115, 'Танхим 2'), // 00:05
      show('Шөнийн C', '22:10', 110, 'Танхим 3'), // 00:10 → 3 танхим
      show('Өнгөрсөн', '07:00', 100, 'Танхим 1'), // 08:50 < now
      show('Маргаашийн орой', '20:00', 120, 'Танхим 1', { startIso: at('20:00', '2026-11-29') }),
      show('Нөгөөдөр', '20:00', 120, 'Танхим 1', { startIso: at('20:00', '2026-11-30') }),
      show('Салбарын кино', '20:00', 120, 'Танхим 1', { branch: 'Тэнгис — Зайсан салбар' }),
    ],
    NOW,
  );

  it('keeps evening waves and daytime multi-hall waves, drops quiet daytime ones', () => {
    expect(result.rows.map((r) => `${r.title} @${clock(Date.parse(r.starts_at) + r.duration_minutes * 60_000)}`)).toEqual([
      '2 танхим зэрэг тарна (Өдрийн A, Өдрийн B) @15:00',
      'Оройн кино @18:50',
      '3 танхим зэрэг тарна (Шөнийн A, Шөнийн B, Шөнийн C) @23:55',
      'Маргаашийн орой @22:10',
    ]);
    expect(result.stats).toEqual({ showtimes: 11, inWindow: 9, waves: 5, droppedDaytime: 1, perVenue: { 'Тэнгис кино театр': 4 } });
  });

  it('maps to the Tengis venue with a capped crowd estimate', () => {
    expect(result.rows[0]).toMatchObject({ venue: 'Тэнгис кино театр', lat: 47.9228, lng: 106.9048, category: 'Кино', crowd_estimate: 160, needs_review: false, ticket_url: 'https://tengis.mn/' });
    expect(result.rows[1].crowd_estimate).toBe(80);
    expect(result.rows[2].crowd_estimate).toBe(240);
    const six = buildWaves(Array.from({ length: 7 }, (_, i) => show(`K${i}`, '20:00', 120, `Танхим ${i}`)), NOW);
    expect(six.rows[0].crowd_estimate).toBe(400);
  });

  it('gives each wave a stable id from its exit time and consistent start/duration', () => {
    expect(result.rows.map((r) => r.external_id)).toEqual([
      'tengis:main:2026-11-28T15:00+08:00',
      'tengis:main:2026-11-28T18:50+08:00',
      'tengis:main:2026-11-28T23:55+08:00',
      'tengis:main:2026-11-29T22:10+08:00',
    ]);
    const night = result.rows[2];
    expect(night.starts_at).toBe('2026-11-28T21:40:00+08:00');
    expect(night.duration_minutes).toBe(135);
  });

  it('reports other branches instead of pinning them on the main cinema', () => {
    expect(result.unmappedBranches).toEqual(['Тэнгис — Зайсан салбар']);
    expect(isMainBranch(null)).toBe(true);
    expect(isMainBranch('Тэнгис кино театр')).toBe(true);
    expect(isMainBranch('Tengis Cinema')).toBe(true);
    expect(isMainBranch('Тэнгис (төв салбар)')).toBe(true);
    expect(isMainBranch('Tengis Hunnu Mall')).toBe(false);
  });
});

describe('reading showtimes', () => {
  it('reads films with nested sessions', () => {
    const json = { data: [{ id: 1, title: 'Дуна 3', duration: 155, sessions: [{ start_time: '2026-11-28T19:00:00+08:00', hall: { name: 'Танхим 1' } }, { start_time: '2026-11-28 22:00', hall: 'IMAX' }] }] };
    expect(showtimesFromJson(json, '2026-11-28')).toEqual([
      { title: 'Дуна 3', startIso: at('19:00'), durationMin: 155, hall: 'Танхим 1', branch: null },
      { title: 'Дуна 3', startIso: at('22:00'), durationMin: 155, hall: 'IMAX', branch: null },
    ]);
  });

  it('reads flat session lists that reference a movie object', () => {
    const json = [{ movie: { name: 'Аватар', runtime: '2ц 40м' }, date: '2026-11-29', time: '20:30', hall_name: '3', cinema: 'Тэнгис' }];
    expect(showtimesFromJson(json, '2026-11-28')).toEqual([{ title: 'Аватар', startIso: at('20:30', '2026-11-29'), durationMin: 160, hall: '3', branch: 'Тэнгис' }]);
  });

  it('reads date → films → time lists, using today when no date is given', () => {
    const json = { schedule: [{ date: '2026.11.29', movies: [{ name: 'Кино А', duration: '110', times: ['14:00', '21:15'] }] }, { name: 'Кино Б', runtime: 95, showtimes: ['23:10'] }] };
    expect(showtimesFromJson(json, '2026-11-28').map((s) => `${s.title} ${s.startIso.slice(0, 16)} ${s.durationMin}`)).toEqual([
      'Кино А 2026-11-29T14:00 110',
      'Кино А 2026-11-29T21:15 110',
      'Кино Б 2026-11-28T23:10 95',
    ]);
  });

  it('ignores objects without a film title and de-duplicates', () => {
    expect(showtimesFromJson({ branches: [{ name: 'Тэнгис', open: '09:00' }], start_time: '2026-11-28 19:00' }, '2026-11-28')).toEqual([]);
    const dup = { title: 'Кино', duration: 100, sessions: [{ time: '19:00' }, { time: '19:00' }] };
    expect(showtimesFromJson(dup, '2026-11-28')).toHaveLength(1);
  });

  it('takes __NEXT_DATA__ only when it cleanly carries branch + date + time', () => {
    const wrap = (data: unknown) => `<html><div id="__next"></div><script id="__NEXT_DATA__" type="application/json">${JSON.stringify(data)}</script></html>`;
    const clean = wrap({ props: { pageProps: { films: [{ title: 'Zogsool', duration: 110, schedules: [{ branch: { name: 'Тэнгис Гэгээнтэн' }, date: '2026-11-28', times: ['16:00'] }, { branch: 'Тэнгис 1', date: '2026-11-28', time: '19:50' }] }] } } });
    expect(embeddedJson(clean)).toHaveLength(1);
    expect(showtimesFromNextData(clean).map((s) => `${s.branch} ${s.startIso.slice(0, 16)} ${s.durationMin}`)).toEqual(['Тэнгис Гэгээнтэн 2026-11-28T16:00 110', 'Тэнгис 1 2026-11-28T19:50 110']);
    // Кинонуудын жагсаалт л байвал (салбар, огноогүй) юу ч авахгүй — киноны хуудас руу шилжинэ.
    expect(showtimesFromNextData(wrap({ props: { pageProps: { films: [{ title: 'Zogsool', duration: 110, slug: 'zogsool', release_date: '2026-11-20', times: ['19:50'] }] } } }))).toEqual([]);
    expect(showtimesFromNextData('<div id="root"></div>')).toEqual([]);
  });
});

// tengis.mn/film/zogsool хуудасны бодит текстийн бүтэц (оношилгооноос).
const ZOGSOOL = `Zogsool
PG-13
Драм
Тэнгис 1
2026-11-28
19:50
2026-11-29
19:50
2026-11-30
19:50
Тэнгис Гэгээнтэн
2026-11-28
16:00
2026-11-29
16:30
2026-11-30
16:30
Үргэлжлэх хугацаа:
1
цаг
50
минут`;
const asHtml = (text: string, title = 'Zogsool') =>
  `<html><head><title>${title} | Тэнгис кино театр</title></head><body><nav><a href="/">Тэнгис кино театр</a><a href="/film/zogsool">Кино</a></nav><main>${text
    .split('\n')
    .map((l, i) => (i === 0 ? `<h1>${l}</h1>` : `<span>${l}</span>`))
    .join('')}</main><footer><p>Ажиллах цаг: 10:00 - 24:00</p><p>© 2026 Тэнгис</p></footer></body></html>`;

describe('tengis.mn film page (confirmed token stream)', () => {
  it('reads the multiline duration "1 ⏎ цаг ⏎ 50 ⏎ минут" as 110 minutes', () => {
    expect(filmDuration(ZOGSOOL)).toBe(110);
    expect(filmDuration('Үргэлжлэх хугацаа:\n2\nцаг')).toBe(120);
    expect(filmDuration('Үргэлжлэх хугацаа: 95 минут')).toBe(95);
    expect(filmDuration('Үргэлжлэх хугацаа:')).toBeNull();
    expect(filmDuration('Zogsool PG-13')).toBeNull();
  });

  it('attaches every time to its (branch, date) for both Тэнгис 1 and Тэнгис Гэгээнтэн', () => {
    for (const page of [ZOGSOOL, asHtml(ZOGSOOL)]) {
      const shows = showtimesFromFilmPage(page);
      expect(shows.map((s) => `${s.branch} ${s.startIso.slice(0, 16)}`)).toEqual([
        'Тэнгис 1 2026-11-28T19:50',
        'Тэнгис 1 2026-11-29T19:50',
        'Тэнгис 1 2026-11-30T19:50',
        'Тэнгис Гэгээнтэн 2026-11-28T16:00',
        'Тэнгис Гэгээнтэн 2026-11-29T16:30',
        'Тэнгис Гэгээнтэн 2026-11-30T16:30',
      ]);
      expect(shows.every((s) => s.title === 'Zogsool' && s.durationMin === 110 && s.startIso.endsWith(':00+08:00'))).toBe(true);
    }
  });

  it('handles several times per date, ignores times outside a branch/date and after the duration label', () => {
    const page = `Кино\nАжиллах цаг 10:00\nТэнгис 1\n21:00\n2026-11-28\n13:10\n19:50 22:30\nҮргэлжлэх хугацаа:\n95\nминут\n2026-11-28\n23:59\nТэнгис Гэгээнтэн\n2026-11-29\n18:00`;
    expect(showtimesFromFilmPage(page).map((s) => `${s.branch} ${s.startIso.slice(5, 16)} ${s.durationMin}`)).toEqual([
      'Тэнгис 1 11-28T13:10 95',
      'Тэнгис 1 11-28T19:50 95',
      'Тэнгис 1 11-28T22:30 95',
      'Тэнгис Гэгээнтэн 11-29T18:00 95',
    ]);
    expect(showtimesFromFilmPage('<h1>Удахгүй</h1><p>Үргэлжлэх хугацаа: 2 цаг</p>')).toEqual([]);
    expect(showtimesFromFilmPage(ZOGSOOL.replace(/Үргэлжлэх[\s\S]*$/, ''))[0].durationMin).toBeNull();
  });

  it('maps branch labels to their own radar venues', () => {
    expect(branchVenue('Тэнгис 1')).toMatchObject({ name: 'Тэнгис кино театр', lat: 47.9228, lng: 106.9048, crowd: 400 });
    expect(branchVenue('Tengis 1')?.name).toBe('Тэнгис кино театр');
    expect(branchVenue(null)?.name).toBe('Тэнгис кино театр');
    expect(branchVenue('Тэнгис Гэгээнтэн')).toMatchObject({ name: 'Тэнгис Гэгээнтэн', lat: 47.8977, lng: 106.9089, crowd: 300, category: 'cinema' });
    expect(branchVenue('Tengis Gegeenten')?.name).toBe('Тэнгис Гэгээнтэн');
    expect(branchVenue('Гэгээнтэн кино театр')?.name).toBe('Тэнгис Гэгээнтэн');
    expect(branchVenue('Тэнгис 2')).toBeNull();
    expect(branchVenue('Tengis Hunnu Mall')).toBeNull();
  });

  it('builds exit waves separately per branch', () => {
    // Хоёр салбарт ижил цагт тарах үзвэрүүд НЭГ давалгаа болж нийлэх ёсгүй.
    const other = ZOGSOOL.replace('Zogsool', 'Аватар').replace('2026-11-28\n16:00', '2026-11-28\n16:05\n19:55');
    const shows = [...showtimesFromFilmPage(ZOGSOOL), ...showtimesFromFilmPage(other)];
    const result = buildWaves(shows, NOW);
    expect(result.rows.map((r) => [r.external_id, r.venue, r.title, r.crowd_estimate])).toEqual([
      // Гэгээнтэн 16:00 / 16:05 + 110 + 10 → 18:00 (2 танхим)
      ['tengis:gegeenten:2026-11-28T18:00+08:00', 'Тэнгис Гэгээнтэн', '2 танхим зэрэг тарна (Zogsool, Аватар)', 160],
      // 19:50 + 120 = 21:50: Тэнгис 1-д 2 кино; Гэгээнтэнд 19:55 → 21:55 тусдаа
      ['tengis:main:2026-11-28T21:50+08:00', 'Тэнгис кино театр', '2 танхим зэрэг тарна (Zogsool, Аватар)', 160],
      ['tengis:gegeenten:2026-11-28T21:55+08:00', 'Тэнгис Гэгээнтэн', 'Аватар', 80],
      ['tengis:gegeenten:2026-11-29T18:30+08:00', 'Тэнгис Гэгээнтэн', '2 танхим зэрэг тарна (Zogsool, Аватар)', 160],
      ['tengis:main:2026-11-29T21:50+08:00', 'Тэнгис кино театр', '2 танхим зэрэг тарна (Zogsool, Аватар)', 160],
    ]);
    expect(result.rows.filter((r) => r.venue === 'Тэнгис Гэгээнтэн').every((r) => r.lat === 47.8977 && r.lng === 106.9089)).toBe(true);
    expect(result.stats.perVenue).toEqual({ 'Тэнгис кино театр': 2, 'Тэнгис Гэгээнтэн': 3 });
    expect(result.unmappedBranches).toEqual([]);
    // Багтаамжийн дээд хязгаар салбар тус бүрийнх: Гэгээнтэн 300.
    const many = buildWaves(Array.from({ length: 6 }, (_, i) => show(`K${i}`, '20:00', 120, null, { branch: 'Тэнгис Гэгээнтэн' })), NOW);
    expect(many.rows[0].crowd_estimate).toBe(300);
  });

  it('finds unique /film/{slug} URLs on the home page, in order', () => {
    const home = `<a href="/film/zogsool">Zogsool</a><a href="https://tengis.mn/film/avatar-3?x=1">Аватар</a><a href="/film/zogsool">дахин</a><a href="/login">Нэвтрэх</a>
      <script id="__NEXT_DATA__" type="application/json">{"films":[{"url":"/film/dune-3"}]}</script><a href="https://x.mn/film/other">x</a>`;
    expect(filmUrlsFromHome(home, 'https://tengis.mn/')).toEqual(['https://tengis.mn/film/zogsool', 'https://tengis.mn/film/avatar-3', 'https://tengis.mn/film/dune-3']);
  });
});

describe('politeness and diagnostics', () => {
  it('honours robots.txt for the wildcard agent, longest rule wins', () => {
    const robots = 'User-agent: Googlebot\nDisallow: /\n\nUser-agent: *\nDisallow: /admin\nDisallow: /api/\nAllow: /api/schedule\n';
    expect(robotsAllows(robots, '/')).toBe(true);
    expect(robotsAllows(robots, '/schedule')).toBe(true);
    expect(robotsAllows(robots, '/admin/x')).toBe(false);
    expect(robotsAllows(robots, '/api/movies')).toBe(false);
    expect(robotsAllows(robots, '/api/schedule/today')).toBe(true);
    expect(robotsAllows('User-agent: *\nDisallow: /', '/schedule')).toBe(false);
    expect(robotsAllows('', '/anything')).toBe(true);
  });

  it('detects the site type', () => {
    expect(detectSiteType('<script id="__NEXT_DATA__">{}</script>')).toBe('Next.js');
    expect(detectSiteType('<script>window.__NUXT__={}</script>')).toBe('Nuxt');
    expect(detectSiteType('<link href="/wp-content/themes/x.css">')).toBe('WordPress');
    expect(detectSiteType('<div id="root"></div><script src="/assets/index.js"></script>')).toContain('SPA');
    expect(detectSiteType(`<main><h1>Кино</h1><p>${'текст '.repeat(100)}</p></main>`)).toBe('SSR HTML');
  });

  it('formats a compact diagnostic within the limit', () => {
    const text = formatTengisDiagnostic({
      siteType: 'SSR HTML',
      probes: [{ url: 'https://tengis.mn/', status: 200, contentType: 'text/html; charset=utf-8', bytes: 48211, showtimes: 0 }, { url: 'https://tengis.mn/schedule', status: 403 }],
      discovered: ['https://tengis.mn/schedule'],
      scripts: ['https://tengis.mn/static/js/app.js'],
      snippetFrom: 'https://tengis.mn/',
      snippet: scheduleSnippet(`<p>${'a '.repeat(300)}</p><h2>Хуваарь</h2><p>Дуна 19:30</p>`, 'text/html'),
    });
    expect(text).toContain('[Tengis оношилгоо]');
    expect(text).toContain('Сайтын төрөл: SSR HTML');
    expect(text).toContain('Олдсон /film хуудас: tengis.mn/schedule');
    expect(text).toContain('GET tengis.mn/ → 200 | text/html | 48211 тэмдэгт | үзвэр: 0');
    expect(text).toContain('GET tengis.mn/schedule → 403');
    expect(text).toContain('Дуна 19:30');
    expect(formatTengisDiagnostic({ siteType: 'x', probes: [], discovered: [], scripts: [], snippetFrom: 'https://tengis.mn/', snippet: 'z'.repeat(9000) }).length).toBe(3000);
  });
});
