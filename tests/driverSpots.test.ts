import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DRIVER_SPOTS,
  SPOT_CATEGORY_META,
  spotLogo,
  SPOT_CATEGORIES,
  confirmedAgoText,
  driverSpotsForFilter,
  inUbSpotBounds,
  isMaybeClosed,
  rowToSpot,
  sortSpotsByDistance,
  spotDistanceText,
  spotStatus,
  validateNewSpot,
  type DriverSpot,
} from '../shared/driverSpots';
import { buildZonePins, zonePinsForFilter, type RadarFilter } from '../shared/demandZones';
import { FILTERS } from '../src/lib/util';

const NOW = Date.parse('2026-11-28T23:00:00+08:00');
const HOUR = 3_600_000;
const SQUARE = { lat: 47.9188, lng: 106.9176 };
const spot = (patch: Partial<DriverSpot>): DriverSpot => ({
  id: 's', category: 'tire', name: '24ц Дугуй засвар', note: null, lat: SQUARE.lat, lng: SQUARE.lng, is24h: true,
  isVerified: false, isActive: true, openConfirmations: 0, closedReports: 0, lastConfirmedAt: null, ...patch,
});
/** Талбайгаас яг хойш `km` километрт. */
const north = (km: number) => ({ lat: SQUARE.lat + km / 111.195, lng: SQUARE.lng });
const sql = readFileSync(new URL('../supabase/migrations/0014_ubzamch_driver_spots.sql', import.meta.url), 'utf8');
const sql15 = readFileSync(new URL('../supabase/migrations/0015_ubzamch_driver_spots_real.sql', import.meta.url), 'utf8');

describe('clutter isolation', () => {
  const DEMAND_FILTERS = ['all', 'hot', 'event', 'hub', 'night_market', 'medical', 'traffic'];

  it('driver spots never appear on "Бүгд" or any demand filter', () => {
    for (const filter of DEMAND_FILTERS) {
      expect(driverSpotsForFilter(DEFAULT_DRIVER_SPOTS, filter), filter).toEqual([]);
      for (const sub of SPOT_CATEGORIES) expect(driverSpotsForFilter(DEFAULT_DRIVER_SPOTS, filter, sub), filter).toEqual([]);
    }
    expect(driverSpotsForFilter(DEFAULT_DRIVER_SPOTS, '')).toEqual([]);
  });

  it('they are visible only on "24ц"', () => {
    expect(driverSpotsForFilter(DEFAULT_DRIVER_SPOTS, 'utility')).toHaveLength(18);
    expect(driverSpotsForFilter(DEFAULT_DRIVER_SPOTS, 'utility', 'all')).toHaveLength(18);
  });

  it('sub-filter chips narrow by category', () => {
    const tire = driverSpotsForFilter(DEFAULT_DRIVER_SPOTS, 'utility', 'tire');
    const food = driverSpotsForFilter(DEFAULT_DRIVER_SPOTS, 'utility', 'food_coffee');
    expect(tire).toHaveLength(2);
    expect(food).toHaveLength(16);
    expect(tire.every((s) => s.category === 'tire')).toBe(true);
    expect(food.every((s) => s.category === 'food_coffee')).toBe(true);
  });

  it('hidden (is_active = false) spots are not shown even on the utility filter', () => {
    const list = [spot({ id: 'a' }), spot({ id: 'b', isActive: false })];
    expect(driverSpotsForFilter(list, 'utility').map((s) => s.id)).toEqual(['a']);
  });

  it('the demand radar shows nothing on the utility filter, and the pill list covers every filter exactly once', () => {
    expect(zonePinsForFilter(buildZonePins(Date.parse('2026-12-18T23:00:00+08:00'), null), 'utility')).toEqual([]);
    const keys = FILTERS.map((f) => f.key);
    const expected: RadarFilter[] = ['all', 'hot', 'event', 'hub', 'night_market', 'medical', 'traffic', 'utility'];
    expect(keys).toEqual(expected);
    expect(expected.slice(0, -1)).toEqual(DEMAND_FILTERS);
    expect(FILTERS.find((f) => f.key === 'utility')?.label).toBe('🛠️ 24ц');
  });
});

describe('Ulaanbaatar coordinate bounds', () => {
  it('accepts 47.60..48.10 / 106.50..107.30 inclusive', () => {
    expect(inUbSpotBounds(47.9188, 106.9176)).toBe(true);
    expect(inUbSpotBounds(47.6, 106.5)).toBe(true);
    expect(inUbSpotBounds(48.1, 107.3)).toBe(true);
    expect(inUbSpotBounds(47.6469, 106.8198)).toBe(true); // Хөшигийн хөндий
  });

  it('rejects anything outside, and non-numbers', () => {
    expect(inUbSpotBounds(47.59, 106.9)).toBe(false);
    expect(inUbSpotBounds(48.11, 106.9)).toBe(false);
    expect(inUbSpotBounds(47.9, 106.49)).toBe(false);
    expect(inUbSpotBounds(47.9, 107.31)).toBe(false);
    expect(inUbSpotBounds(49.4868, 105.9228)).toBe(false); // Дархан
    expect(inUbSpotBounds(106.9176, 47.9188)).toBe(false); // lat / lng солигдсон
    expect(inUbSpotBounds(NaN, 106.9)).toBe(false);
  });

  it('validates a new spot', () => {
    const ok = { category: 'food_coffee', name: '24ц Хоол', note: '24 цаг', lat: 47.92, lng: 106.88 };
    expect(validateNewSpot(ok)).toBeNull();
    expect(validateNewSpot({ ...ok, lat: 49.49, lng: 105.92 })).toBe('Байршил Улаанбаатарын хүрээнээс гадуур байна');
    expect(validateNewSpot({ ...ok, category: 'hotel' })).toBe('Төрлийг сонгоно уу');
    expect(validateNewSpot({ ...ok, name: ' a ' })).toBe('Нэр 2–80 тэмдэгт байх ёстой');
    expect(validateNewSpot({ ...ok, note: 'x'.repeat(141) })).toBe('Тайлбар 140 тэмдэгтээс хэтрэхгүй');
    expect(validateNewSpot({ ...ok, note: 'x'.repeat(140) })).toBeNull();
  });

  it('the migration enforces the same bounds', () => {
    expect(sql).toContain('check (lat between 47.60 and 48.10)');
    expect(sql).toContain('check (lng between 106.50 and 107.30)');
    expect(sql).toContain('p_lat not between 47.60 and 48.10 or p_lng not between 106.50 and 107.30');
  });
});

describe('closed-warning threshold', () => {
  it('warns at 3 or more closed reports that outnumber the open confirmations', () => {
    expect(isMaybeClosed({ closedReports: 2, openConfirmations: 0 })).toBe(false);
    expect(isMaybeClosed({ closedReports: 3, openConfirmations: 0 })).toBe(true);
    expect(isMaybeClosed({ closedReports: 3, openConfirmations: 2 })).toBe(true);
    expect(isMaybeClosed({ closedReports: 3, openConfirmations: 3 })).toBe(false);
    expect(isMaybeClosed({ closedReports: 5, openConfirmations: 9 })).toBe(false);
    expect(isMaybeClosed({ closedReports: 10, openConfirmations: 9 })).toBe(true);
  });

  it('a warned spot stays on the map (muted), it is never removed', () => {
    const closed = spot({ closedReports: 4, openConfirmations: 1, isVerified: true });
    expect(spotStatus(closed, NOW)).toBe('warning');
    expect(driverSpotsForFilter([closed], 'utility')).toEqual([closed]);
  });

  it('green dot when verified or recently confirmed open; otherwise provisional', () => {
    expect(spotStatus(spot({ isVerified: true }), NOW)).toBe('ok');
    expect(spotStatus(spot({ lastConfirmedAt: NOW - 2 * HOUR }), NOW)).toBe('ok');
    expect(spotStatus(spot({ lastConfirmedAt: NOW - 30 * HOUR }), NOW)).toBe('provisional');
    expect(spotStatus(spot({}), NOW)).toBe('provisional');
  });

  it('describes the last confirmation', () => {
    expect(confirmedAgoText(null, NOW)).toBeNull();
    expect(confirmedAgoText(NOW - 5 * 60_000, NOW)).toBe('Саяхан баталгаажсан');
    expect(confirmedAgoText(NOW - 3 * HOUR, NOW)).toBe('3 цагийн өмнө баталгаажсан');
    expect(confirmedAgoText(NOW - 50 * HOUR, NOW)).toBe('2 өдрийн өмнө баталгаажсан');
  });
});

describe('distance sorting and formatting for utility cards', () => {
  const far = spot({ id: 'far', name: 'А', ...north(6) });
  const near = spot({ id: 'near', name: 'Я', ...north(0.3) });
  const mid = spot({ id: 'mid', name: 'Б', isVerified: true, ...north(1.94) });

  it('sorts nearest first when GPS is available', () => {
    const sorted = sortSpotsByDistance([far, near, mid], SQUARE);
    expect(sorted.map((x) => x.spot.id)).toEqual(['near', 'mid', 'far']);
    expect(sorted[0].distanceKm).toBeCloseTo(0.3, 3);
    expect(sorted[2].distanceKm).toBeCloseTo(6, 3);
  });

  it('without GPS: verified first, then by name, with no distance', () => {
    const sorted = sortSpotsByDistance([far, near, mid], null);
    expect(sorted.map((x) => x.spot.id)).toEqual(['mid', 'far', 'near']);
    expect(sorted.every((x) => x.distanceKm === null)).toBe(true);
  });

  it('formats metres under 1 km and kilometres above', () => {
    expect(spotDistanceText(north(0.3), SQUARE)).toBe('300 м');
    expect(spotDistanceText(north(0.854), SQUARE)).toBe('850 м');
    expect(spotDistanceText(SQUARE, SQUARE)).toBe('10 м');
    expect(spotDistanceText(north(1.94), SQUARE)).toBe('1.9 км');
    expect(spotDistanceText(north(12.3), SQUARE)).toBe('12 км');
    expect(spotDistanceText(north(1), null)).toBeNull();
  });
});

describe('two categories only: tire + food / coffee', () => {
  it('fuel / gas and restroom are gone from the category list, chips and add form', () => {
    expect(SPOT_CATEGORIES).toEqual(['tire', 'food_coffee']);
    expect(Object.keys(SPOT_CATEGORY_META).sort()).toEqual(['food_coffee', 'tire']);
    expect(SPOT_CATEGORIES.map((c) => SPOT_CATEGORY_META[c].chip)).toEqual(['🔧 Дугуй', '🍲 Хоол/Кофе']);
    for (const removed of ['fuel_gas', 'restroom']) {
      expect(validateNewSpot({ category: removed, name: 'Тест цэг', lat: 47.92, lng: 106.92 })).toBe('Төрлийг сонгоно уу');
    }
  });

  it('old fuel / restroom database rows are ignored by the app', () => {
    const row = { id: 'x', category: 'fuel_gas', name: 'АЗС', note: null, lat: 47.9, lng: 106.9, is_24h: true, is_verified: true, is_active: true, open_confirmations: 0, closed_reports: 0, last_confirmed_at: null };
    expect(rowToSpot(row)).toBeNull();
    expect(rowToSpot({ ...row, category: 'restroom' })).toBeNull();
    expect(rowToSpot({ ...row, category: 'tire' })).not.toBeNull();
  });
});

describe('real 24-hour spots and migration 0015', () => {
  it('18 verified spots: 2 tire shops, 10 Шөлөндө branches, 6 coffee / food spots', () => {
    expect(DEFAULT_DRIVER_SPOTS).toHaveLength(18);
    expect(DEFAULT_DRIVER_SPOTS.filter((s) => s.category === 'tire')).toHaveLength(2);
    expect(DEFAULT_DRIVER_SPOTS.filter((s) => s.category === 'food_coffee')).toHaveLength(16);
    expect(DEFAULT_DRIVER_SPOTS.filter((s) => s.name.startsWith('Шөлөндө'))).toHaveLength(10);
    expect(DEFAULT_DRIVER_SPOTS.filter((s) => s.name.startsWith('CU'))).toHaveLength(5);
    expect(new Set(DEFAULT_DRIVER_SPOTS.map((s) => s.name)).size).toBe(18);
    expect(new Set(DEFAULT_DRIVER_SPOTS.map((s) => s.id)).size).toBe(18);
    for (const s of DEFAULT_DRIVER_SPOTS) {
      expect(s).toMatchObject({ isVerified: true, is24h: true, isActive: true });
      expect(s.name.length).toBeLessThanOrEqual(80);
      expect(s.note!.length).toBeLessThanOrEqual(140);
      expect(s.note).not.toContain('Урьдчилсан');
      expect(inUbSpotBounds(s.lat, s.lng)).toBe(true);
    }
  });

  it('spot details match the supplied list', () => {
    const by = (name: string) => DEFAULT_DRIVER_SPOTS.find((s) => s.name === name);
    expect(by('24 цагийн дугуй засвар — Нарны зам (СБД 1)')).toMatchObject({ category: 'tire', lat: 47.9088, lng: 106.9126, note: '24 цаг нээлттэй · Утас: 9898-7117 (СБД 1-р хороо)' });
    expect(by('Дугуй засвар 24 — Хасбаатарын гудамж (Хороолол)')).toMatchObject({ category: 'tire', lat: 47.925, lng: 106.8705 });
    expect(by('Шөлөндө — Саппоро (СХД 12)')).toMatchObject({ lat: 47.9131, lng: 106.8533, note: '24ц халуун шөл/хоол · Энхтайвны өргөн чөлөө · Утас: 7533-3004' });
    expect(by('Шөлөндө — ХУД 3-р хороо')).toMatchObject({ lat: 47.9012, lng: 106.8925 });
    expect(by('CU Mongol 35 — Баянмонгол')).toMatchObject({ lat: 47.9057, lng: 106.9345 });
    expect(by('Manhattan Lounge (24ц хоол) — Энканто')).toMatchObject({ category: 'food_coffee', lat: 47.9019, lng: 106.9311 });
  });

  it('migration 0015 inserts exactly the same 18 rows, skipping existing names', () => {
    for (const s of DEFAULT_DRIVER_SPOTS) {
      expect(sql15).toContain(`('${s.category}', '${s.name}', '${s.note}', ${s.lat.toFixed(4)}, ${s.lng.toFixed(4)}, true, true)`);
    }
    expect(sql15.match(/^  \('(tire|food_coffee)', /gm)).toHaveLength(18);
    expect(sql15).toContain('where not exists (select 1 from public.ubzamch_driver_spots s where s.name = v.name)');
  });

  it('migration 0015 soft-hides fuel / restroom rows and the placeholders, and narrows the RPC check', () => {
    expect(sql15).toContain("where category in ('fuel_gas', 'restroom')");
    expect(sql15).toContain("or (is_verified = false and note ilike '%Урьдчилсан байршил%')");
    expect(sql15).toContain('set is_active = false, updated_at = now()');
    expect(sql15).toContain("p_category not in ('tire', 'food_coffee')");
  });

  it('neither migration has DELETE / DROP / TRUNCATE statements', () => {
    for (const text of [sql, sql15]) {
      expect(text.replace(/--.*$/gm, '')).not.toMatch(/\b(delete\s+from|drop\s+|truncate)\b/i);
    }
  });

  it('maps database rows', () => {
    const row = { id: 'x', category: 'food_coffee', name: 'Шөлөндө', note: null, lat: 47.9, lng: 106.9, is_24h: true, is_verified: true, is_active: true, open_confirmations: 4, closed_reports: 1, last_confirmed_at: '2026-11-28T14:00:00Z' };
    expect(rowToSpot(row)).toMatchObject({ category: 'food_coffee', isVerified: true, openConfirmations: 4, closedReports: 1, lastConfirmedAt: NOW - HOUR });
    expect(rowToSpot({ ...row, category: 'hotel' })).toBeNull();
    expect(rowToSpot({ ...row, last_confirmed_at: null })?.lastConfirmedAt).toBeNull();
  });
});

describe('brand logos', () => {
  it('all ten Шөлөндө branches use the Шөлөндө logo, nothing else does', () => {
    const withLogo = DEFAULT_DRIVER_SPOTS.filter((s) => spotLogo(s.name) !== null);
    expect(withLogo).toHaveLength(10);
    expect(withLogo.every((s) => s.name.startsWith('Шөлөндө') && spotLogo(s.name) === '/brands/shulundu.png')).toBe(true);
    expect(spotLogo('шөлөндө 12 — шинэ салбар')).toBe('/brands/shulundu.png');
    expect(spotLogo('CU — Вокзал орчим (БГД 1)')).toBeNull();
    expect(spotLogo('24 цагийн дугуй засвар — Нарны зам (СБД 1)')).toBeNull();
  });

  it('the logo file is shipped with the app', () => {
    const png = readFileSync(new URL('../public/brands/shulundu.png', import.meta.url));
    expect(png.subarray(1, 4).toString()).toBe('PNG');
    expect(png.length).toBeLessThan(30_000);
  });
});
