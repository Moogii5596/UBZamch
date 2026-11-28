import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { airlineName, cellText, parseSeasonalArrivals, toScheduleRows } from '../shared/ubnTimetable';
import { FLIGHT_CROWD } from '../shared/crowdEstimates';

const CROWD_DOMESTIC = FLIGHT_CROWD.domestic;
const CROWD_LONG_HAUL = FLIGHT_CROWD.longHaul;

const fixture = (name: string) => readFileSync(new URL(`./fixtures/ubn/${name}`, import.meta.url), 'utf8');
const INTL = fixture('seasonal-arr-intl-2026-11-28.html');
const DOM = fixture('seasonal-arr-dom-2026-11-28.html');

describe('parseSeasonalArrivals — real airport responses', () => {
  const intl = parseSeasonalArrivals(INTL, { domestic: false });
  const dom = parseSeasonalArrivals(DOM, { domestic: true });

  it('parses every international and domestic row', () => {
    expect(intl.ok && intl.flights.length).toBe(59);
    expect(intl.ok && intl.skipped).toEqual([]);
    expect(dom.ok && dom.flights.length).toBe(20);
    expect(dom.ok && dom.skipped).toEqual([]);
  });

  it('reads flight, origin, airline, per-day times and validity', () => {
    if (!intl.ok) throw new Error(intl.error);
    expect(intl.flights[0]).toEqual({
      flightNo: 'MGL138',
      origin: 'Франкфурт',
      airline: 'МИАТ',
      logo: 'om',
      times: [
        { dow: 2, time: '04:45' },
        { dow: 4, time: '04:45' },
        { dow: 6, time: '04:45' },
      ],
      validFrom: '2026-10-25',
      validTo: '2027-03-26',
      domestic: false,
    });
    const korean = intl.flights.find((f) => f.flightNo.startsWith('KAL'));
    expect(korean).toMatchObject({ airline: 'Korean Air', origin: 'Сөүл/Инчеон' });
  });

  it('keeps every validity range inside the 2026-10-25 … 2027-03-27 season', () => {
    if (!intl.ok || !dom.ok) throw new Error('parse failed');
    for (const f of [...intl.flights, ...dom.flights]) {
      expect(f.validFrom >= '2026-10-25' && f.validTo <= '2027-03-27', f.flightNo).toBe(true);
    }
  });

  it('marks domestic rows and estimates a smaller crowd', () => {
    if (!dom.ok) throw new Error(dom.error);
    expect(dom.flights.every((f) => f.domestic)).toBe(true);
    const rows = toScheduleRows(dom.flights);
    expect(rows.every((r) => r.crowd === CROWD_DOMESTIC)).toBe(true);
  });

  it('groups days that share a landing time into one schedule row', () => {
    if (!intl.ok) throw new Error(intl.error);
    const rows = toScheduleRows(intl.flights.filter((f) => f.flightNo === 'MGL138'));
    // Үндсэн Мя/Пү/Бя + өвлийн оргилын нэмэлт Даваа (өөр хугацаатай) — хоёр тусдаа мөр.
    expect(rows).toEqual([
      expect.objectContaining({ flightNo: 'MGL138', startTime: '04:45', daysOfWeek: [2, 4, 6], validFrom: '2026-10-25', validTo: '2027-03-26', crowd: CROWD_LONG_HAUL }),
      expect.objectContaining({ flightNo: 'MGL138', startTime: '04:45', daysOfWeek: [1], validFrom: '2026-12-20', validTo: '2027-02-14' }),
    ]);
  });
});

describe('parseSeasonalArrivals — defensive', () => {
  it('rejects the live-board bot challenge instead of returning empty data', () => {
    const r = parseSeasonalArrivals(fixture('today-arrivals-409-challenge-2026-11-28.html'), { domestic: false });
    expect(r).toEqual({ ok: false, error: 'Хүснэгт олдсонгүй' });
  });

  it('rejects a changed header', () => {
    const r = parseSeasonalArrivals(INTL.replace('Хаанаас', 'Origin'), { domestic: false });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toContain('Хаанаас');
  });

  it('skips a malformed row and keeps the rest', () => {
    const broken = INTL.replace('MGL138', 'ЭНЭ БИШ');
    const r = parseSeasonalArrivals(broken, { domestic: false });
    expect(r.ok && r.flights.length).toBe(58);
    expect(r.ok && r.skipped).toEqual(['ЭНЭ БИШ: нислэгийн дугаар танигдсангүй']);
  });

  it('skips a row with an unreadable time', () => {
    const r = parseSeasonalArrivals(INTL.replace('>04:45\n', '>4:45pm\n'), { domestic: false });
    expect(r.ok && r.skipped[0]).toBe('MGL138: цаг танигдсангүй («4:45pm»)');
  });

  it('fails when no rows survive', () => {
    const head = INTL.slice(0, INTL.indexOf('</thead>') + 8) + '</table>';
    expect(parseSeasonalArrivals(head, { domestic: false })).toMatchObject({ ok: false });
  });
});

describe('helpers', () => {
  it('cellText strips tags and decodes entities', () => {
    expect(cellText(' Аялалын <br /> дугаар ')).toBe('Аялалын дугаар');
    expect(cellText('A&amp;B&#39;s&nbsp;x')).toBe("A&B's x");
  });
  it('airlineName falls back to the prefix', () => {
    expect(airlineName('MGL138', 'om')).toBe('МИАТ');
    expect(airlineName('FOM123', 'fom')).toBe('FOM');
  });
});

describe('flight numbers match the airport tables exactly', () => {
  const rawFlightCells = (html: string) => {
    const body = html.slice(html.indexOf('</thead>'), html.indexOf('</table>'));
    return (body.match(/<tr[^>]*>[\s\S]*?<\/tr>/g) ?? []).map((r) => cellText((r.match(/<td[^>]*>[\s\S]*?<\/td>/) ?? [''])[0]));
  };

  it('every imported number is the source cell verbatim, in order', () => {
    const intl = parseSeasonalArrivals(INTL, { domestic: false });
    const dom = parseSeasonalArrivals(DOM, { domestic: true });
    if (!intl.ok || !dom.ok) throw new Error('parse failed');
    expect(intl.flights.map((f) => f.flightNo)).toEqual(rawFlightCells(INTL));
    expect(dom.flights.map((f) => f.flightNo)).toEqual(rawFlightCells(DOM));
  });

  it('all numbers are a 3-letter ICAO prefix plus 3–4 digits', () => {
    const intl = parseSeasonalArrivals(INTL, { domestic: false });
    const dom = parseSeasonalArrivals(DOM, { domestic: true });
    if (!intl.ok || !dom.ok) throw new Error('parse failed');
    for (const f of [...intl.flights, ...dom.flights]) expect(f.flightNo, f.flightNo).toMatch(/^[A-Z]{3}\d{3,4}$/);
  });
});
