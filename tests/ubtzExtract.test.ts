import { describe, expect, it } from 'vitest';
import { analyze, extractAll, extractFromBody, parseTime, weekday } from '../scripts/ubtz/extract.mjs';

describe('ubtz schedule extractor', () => {
  it('parses plain and ISO times', () => {
    expect(parseTime('6:05')).toEqual({ time: '06:05', date: null });
    expect(parseTime('2026-11-29T07:20:00')).toEqual({ time: '07:20', date: '2026-11-29' });
    expect(parseTime('Замын-Үүд')).toBeNull();
  });

  it('maps dates to Monday=1 … Sunday=7', () => {
    expect(weekday('2026-11-30')).toBe(1);
    expect(weekday('2026-11-29')).toBe(7);
  });

  it('reads trip rows that arrive in Ulaanbaatar and skips other destinations', () => {
    const body = { data: [
      { train_no: '276', from_station: 'Замын-Үүд', to_station: 'Улаанбаатар', departure_time: '16:40', arrival_time: '2026-11-30T07:20:00' },
      { train_no: '275', from_station: 'Улаанбаатар', to_station: 'Замын-Үүд', departure_time: '16:40', arrival_time: '07:20' },
    ] };
    expect(extractFromBody(body)).toEqual([
      { date: '2026-11-30', trainNo: '276', from: 'Замын-Үүд', to: 'Улаанбаатар', depTime: '16:40', arrTime: '07:20', source: null },
    ]);
  });

  it('reads stop lists and inherits the train number and search date', () => {
    const body = { trains: [{ trainNo: '272', stops: [
      { station: 'Дархан', arrival: '03:10' },
      { station: 'Улаанбаатар', arrival: '06:35' },
    ] }] };
    const rows = extractAll([{ url: 'https://x/api/search?date=2026-12-01', body }]);
    expect(rows).toMatchObject([{ date: '2026-12-01', trainNo: '272', arrTime: '06:35' }]);
  });

  it('tells daily trains from weekday-only trains', () => {
    const dates = ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-07'];
    const rows = [
      ...dates.map((date) => ({ date, trainNo: '276', from: null, to: 'Улаанбаатар', depTime: null, arrTime: '07:20', source: null })),
      ...['2026-11-30', '2026-12-07'].map((date) => ({ date, trainNo: '24', from: null, to: 'Улаанбаатар', depTime: null, arrTime: '14:35', source: null })),
    ];
    const { trains } = analyze(rows);
    expect(trains.find((t) => t.trainNo === '276')?.pattern).toBe('Хайсан бүх өдөр явсан (өдөр бүр)');
    expect(trains.find((t) => t.trainNo === '24')?.pattern).toBe('Гарагаар: Даваа');
  });
});
