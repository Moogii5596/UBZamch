import { describe, expect, it } from 'vitest';
import { DEEP, dataKeys, detectSiteType, nextFlightJson, nextFlightRows, nextFlightText, showtimesFromJson } from '../api/_cinemaRead';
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
    const docs = nextFlightJson(page);
    expect([...nextFlightRows(page).keys()]).toEqual(['2', '3']);
    expect(docs.flatMap((d) => showtimesFromJson(d, null, DEEP))).toEqual([{ title: 'Дуна "3"', startIso: '2026-11-28T19:00:00+08:00', durationMin: 155, hall: 'Танхим 2', branch: 'Өргөө 7 Парк-Од' }]);
    expect(dataKeys(docs).join(' ; ')).toMatch(/title×1="Дуна \\?"3\\?"".*|start_time×1/);
    expect(detectSiteType(page)).toBe('Next.js (App Router, RSC)');
    expect(detectSiteType('<script id="__NEXT_DATA__">{}</script>')).toBe('Next.js');
  });
});
