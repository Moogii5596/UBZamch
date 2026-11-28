import { describe, expect, it } from 'vitest';
import {
  demandLevel,
  fillPctFromObject,
  formatSeatDiagnostic,
  isMapless,
  occupancyFromPct,
  occupancyFromStats,
  roundCrowd,
  roundPct,
  scanSeatJson,
  seatStatsFromObject,
} from '../api/_seats';

describe('rounding', () => {
  it('rounds the fill percentage to the nearest 5 and clamps it', () => {
    expect([0, 2, 3, 72.4, 72.5, 77.5, 98, 100, 140, -5].map(roundPct)).toEqual([0, 0, 5, 70, 75, 80, 100, 100, 100, 0]);
  });

  it('rounds the crowd to 10s below 500 and 50s above, never to an exact count', () => {
    expect([0, 4, 37, 244, 499, 500, 1524, 1576, 2499].map(roundCrowd)).toEqual([0, 10, 40, 240, 500, 500, 1500, 1600, 2500]);
  });
});

describe('demandLevel thresholds', () => {
  it.each([
    [65, 100, 'high'],
    [10, 800, 'high'],
    [64, 799, 'medium'],
    [30, 50, 'medium'],
    [5, 250, 'medium'],
    [29, 249, 'low'],
    [0, 0, 'low'],
    [null, null, 'low'],
    [null, 2500, 'high'],
  ] as const)('%s%% · %s хүн → %s', (pct, crowd, level) => {
    expect(demandLevel(pct, crowd)).toBe(level);
  });
});

describe('occupancy', () => {
  it('uses occupied seats as the crowd when the seat total is known', () => {
    expect(occupancyFromStats({ total: 2100, occupied: 1583 }, 2500)).toEqual({ fillPct: 75, crowd: 1600, demand: 'high' });
    expect(occupancyFromStats({ total: 600, occupied: 240 }, null)).toEqual({ fillPct: 40, crowd: 240, demand: 'medium' });
    expect(occupancyFromStats({ total: 300, occupied: 31 }, null)).toEqual({ fillPct: 10, crowd: 30, demand: 'low' });
    expect(occupancyFromStats({ total: 400, occupied: 400 }, null)?.fillPct).toBe(100);
  });

  it('rejects tiny or inconsistent seat counts', () => {
    expect(occupancyFromStats({ total: 8, occupied: 4 }, null)).toBeNull();
    expect(occupancyFromStats({ total: 0, occupied: 0 }, null)).toBeNull();
    expect(occupancyFromStats({ total: 500, occupied: 900 }, null)).toEqual({ fillPct: 100, crowd: 500, demand: 'high' });
  });

  it('uses venue capacity when only a percentage is known, and needs that capacity', () => {
    expect(occupancyFromPct(73, 2000)).toEqual({ fillPct: 75, crowd: 1500, demand: 'high' });
    expect(occupancyFromPct(20, 600)).toEqual({ fillPct: 20, crowd: 120, demand: 'low' });
    expect(occupancyFromPct(50, null)).toBeNull();
    expect(occupancyFromPct(140, 500)).toBeNull();
  });

  it('recognises mapless seatmap types', () => {
    for (const t of ['no_seatmap', 'no_scheme', 'NO_SEATMAP', 'mapless', 'none']) expect(isMapless(t), t).toBe(true);
    for (const t of ['seatmap', 'scheme', 'mixed', 2, null, undefined]) expect(isMapless(t), String(t)).toBe(false);
  });
});

describe('reading seat counts from JSON', () => {
  it('reads total / available / sold fields from one object', () => {
    expect(seatStatsFromObject({ total_seats: 1000, available_seats: 250 })).toEqual({ total: 1000, occupied: 750 });
    expect(seatStatsFromObject({ capacity: 600, sold: 150 })).toEqual({ total: 600, occupied: 150 });
    expect(seatStatsFromObject({ available: '40', sold: '60' })).toEqual({ total: 100, occupied: 60 });
    expect(seatStatsFromObject({ total: 100 })).toBeNull();
    expect(seatStatsFromObject({ id: 5, price: 20000 })).toBeNull();
    expect(fillPctFromObject({ fill_percent: 62 })).toBe(62);
    expect(fillPctFromObject({ occupancy_rate: 0.5 })).toBe(50);
    expect(fillPctFromObject({ percent: 500 })).toBeNull();
  });

  it('counts individual seats by status across nested sectors and rows', () => {
    const seat = (i: number, status: string) => ({ id: i, row: 1, number: i, status });
    const json = {
      sectors: [
        { name: 'A', rows: [{ seats: [...Array.from({ length: 30 }, (_, i) => seat(i, 'sold')), ...Array.from({ length: 10 }, (_, i) => seat(100 + i, 'available'))] }] },
        { name: 'B', rows: [{ seats: [...Array.from({ length: 15 }, (_, i) => seat(200 + i, 'reserved')), ...Array.from({ length: 45 }, (_, i) => seat(300 + i, 'free'))] }] },
      ],
    };
    const scan = scanSeatJson(json);
    expect(scan.stats).toEqual({ total: 100, occupied: 45 });
    expect(scan.seatObjects).toBe(100);
    expect(scan.statusCounts).toEqual({ 'status=sold': 30, 'status=available': 10, 'status=reserved': 15, 'status=free': 45 });
    expect(occupancyFromStats(scan.stats!, null)).toEqual({ fillPct: 45, crowd: 50, demand: 'medium' });
  });

  it('handles boolean flags and treats "unavailable" as occupied', () => {
    const seats = [
      ...Array.from({ length: 60 }, (_, i) => ({ x: i, y: 1, is_available: false })),
      ...Array.from({ length: 40 }, (_, i) => ({ x: i, y: 2, is_available: true })),
    ];
    expect(scanSeatJson({ seats }).stats).toEqual({ total: 100, occupied: 60 });
    const words = Array.from({ length: 50 }, (_, i) => ({ row: 1, seat: i, state: i < 20 ? 'unavailable' : 'available' }));
    expect(scanSeatJson(words).stats).toEqual({ total: 50, occupied: 20 });
  });

  it('sums zone-level counts for general-admission areas, mixed with seats', () => {
    const json = {
      zones: [
        { name: 'Standing', total: 800, available: 200 },
        { name: 'VIP', quantity: 100, sold: 90 },
      ],
      seats: Array.from({ length: 100 }, (_, i) => ({ row: 1, number: i, status: i < 50 ? 'sold' : 'available' })),
    };
    expect(scanSeatJson(json).stats).toEqual({ total: 1000, occupied: 740 });
  });

  it('refuses to guess when statuses are numeric codes, but reports their distribution', () => {
    const seats = [...Array.from({ length: 70 }, (_, i) => ({ row: 1, number: i, status: 2 })), ...Array.from({ length: 30 }, (_, i) => ({ row: 2, number: i, status: 1 }))];
    const scan = scanSeatJson({ data: seats });
    expect(scan.stats).toBeNull();
    expect(scan.seatObjects).toBe(100);
    expect(scan.statusCounts).toEqual({ 'status=2': 70, 'status=1': 30 });
    expect(scan.sample).toEqual({ row: 1, number: 0, status: 2 });
  });

  it('returns nothing for responses without seat data or with too few seats', () => {
    expect(scanSeatJson({ id: 1, palace: 'UB Palace', seatmap_type: 'no_seatmap' }).stats).toBeNull();
    expect(scanSeatJson({ seats: [{ row: 1, number: 1, status: 'sold' }] }).stats).toBeNull();
    expect(scanSeatJson(null).stats).toBeNull();
  });
});

describe('formatSeatDiagnostic', () => {
  it('shows status, keys, status distribution and one seat, within the limit', () => {
    const scan = scanSeatJson({ data: Array.from({ length: 40 }, (_, i) => ({ row: 1, number: i, status: i % 2 })) });
    const text = formatSeatDiagnostic('14052', [
      { url: 'https://ticket.mn/v1/eventdates/14052/mixed-seatmap/', status: 200, keys: ['data'], scan },
      { url: 'https://ticket.mn/v1/upcoming_v3/d/14052/', status: 401 },
    ]);
    expect(text).toContain('[Суудлын оношилгоо] eventdate id=14052');
    expect(text).toContain('GET ticket.mn/v1/eventdates/14052/mixed-seatmap/ → 200 | keys: data | суудлын объект: 40 (status=0:20, status=1:20)');
    expect(text).toContain('нэг суудал: {"row":1,"number":0,"status":0}');
    expect(text).toContain('GET ticket.mn/v1/upcoming_v3/d/14052/ → 401');
    expect(text.length).toBeLessThanOrEqual(1800);
  });
});
