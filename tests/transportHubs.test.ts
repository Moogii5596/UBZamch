import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_AIRPORT_WAVES,
  DEFAULT_TENGER_WINDOWS,
  DEFAULT_TRANSPORT_SCHEDULES,
  DEFAULT_VOKZAL_INTERNATIONAL,
  DEFAULT_VOKZAL_TRAINS,
  vokzalTrains,
  FLIGHT_BUFFER_MIN,
  buildHubPins,
  hubById,
  nextArrival,
  rowToSchedule,
  waveStatus,
  type TransportSchedule,
} from '../shared/transportHubs';
import { getTrains } from '../src/services/dataService';

const ub = (s: string) => Date.parse(`${s}:00+08:00`);
const wave = (patch: Partial<TransportSchedule>): TransportSchedule => ({
  id: 't', hubId: 'airport', transportType: 'flight', label: 'Тест', startTime: '17:45', endTime: null,
  daysOfWeek: [1, 2, 3, 4, 5, 6, 7], crowd: 350, demand: 'high', isEstimated: true, isActive: true, notes: null, ...patch,
});

describe('Khushig Valley airport hub', () => {
  it('is in the hub directory at the Khushig Valley coordinates', () => {
    const hub = hubById('airport');
    expect(hub).toMatchObject({ lat: 47.6469, lng: 106.8198, defaultType: 'flight' });
    expect(hub?.name).toContain('Чингис хаан');
  });

  it('seeds the three estimated international arrival waves', () => {
    expect(DEFAULT_AIRPORT_WAVES.map((w) => [w.startTime, w.label, w.crowd, w.demand, w.isEstimated, w.transportType, w.hubId])).toEqual([
      ['17:45', 'Оройн олон улсын нислэгүүд (Сөүл / Токио)', 350, 'high', true, 'flight', 'airport'],
      ['22:30', 'Шөнийн олон улсын буулт (Сөүл / Бээжин)', 400, 'high', true, 'flight', 'airport'],
      ['01:15', 'Шөнө дундын олон улсын буулт', 300, 'high', true, 'flight', 'airport'],
    ]);
  });

  it('migration 0012 allows the airport hub and flight type and seeds the same waves', () => {
    const sql = readFileSync(new URL('../supabase/migrations/0012_ubzamch_airport_hub.sql', import.meta.url), 'utf8');
    expect(sql).toContain("check (hub_id in ('vokzal', 'dragon_bus', 'tenger_bus', 'airport'))");
    expect(sql).toContain("check (transport_type in ('train', 'bus', 'flight'))");
    expect(sql).toContain("p_hub_id not in ('vokzal', 'dragon_bus', 'tenger_bus', 'airport')");
    expect(sql).toContain("p_transport_type not in ('train', 'bus', 'flight')");
    for (const w of DEFAULT_AIRPORT_WAVES) {
      expect(sql).toContain(`('airport', 'flight', '${w.label}', '${w.startTime}'`);
    }
  });
});

describe('flight +35 min customs & baggage buffer', () => {
  const flight = wave({});

  it('stays idle until 5 minutes before landing', () => {
    expect(waveStatus(flight, ub('2026-11-28T17:39'))).toBeNull();
    expect(waveStatus(flight, ub('2026-11-28T12:00'))).toBeNull();
  });

  it('is amber pre-surge from landing −5 min through landing +34 min', () => {
    const before = waveStatus(flight, ub('2026-11-28T17:40'));
    expect(before?.state).toBe('surge');
    expect(before?.minutesSinceArrival).toBe(-5);
    expect(before?.minutesToPeak).toBe(40);

    const landed = waveStatus(flight, ub('2026-11-28T17:45'));
    expect(landed).toMatchObject({ state: 'surge', text: 'Буусан · гаалиар гарч байна', minutesToPeak: FLIGHT_BUFFER_MIN });

    const last = waveStatus(flight, ub('2026-11-28T18:19'));
    expect(last).toMatchObject({ state: 'surge', minutesSinceArrival: 34, text: 'Буусан · гаалиар гарч байна', minutesToPeak: 1 });
  });

  it('is green peak from landing +35 min to landing +75 min', () => {
    const start = waveStatus(flight, ub('2026-11-28T18:20'));
    expect(start).toMatchObject({ state: 'peak', minutesSinceArrival: 35, text: 'Зорчигчид гарч ирж байна · Холын дуудлага', minutesToPeak: 0 });
    expect(waveStatus(flight, ub('2026-11-28T18:45'))?.state).toBe('peak');
    expect(waveStatus(flight, ub('2026-11-28T19:00'))).toMatchObject({ state: 'peak', minutesSinceArrival: 75 });
    expect(waveStatus(flight, ub('2026-11-28T19:01'))).toBeNull();
  });

  it('carries a late landing across midnight (peak belongs to the landing day)', () => {
    const late = wave({ startTime: '23:40', daysOfWeek: [1] }); // зөвхөн Даваа
    // 2026-06-01 = Даваа. Оргил: Мягмарын 00:15–00:55.
    expect(waveStatus(late, ub('2026-06-01T23:50'))?.state).toBe('surge');
    expect(waveStatus(late, ub('2026-06-02T00:20'))?.state).toBe('peak');
    expect(waveStatus(late, ub('2026-06-01T00:20'))).toBeNull(); // Ням гарагийн буулт байхгүй
    expect(waveStatus(late, ub('2026-06-03T00:20'))).toBeNull();
  });

  it('handles the 01:15 midnight wave and hidden rows', () => {
    const night = wave({ startTime: '01:15' });
    expect(waveStatus(night, ub('2026-11-29T01:10'))?.state).toBe('surge');
    expect(waveStatus(night, ub('2026-11-29T01:50'))?.state).toBe('peak');
    expect(waveStatus(night, ub('2026-11-29T02:30'))?.state).toBe('peak');
    expect(waveStatus(night, ub('2026-11-29T02:31'))).toBeNull();
    expect(waveStatus({ ...night, isActive: false }, ub('2026-11-29T01:50'))).toBeNull();
  });
});

describe('train and bus waves (no buffer)', () => {
  it('train: amber 30 min before arrival, green for 25 min from arrival', () => {
    const train = wave({ hubId: 'vokzal', transportType: 'train', startTime: '07:25' });
    expect(waveStatus(train, ub('2026-11-28T06:54'))).toBeNull();
    expect(waveStatus(train, ub('2026-11-28T06:55'))).toMatchObject({ state: 'surge', text: '30 мин дараа ирнэ · 07:25' });
    expect(waveStatus(train, ub('2026-11-28T07:25'))?.state).toBe('peak');
    expect(waveStatus(train, ub('2026-11-28T07:50'))?.state).toBe('peak');
    expect(waveStatus(train, ub('2026-11-28T07:51'))).toBeNull();
  });

  it('bus: green for the whole arrival window', () => {
    const bus = wave({ hubId: 'dragon_bus', transportType: 'bus', startTime: '18:30', endTime: '22:00' });
    expect(waveStatus(bus, ub('2026-11-28T18:10'))?.state).toBe('surge');
    expect(waveStatus(bus, ub('2026-11-28T20:00'))).toMatchObject({ state: 'peak', text: 'Автобус бууж байна · 18:30–22:00' });
    expect(waveStatus(bus, ub('2026-11-28T22:00'))?.state).toBe('peak');
    expect(waveStatus(bus, ub('2026-11-28T22:01'))).toBeNull();
  });

  it('respects days_of_week', () => {
    const weekdayTrain = wave({ hubId: 'vokzal', transportType: 'train', startTime: '07:25', daysOfWeek: [1, 2, 3, 4, 5] });
    expect(waveStatus(weekdayTrain, ub('2026-11-27T07:30'))?.state).toBe('peak'); // Баасан
    expect(waveStatus(weekdayTrain, ub('2026-11-28T07:30'))).toBeNull(); // Бямба
    expect(nextArrival(weekdayTrain, ub('2026-11-28T07:30'))).toBe(ub('2026-11-30T07:25')); // Даваа
  });
});

describe('buildHubPins', () => {
  it('returns one pin per hub that has schedules (empty hubs stay off the map)', () => {
    const pins = buildHubPins(DEFAULT_TRANSPORT_SCHEDULES, ub('2026-11-28T12:00'));
    expect(pins.map((p) => p.hub.id).sort()).toEqual(['airport', 'dragon_bus', 'tenger_bus', 'vokzal']);
    expect(new Set(pins.map((p) => p.id)).size).toBe(pins.length);
    expect(pins.every((p) => p.state === 'idle')).toBe(true);
    const airport = pins.find((p) => p.hub.id === 'airport')!;
    expect(airport.text).toBe('Дараагийн ирэлт: Өнөөдөр · 17:45');
    expect(airport.upcoming.map((a) => a.schedule.startTime)).toEqual(['17:45', '22:30', '01:15']);
  });

  it('lights the airport during the passenger exit wave and sorts active hubs first', () => {
    const pins = buildHubPins(DEFAULT_TRANSPORT_SCHEDULES, ub('2026-11-28T18:30'));
    expect(pins.find((p) => p.id === 'hub:airport')).toMatchObject({ state: 'peak', crowd: 350, text: 'Зорчигчид гарч ирж байна · Холын дуудлага' });
    expect(pins.map((p) => p.state)).toEqual(['peak', 'peak', 'peak', 'idle']); // нисэх, Драгон, Тэнгэр (18:00–21:30)
    // Драгоны 18:30–22:00 цонх мөн идэвхтэй.
    expect(pins.find((p) => p.hub.id === 'dragon_bus')?.state).toBe('peak');
    expect(pins.find((p) => p.hub.id === 'vokzal')?.state).toBe('idle');
  });

  it('ignores hidden rows', () => {
    const hidden = DEFAULT_TRANSPORT_SCHEDULES.map((s) => (s.hubId === 'airport' ? { ...s, isActive: false } : s));
    expect(buildHubPins(hidden, ub('2026-11-28T18:30')).some((p) => p.hub.id === 'airport')).toBe(false);
  });
});

describe('rowToSchedule', () => {
  const row = { id: 'x', hub_id: 'airport', transport_type: 'flight', label: 'L', start_time: '17:45', end_time: null, days_of_week: [1, 7], crowd_estimate: 350, demand_level: 'high', is_estimated: true, is_active: true, notes: null };

  it('maps a database row', () => {
    expect(rowToSchedule(row)).toMatchObject({ hubId: 'airport', transportType: 'flight', startTime: '17:45', endTime: null, daysOfWeek: [1, 7], crowd: 350 });
  });

  it('drops rows with an unknown hub, type or time', () => {
    expect(rowToSchedule({ ...row, hub_id: 'mars' })).toBeNull();
    expect(rowToSchedule({ ...row, transport_type: 'boat' })).toBeNull();
    expect(rowToSchedule({ ...row, start_time: '25:00' })).toBeNull();
  });
});

describe('Тэнгэр плаза bus terminal', () => {
  it('has the two default estimated arrival windows, every day', () => {
    expect(DEFAULT_TENGER_WINDOWS.map((w) => [w.hubId, w.transportType, w.startTime, w.endTime, w.label, w.crowd, w.demand, w.isEstimated, w.daysOfWeek])).toEqual([
      ['tenger_bus', 'bus', '06:00', '09:00', 'Зүүн ба говийн шөнийн автобус', 250, 'high', true, [1, 2, 3, 4, 5, 6, 7]],
      ['tenger_bus', 'bus', '18:00', '21:30', 'Хэнтий, Дорнод, говийн оройн буулт', 250, 'high', true, [1, 2, 3, 4, 5, 6, 7]],
    ]);
    expect(DEFAULT_TRANSPORT_SCHEDULES.filter((s) => s.hubId === 'tenger_bus')).toHaveLength(2);
  });

  it('puts Тэнгэр плаза on the map and lights it during both windows', () => {
    const at = (t: string) => buildHubPins(DEFAULT_TRANSPORT_SCHEDULES, ub(t)).find((p) => p.hub.id === 'tenger_bus');
    expect(at('2026-11-28T12:00')).toMatchObject({ id: 'hub:tenger_bus', state: 'idle', scheduleCount: 2, crowd: 250 });
    expect(at('2026-11-28T05:40')?.state).toBe('surge');
    expect(at('2026-11-28T07:00')).toMatchObject({ state: 'peak', text: 'Автобус бууж байна · 06:00–09:00' });
    expect(at('2026-11-28T21:30')?.state).toBe('peak');
    expect(at('2026-11-28T21:31')?.state).toBe('idle');
  });

  it('migration 0013 seeds the same rows only when the hub is empty', () => {
    const sql = readFileSync(new URL('../supabase/migrations/0013_ubzamch_live_signals.sql', import.meta.url), 'utf8');
    for (const w of DEFAULT_TENGER_WINDOWS) {
      expect(sql).toContain(`('tenger_bus', 'bus', '${w.label}', '${w.startTime}', '${w.endTime}', ${w.crowd}, 'high', true)`);
    }
    expect(sql).toContain("where not exists (select 1 from public.ubzamch_transport_schedules where hub_id = 'tenger_bus')");
    expect(sql).not.toMatch(/\bdelete\s+from\b/i);
  });
});

describe('Драгон авто вокзал', () => {
  it('sits on the verified terminal building coordinates', () => {
    expect(hubById('dragon_bus')).toMatchObject({ lat: 47.9112, lng: 106.8217, defaultType: 'bus' });
    const pin = buildHubPins(DEFAULT_TRANSPORT_SCHEDULES, ub('2026-11-28T07:00')).find((p) => p.hub.id === 'dragon_bus');
    expect(pin?.hub).toMatchObject({ lat: 47.9112, lng: 106.8217 });
  });
});

describe('Vokzal real train arrivals (UBTZ eticket, 2026-11-29)', () => {
  it('replaces the guessed waves with the five daily trains', () => {
    const vokzal = DEFAULT_TRANSPORT_SCHEDULES.filter((s) => s.hubId === 'vokzal' && s.daysOfWeek.length === 7);
    expect(vokzal).toEqual(DEFAULT_VOKZAL_TRAINS);
    expect(vokzal.map((s) => [s.label, s.startTime, s.isEstimated, s.daysOfWeek.length])).toEqual([
      ['№264 Сүхбаатар → УБ', '06:15', false, 7],
      ['№311 Эрдэнэт → УБ', '06:15', false, 7],
      ['№285 Сайншанд → УБ', '07:05', false, 7],
      ['№275 Замын-Үүд → УБ', '09:20', false, 7],
      ['№272 Сүхбаатар → УБ', '15:20', false, 7],
    ]);
  });

  it('migration 0020 deletes the vokzal rows directly and seeds the same trains', () => {
    const sql = readFileSync(new URL('../supabase/migrations/0020_ubzamch_vokzal_real_trains.sql', import.meta.url), 'utf8');
    expect(sql).toContain("delete from public.ubzamch_transport_schedules where hub_id = 'vokzal';");
    const flat = sql.replace(/ {2,}/g, ' ');
    for (const t of DEFAULT_VOKZAL_TRAINS) {
      expect(flat).toContain(`('vokzal', 'train', '${t.label}', '${t.startTime}', null, '{1,2,3,4,5,6,7}', ${t.crowd}, '${t.demand}', false, true, '${t.notes}')`);
    }
  });

  it('getTrains returns the next real arrival of each train in Ulaanbaatar time', async () => {
    const { trains, live } = await getTrains(ub('2026-11-30T08:00'));
    expect(live).toBe(false);
    expect(trains.map((t) => [t.trainNo, new Date(t.eta).toISOString()])).toEqual([
      ['№275', '2026-11-30T01:20:00.000Z'],
      ['№272', '2026-11-30T07:20:00.000Z'],
      ['№264', '2026-11-30T22:15:00.000Z'],
      ['№311', '2026-11-30T22:15:00.000Z'],
      ['№285', '2026-11-30T23:05:00.000Z'],
      ['№21', '2026-12-01T02:25:00.000Z'],
      ['№33', '2026-12-01T02:25:00.000Z'],
      ['№23', '2026-12-06T06:35:00.000Z'],
    ]);
    expect(trains[0]).toMatchObject({ trainNo: '№275', from: 'Замын-Үүд' });
  });

  it('international trains arrive only on their weekdays and match migration 0021', () => {
    expect(DEFAULT_VOKZAL_INTERNATIONAL.map((s) => [s.label, s.startTime, s.daysOfWeek, s.isEstimated])).toEqual([
      ['№21 Эрээн → УБ', '10:25', [2, 6], false],
      ['№33 Хөххот → УБ', '10:25', [2, 6], false],
      ['№23 Бээжин → УБ', '14:35', [7], false],
    ]);
    expect(DEFAULT_TRANSPORT_SCHEDULES).toEqual(expect.arrayContaining(DEFAULT_VOKZAL_INTERNATIONAL));
    const sql = readFileSync(new URL('../supabase/migrations/0021_ubzamch_vokzal_international_trains.sql', import.meta.url), 'utf8').replace(/ {2,}/g, ' ');
    for (const t of DEFAULT_VOKZAL_INTERNATIONAL) {
      expect(sql).toContain(`('vokzal', 'train', '${t.label}', '${t.startTime}', null::text, '{${t.daysOfWeek.join(',')}}'::smallint[], ${t.crowd}, '${t.demand}', false, true, '${t.notes}')`);
    }
    // Даваа 2026-11-30 08:00 → №21 мягмар 12-01 10:25, №23 ням 12-06 14:35
    const next = vokzalTrains(DEFAULT_VOKZAL_INTERNATIONAL, ub('2026-11-30T08:00'));
    expect(next.map((t) => [t.trainNo, new Date(t.eta).toISOString()])).toEqual([
      ['№21', '2026-12-01T02:25:00.000Z'],
      ['№33', '2026-12-01T02:25:00.000Z'],
      ['№23', '2026-12-06T06:35:00.000Z'],
    ]);
  });

  it('vokzalTrains reads admin-edited rows and skips buses, other hubs and inactive rows', () => {
    const row = (patch: Partial<TransportSchedule>): TransportSchedule => ({
      id: 'x', hubId: 'vokzal', transportType: 'train', label: '№23 Бээжин → УБ', startTime: '14:35', endTime: null,
      daysOfWeek: [7], crowd: 300, demand: 'high', isEstimated: false, isActive: true, notes: null, ...patch,
    });
    const trains = vokzalTrains([
      row({}),
      row({ id: 'off', isActive: false }),
      row({ id: 'bus', hubId: 'dragon_bus', transportType: 'bus' }),
      row({ id: 'free', label: 'Нэмэлт галт тэрэг', startTime: '20:00', daysOfWeek: [1, 2, 3, 4, 5, 6, 7] }),
    ], ub('2026-11-30T08:00'));
    expect(trains.map((t) => [t.id, t.trainNo, t.from, new Date(t.eta).toISOString()])).toEqual([
      ['free', '', 'Нэмэлт галт тэрэг', '2026-11-30T12:00:00.000Z'],
      ['x', '№23', 'Бээжин', '2026-12-06T06:35:00.000Z'],
    ]);
  });
});
