import { describe, expect, it } from 'vitest';
import { HISTORY_DAYS, HISTORY_PERIODS, fmtHour, hourInPeriod, hourStrip, peakSummary, periodHours, periodOfHour, zoneBars, type HourTotal, type ZoneHistoryRow } from '../shared/zoneHistory';

describe('time-of-day periods', () => {
  it('defines the four periods and "all"', () => {
    expect(periodHours('all')).toEqual(Array.from({ length: 24 }, (_, h) => h));
    expect(periodHours('morning')).toEqual([6, 7, 8, 9, 10, 11]);
    expect(periodHours('day')).toEqual([12, 13, 14, 15, 16, 17]);
    expect(periodHours('evening')).toEqual([18, 19, 20, 21, 22]);
    expect(HISTORY_PERIODS.map((p) => p.label)).toEqual(['Бүх цаг', '🌅 Өглөө (06–11)', '☀️ Өдөр (12–17)', '🌆 Орой (18–22)', '🌙 Шөнө (23–05)']);
    expect(HISTORY_DAYS).toEqual([{ key: 1, label: 'Өнөөдөр' }, { key: 7, label: '7 хоног' }, { key: 30, label: '30 хоног' }]);
  });

  it('night wraps midnight: 23, 0, 1, 2, 3, 4, 5', () => {
    expect(periodHours('night')).toEqual([23, 0, 1, 2, 3, 4, 5]);
    for (const h of [23, 0, 1, 2, 3, 4, 5]) expect(hourInPeriod(h, 'night')).toBe(true);
    for (const h of [6, 12, 18, 22]) expect(hourInPeriod(h, 'night')).toBe(false);
    expect(hourInPeriod(22, 'evening')).toBe(true);
    expect(hourInPeriod(23, 'evening')).toBe(false);
    expect(hourInPeriod(5, 'morning')).toBe(false);
    expect(hourInPeriod(6, 'morning')).toBe(true);
  });

  it('the four periods partition the 24 hours exactly once', () => {
    const all = (['morning', 'day', 'evening', 'night'] as const).flatMap(periodHours);
    expect([...all].sort((a, b) => a - b)).toEqual(Array.from({ length: 24 }, (_, h) => h));
    for (let h = 0; h < 24; h++) expect(hourInPeriod(h, periodOfHour(h))).toBe(true);
    expect([5, 6, 11, 12, 17, 18, 22, 23, 0].map(periodOfHour)).toEqual(['night', 'morning', 'morning', 'day', 'day', 'evening', 'evening', 'night', 'night']);
  });

  it('formats hours', () => {
    expect([0, 8, 23].map(fmtHour)).toEqual(['00:00', '08:00', '23:00']);
  });
});

describe('zone ranking bars', () => {
  const row = (zone_label: string, unique_devices: number, logged_in_devices: number, total_pings: number, peak_hour: number | null): ZoneHistoryRow => ({
    zone_id: zone_label, zone_label, unique_devices, logged_in_devices, guest_devices: unique_devices - logged_in_devices, total_pings, peak_hour,
  });

  it('ranks by unique drivers, then pings, and scales the bar to the busiest zone', () => {
    const bars = zoneBars([row('Зайсан', 3, 0, 40, 23), row('3,4-р хороолол', 12, 9, 300, 8), row('Төв', 6, 3, 90, 19), row('Вокзал', 3, 1, 55, 7)]);
    expect(bars.map((b) => b.zone_label)).toEqual(['3,4-р хороолол', 'Төв', 'Вокзал', 'Зайсан']);
    expect(bars.map((b) => b.rank)).toEqual([1, 2, 3, 4]);
    expect(bars.map((b) => b.widthPct)).toEqual([100, 50, 25, 25]);
    expect(bars[0]).toMatchObject({ unique_devices: 12, logged_in_devices: 9, guest_devices: 3, loggedInPct: 75, total_pings: 300, peakText: 'Оргил: 08:00' });
    expect(bars[3]).toMatchObject({ loggedInPct: 0, peakText: 'Оргил: 23:00' });
  });

  it('keeps a small zone visible and handles empty input', () => {
    const bars = zoneBars([row('Төв', 200, 100, 1, 9), row('Яармаг', 1, 0, 1, null)]);
    expect(bars[1]).toMatchObject({ widthPct: 4, peakText: null });
    expect(zoneBars([])).toEqual([]);
  });
});

describe('hour strip', () => {
  const h = (hour: number, unique_devices: number, top_zone_label: string | null = null): HourTotal => ({ hour, unique_devices, top_zone_label });

  it('renders one cell per hour of the period, in period order, filling gaps with zero', () => {
    const cells = hourStrip([h(23, 4, 'Зайсан'), h(1, 8, 'Төв'), h(4, 2, 'Вокзал')], 'night');
    expect(cells.map((c) => c.hour)).toEqual([23, 0, 1, 2, 3, 4, 5]);
    expect(cells.map((c) => c.label)).toEqual(['23', '00', '01', '02', '03', '04', '05']);
    expect(cells.map((c) => c.unique_devices)).toEqual([4, 0, 8, 0, 0, 2, 0]);
    expect(cells.map((c) => c.level)).toEqual([2, 0, 4, 0, 0, 1, 0]);
    expect(cells.filter((c) => c.isPeak).map((c) => c.hour)).toEqual([1]);
    expect(peakSummary(cells)).toBe('Хамгийн идэвхтэй: 01:00 · 8 жолооч · Төв');
  });

  it('shows 24 cells for "all" and ignores hours outside the selected period', () => {
    const all = hourStrip([h(8, 12, '3,4-р хороолол'), h(19, 6, 'Төв')], 'all');
    expect(all).toHaveLength(24);
    expect(all.find((c) => c.isPeak)).toMatchObject({ hour: 8, level: 4, top_zone_label: '3,4-р хороолол' });
    const morning = hourStrip([h(8, 12), h(19, 6)], 'morning');
    expect(morning.map((c) => c.hour)).toEqual([6, 7, 8, 9, 10, 11]);
    expect(morning.reduce((n, c) => n + c.unique_devices, 0)).toBe(12);
  });

  it('has no peak when there is no data', () => {
    const cells = hourStrip([], 'evening');
    expect(cells).toHaveLength(5);
    expect(cells.every((c) => c.level === 0 && !c.isPeak)).toBe(true);
    expect(peakSummary(cells)).toBeNull();
  });
});
