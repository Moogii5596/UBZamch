import { describe, expect, it } from 'vitest';
import { DEEP, dataKeys, detectSiteType, nextFlightJson, nextFlightText, pageJson, showtimesFromJson, showtimesFromScheduleText } from '../api/_cinemaRead';
import { rscPage } from './helpers';

const TREE = ['$', 'main', null, { children: ['$', 'div', null, { children: [['$', '$L5', null, { schedules: [{ movie: { title: 'Дуна "3"', duration: 155 }, branch: { name: 'Өргөө 7 Парк-Од' }, start_time: '2026-11-28T19:00:00+08:00', hall: 'Танхим 2' }] }]] }] }];

describe('Next.js App Router flight (self.__next_f.push)', () => {
  const page = rscPage([TREE, { meta: 'x' }], '<h1>Хуваарь</h1>');

  it('decodes and joins the escaped string payloads across push calls', () => {
    const flight = nextFlightText(page);
    expect(flight).toContain('"title":"Дуна \\"3\\""');
    expect(flight.split('\n').filter(Boolean)).toHaveLength(3);
    expect(nextFlightText('<script>self.__next_f.push([1,"a\\u003cb\\n"])</script><script>self.__next_f.push([1,"c"])</script>')).toBe('a<b\nc');
    expect(nextFlightText('<div>no flight</div>')).toBe('');
  });

  it('parses the JSON rows, skipping text rows and prefixed imports', () => {
    expect(nextFlightJson(page)).toEqual([TREE, { meta: 'x' }]);
    const mixed = '<script>self.__next_f.push([1,"1:\\"$Sreact.fragment\\"\\n2:I[123,[\\"a.js\\"],\\"default\\"]\\n3:T5,hello\\n4:{\\"date\\":\\"2026-11-28\\"}\\n"])</script>';
    expect(nextFlightJson(mixed)).toEqual([[123, ['a.js'], 'default'], { date: '2026-11-28' }]);
  });

  it('finds showtimes buried deep in the React element tree', () => {
    const docs = pageJson(page);
    expect(docs.flatMap((d) => showtimesFromJson(d, null, DEEP))).toEqual([{ title: 'Дуна "3"', startIso: '2026-11-28T19:00:00+08:00', durationMin: 155, hall: 'Танхим 2', branch: 'Өргөө 7 Парк-Од' }]);
    expect(dataKeys(docs).join(' ; ')).toMatch(/title×1="Дуна \\?"3\\?"".*|start_time×1/);
    expect(detectSiteType(page)).toBe('Next.js (App Router, RSC)');
    expect(detectSiteType('<script id="__NEXT_DATA__">{}</script>')).toBe('Next.js');
  });
});

describe('schedule text tokens (SSR fallback)', () => {
  const isBranch = (l: string) => /^өргөө\s/i.test(l);

  it('reads movie → duration → branch → date → times', () => {
    const page = `<h1>Цагийн хуваарь</h1>
      <div><h3>Zogsool</h3><span>PG-13</span><p>1 цаг 56 мин</p><b>Өргөө 1,5 IMAX Хороолол</b><i>2026-11-28</i><a>13:10</a><a>19:30</a><i>2026-11-29</i><a>20:00</a><b>Өргөө 7 Парк-Од</b><i>2026-11-28</i><a>21:15</a></div>
      <div><h3>Аватар</h3><p>2 цаг</p><b>Өргөө 7 Парк-Од</b><i>2026-11-28</i><a>18:00 | 22:40</a></div>
      <footer><p>Ажиллах цаг: 10:00 - 24:00</p></footer>`;
    const r = showtimesFromScheduleText(page, isBranch, '2026-11-28');
    expect(r.assumedToday).toBe(false);
    expect(r.showtimes.map((s) => `${s.title}|${s.branch}|${s.startIso.slice(0, 16)}|${s.durationMin}`)).toEqual([
      'Zogsool|Өргөө 1,5 IMAX Хороолол|2026-11-28T13:10|116',
      'Zogsool|Өргөө 1,5 IMAX Хороолол|2026-11-28T19:30|116',
      'Zogsool|Өргөө 1,5 IMAX Хороолол|2026-11-29T20:00|116',
      'Zogsool|Өргөө 7 Парк-Од|2026-11-28T21:15|116',
      'Аватар|Өргөө 7 Парк-Од|2026-11-28T18:00|120',
      'Аватар|Өргөө 7 Парк-Од|2026-11-28T22:40|120',
    ]);
  });

  it('works without headings (title = first line before the duration) and assumes today when no date is shown', () => {
    const page = '<div><span>Кино Нэг</span><span>16+</span><span>Драм</span><span>95 мин</span><span>Өргөө 7 Парк-Од</span><span>19:00</span></div><div><span>Кино Хоёр</span><span>1 цаг 40 мин</span><span>21:00</span></div>';
    const r = showtimesFromScheduleText(page, isBranch, '2026-11-28');
    expect(r.assumedToday).toBe(true);
    expect(r.showtimes.map((s) => `${s.title}|${s.branch}|${s.startIso.slice(0, 16)}|${s.durationMin}`)).toEqual(['Кино Нэг|Өргөө 7 Парк-Од|2026-11-28T19:00|95', 'Кино Хоёр|Өргөө 7 Парк-Од|2026-11-28T21:00|100']);
  });

  it('returns nothing from pages that are not a schedule', () => {
    expect(showtimesFromScheduleText('<h1>Тухай</h1><p>Бид 09:00–22:00 ажиллана</p><h2>Мэдээ</h2><p>19:00</p>', isBranch, '2026-11-28').showtimes).toEqual([]);
    expect(showtimesFromScheduleText('<div id="root"></div>', isBranch, '2026-11-28').showtimes).toEqual([]);
  });
});
