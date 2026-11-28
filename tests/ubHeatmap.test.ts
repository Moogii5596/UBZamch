import { describe, expect, it } from 'vitest';
import { DEMAND_ZONES } from '../shared/demandZones';
import { hubById } from '../shared/transportHubs';
import { HEAT_SOURCES, PERIOD_MIX, heatLegend, heatPeriod, thermalColor, ubHeatmap, type LandUse } from '../shared/ubHeatmap';
import { UB_ZONES, zoneHeatPoints } from '../shared/ubZones';
import { landmarkOfVenue } from '../shared/venues';
import type { UbWeather } from '../shared/weather';

// 2026-06-01 = Даваа … 06-05 = Баасан, 06-06 = Бямба, 06-07 = Ням. 2026-12-09 = Лхагва (шинэ жилийн улирал).
const ub = (s: string) => Date.parse(`${s}:00+08:00`);
const wx = (tempC: number, weatherCode = 0): UbWeather => ({ tempC, weatherCode, observedAt: null });
const MILD = wx(-10, 3);
const map = (at: string, weather: UbWeather | null = MILD) => ubHeatmap(ub(at), weather);
const weightOf = (at: string, id: string, weather: UbWeather | null = MILD) => map(at, weather).points.find((p) => p.id === id)?.weight ?? 0;
/** Төрлийн нийт жин. */
const total = (at: string, type: LandUse, weather: UbWeather | null = MILD) =>
  map(at, weather).points.filter((p) => p.type === type).reduce((n, p) => n + p.weight, 0);

describe('heat sources', () => {
  it('has ~50–60 calibrated points across the six land-use types', () => {
    expect(HEAT_SOURCES.length).toBeGreaterThanOrEqual(50);
    expect(HEAT_SOURCES.length).toBeLessThanOrEqual(62);
    expect(new Set(HEAT_SOURCES.map((s) => s.id)).size).toBe(HEAT_SOURCES.length);
    const types = new Set(HEAT_SOURCES.map((s) => s.type));
    expect([...types].sort()).toEqual(['markets_malls', 'medical_service', 'nightlife', 'office_central', 'residential', 'transit']);
    for (const s of HEAT_SOURCES) {
      expect(s.base).toBeGreaterThan(0);
      expect(s.base).toBeLessThanOrEqual(1);
      expect(s.lat).toBeGreaterThan(47.55);
      expect(s.lat).toBeLessThan(48.15);
      expect(s.lng).toBeGreaterThan(106.45);
      expect(s.lng).toBeLessThan(107.35);
    }
  });

  it('reuses canonical coordinates from venues, demand zones, UB zones and hubs', () => {
    const by = (id: string) => HEAT_SOURCES.find((s) => s.id === id)!;
    const zone = (id: string) => DEMAND_ZONES.find((z) => z.id === id)!;
    expect(by('mkt-narantuul')).toMatchObject({ lat: zone('market-narantuul').lat, lng: zone('market-narantuul').lng });
    expect(by('med-gssut')).toMatchObject({ lat: zone('med-gssut').lat, lng: zone('med-gssut').lng });
    expect(by('trn-vokzal')).toMatchObject({ lat: hubById('vokzal')!.lat, lng: hubById('vokzal')!.lng });
    expect(by('trn-dragon')).toMatchObject({ lat: 47.9112, lng: 106.8217 });
    expect(by('trn-tenger')).toMatchObject({ lat: 47.9131, lng: 106.9785 });
    expect(by('ngt-ubpalace')).toMatchObject({ lat: landmarkOfVenue('UB Palace')!.lat, lng: landmarkOfVenue('UB Palace')!.lng });
    const centre = UB_ZONES.find((z) => z.id === 'center')!;
    expect(by('off-square')).toMatchObject({ lat: centre.centerLat, lng: centre.centerLng });
    // Ойролцоо координаттай цэг цөөн, тэмдэглэгдсэн байх ёстой.
    expect(HEAT_SOURCES.filter((s) => s.approx).length).toBeLessThanOrEqual(10);
  });
});

describe('periods (Ulaanbaatar time)', () => {
  it('maps clock time and weekday to the six periods', () => {
    expect(heatPeriod(ub('2026-06-02T06:59'))).toBe('early');
    expect(heatPeriod(ub('2026-06-02T05:00'))).toBe('early');
    expect(heatPeriod(ub('2026-06-02T07:00'))).toBe('morning');
    expect(heatPeriod(ub('2026-06-02T09:59'))).toBe('morning');
    expect(heatPeriod(ub('2026-06-02T10:00'))).toBe('day');
    expect(heatPeriod(ub('2026-06-02T16:59'))).toBe('day');
    expect(heatPeriod(ub('2026-06-02T17:00'))).toBe('evening');
    expect(heatPeriod(ub('2026-06-02T21:29'))).toBe('evening');
    expect(heatPeriod(ub('2026-06-02T21:30'))).toBe('night');
    expect(heatPeriod(ub('2026-06-03T04:59'))).toBe('night');
  });

  it('weekends use the market period 11:00–19:30', () => {
    expect(heatPeriod(ub('2026-06-06T10:59'))).toBe('morning');
    expect(heatPeriod(ub('2026-06-06T11:00'))).toBe('weekend_day');
    expect(heatPeriod(ub('2026-06-07T15:00'))).toBe('weekend_day');
    expect(heatPeriod(ub('2026-06-07T19:30'))).toBe('weekend_day');
    expect(heatPeriod(ub('2026-06-07T19:31'))).toBe('evening');
    expect(heatPeriod(ub('2026-06-05T15:00'))).toBe('day'); // Баасан — ажлын өдөр
  });

  it('does not depend on the device time zone', () => {
    expect(heatPeriod(Date.parse('2026-06-02T23:30:00Z'))).toBe('morning'); // = Лхагва 07:30 УБ
  });

  it('labels each period', () => {
    expect(map('2026-06-02T08:00').periodLabel).toBe('Өглөө · Хотхоноос гарах урсгал');
    expect(map('2026-06-02T13:00').periodLabel).toBe('Өдөр · Оффис ба үйлчилгээ');
    expect(map('2026-06-06T14:00').periodLabel).toBe('Амралтын өдөр · Зах ба молл');
    expect(map('2026-06-02T18:30').periodLabel).toBe('Орой · Тарах ба худалдаа');
    expect(map('2026-06-05T23:30').periodLabel).toBe('Шөнө · Цэнгээний бүс');
    expect(map('2026-06-02T05:30').periodLabel).toBe('Өглөө эрт · Вокзал ба буудал');
    expect(heatLegend(map('2026-06-02T13:00'))).toBe('Тойм · Өдөр · Оффис ба үйлчилгээ');
  });
});

describe('time-weighted mix', () => {
  it('weekday morning: residential dominates, transit moderate, no nightlife', () => {
    const at = '2026-06-02T08:00';
    expect(total(at, 'residential')).toBeGreaterThan(total(at, 'office_central') * 2);
    expect(total(at, 'residential')).toBeGreaterThan(total(at, 'markets_malls') * 3);
    expect(total(at, 'transit')).toBeGreaterThan(0);
    expect(total(at, 'nightlife')).toBe(0);
    expect(weightOf(at, 'res-34')).toBe(1);
    expect(weightOf(at, 'trn-vokzal')).toBeCloseTo(0.6, 5);
  });

  it('weekday day: offices and medical dominate, markets moderate, residential fades', () => {
    const at = '2026-06-03T13:00';
    expect(weightOf(at, 'off-square')).toBe(1);
    expect(weightOf(at, 'med-gssut')).toBeGreaterThan(0.8);
    expect(weightOf(at, 'mkt-narantuul')).toBeCloseTo(0.6, 5);
    expect(total(at, 'office_central')).toBeGreaterThan(total(at, 'residential') * 3);
    expect(weightOf(at, 'res-34')).toBeLessThan(weightOf('2026-06-03T08:00', 'res-34') / 3);
    expect(total(at, 'nightlife')).toBe(0);
  });

  it('weekend day: markets and malls dominate, offices drop', () => {
    const sat = '2026-06-06T14:00';
    const wed = '2026-06-03T14:00';
    expect(weightOf(sat, 'mkt-narantuul')).toBe(1);
    expect(total(sat, 'markets_malls')).toBeGreaterThan(total(wed, 'markets_malls') * 1.5);
    expect(total(sat, 'office_central')).toBeLessThan(total(wed, 'office_central') / 2);
    expect(total(sat, 'markets_malls')).toBeGreaterThan(total(sat, 'medical_service'));
  });

  it('Friday night: nightlife dominates and is stronger than a weeknight', () => {
    const fri = '2026-06-05T23:30';
    const tue = '2026-06-02T23:30';
    expect(weightOf(fri, 'ngt-seoul')).toBe(1);
    expect(weightOf(tue, 'ngt-seoul')).toBeCloseTo(0.8, 5);
    expect(total(fri, 'nightlife')).toBeGreaterThan(total(tue, 'nightlife') * 1.2);
    expect(total(fri, 'office_central')).toBe(0);
    expect(total(fri, 'markets_malls')).toBe(0);
    // Баасны шөнө Бямбын 02:00 хүртэл үргэлжилнэ; Нямын шөнө (Даваа 02:00) биш.
    expect(weightOf('2026-06-06T02:00', 'ngt-seoul')).toBe(1);
    expect(weightOf('2026-06-08T02:00', 'ngt-seoul')).toBeCloseTo(0.8, 5);
  });

  it('New Year banquet halls glow only Dec 1 – Jan 5 or on Fri / Sat nights', () => {
    expect(weightOf('2026-06-02T23:00', 'ngt-crocus')).toBe(0); // Мягмар, улирлын гадна
    expect(weightOf('2026-06-05T23:00', 'ngt-crocus')).toBeGreaterThan(0.8); // Баасан
    expect(weightOf('2026-12-09T23:00', 'ngt-crocus')).toBeGreaterThan(0.8); // Лхагва, улиралд
    expect(weightOf('2026-12-09T23:00', 'ngt-seoul')).toBe(1);
    expect(weightOf('2027-01-06T23:00', 'ngt-ubpalace')).toBe(0); // 1/6 Лхагва, улирлын дараа
  });

  it('evening: offices, markets and transit all strong', () => {
    const at = '2026-06-03T18:30';
    expect(weightOf(at, 'off-square')).toBeCloseTo(0.9, 5);
    expect(weightOf(at, 'mkt-narantuul')).toBeCloseTo(0.9, 5);
    expect(weightOf(at, 'trn-vokzal')).toBeCloseTo(0.85, 5);
  });

  it('early morning: only light transit', () => {
    const early = map('2026-06-03T05:30');
    expect(early.points.find((p) => p.id === 'trn-vokzal')?.weight).toBeCloseTo(0.5, 5);
    expect(early.points.filter((p) => p.type === 'office_central' || p.type === 'markets_malls' || p.type === 'nightlife')).toEqual([]);
    expect(Math.max(...early.points.map((p) => p.weight))).toBeLessThanOrEqual(0.5);
  });
});

describe('market closing days', () => {
  it('Нарантуул is 0 on Tuesdays at every hour', () => {
    for (const t of ['08:00', '13:00', '18:30']) expect(weightOf(`2026-06-02T${t}`, 'mkt-narantuul')).toBe(0);
    expect(map('2026-06-02T13:00').points.some((p) => p.id === 'mkt-narantuul')).toBe(false);
    for (const day of ['01', '03', '04', '05']) expect(weightOf(`2026-06-${day}T13:00`, 'mkt-narantuul')).toBeGreaterThan(0.5);
    expect(weightOf('2026-06-06T14:00', 'mkt-narantuul')).toBe(1);
  });

  it('Дүнжингарав is 0 on Mondays', () => {
    for (const t of ['13:00', '18:30']) expect(weightOf(`2026-06-01T${t}`, 'mkt-dunjingarav')).toBe(0);
    expect(weightOf('2026-06-02T13:00', 'mkt-dunjingarav')).toBeGreaterThan(0.4);
    expect(weightOf('2026-06-07T14:00', 'mkt-dunjingarav')).toBeCloseTo(0.8, 5);
    // Бусад зах хэвийн.
    expect(weightOf('2026-06-01T13:00', 'mkt-bars')).toBeGreaterThan(0.3);
    expect(weightOf('2026-06-02T13:00', 'mkt-bars')).toBeGreaterThan(0.3);
  });
});

describe('transit boost', () => {
  it('severe cold (≤ −25 °C) boosts transit points', () => {
    const at = '2026-12-15T13:00';
    expect(weightOf(at, 'trn-sapporo', wx(-27))).toBeGreaterThan(weightOf(at, 'trn-sapporo', MILD) * 2);
    expect(total(at, 'transit', wx(-25))).toBeGreaterThan(total(at, 'transit', wx(-24.9)) * 2);
    expect(weightOf(at, 'trn-vokzal', wx(-30))).toBeCloseTo(0.938, 2);
    // Бусад төрөл өөрчлөгдөхгүй.
    expect(total(at, 'office_central', wx(-27))).toBe(total(at, 'office_central', MILD));
  });

  it('snow codes boost transit too', () => {
    const at = '2026-11-10T13:00';
    expect(total(at, 'transit', wx(-8, 73))).toBeGreaterThan(total(at, 'transit', wx(-8, 3)) * 2);
  });

  it('post-bus-cutoff (22:15–00:45) boosts transit whatever the weather', () => {
    expect(weightOf('2026-06-02T22:14', 'trn-sapporo')).toBeCloseTo(0.263, 2);
    expect(weightOf('2026-06-02T22:15', 'trn-sapporo')).toBeCloseTo(0.703, 2);
    expect(weightOf('2026-06-03T00:45', 'trn-sapporo', null)).toBeCloseTo(0.703, 2);
    expect(weightOf('2026-06-03T00:46', 'trn-sapporo', null)).toBeCloseTo(0.263, 2);
  });

  it('works without weather data', () => {
    expect(total('2026-12-15T13:00', 'transit', null)).toBe(total('2026-12-15T13:00', 'transit', MILD));
    expect(ubHeatmap(ub('2026-12-15T13:00')).points.length).toBeGreaterThan(20);
  });
});

describe('weight bounds', () => {
  it('every weight is within 0..1 for every hour, weekday, season and weather', () => {
    const weathers = [null, MILD, wx(-35), wx(-5, 75)];
    for (const date of ['2026-06-01', '2026-06-02', '2026-06-05', '2026-06-06', '2026-06-07', '2026-12-25', '2026-12-31', '2027-01-05']) {
      for (let h = 0; h < 24; h++) {
        for (const min of ['00', '20', '45']) {
          for (const weather of weathers) {
            const { points, periodLabel } = ubHeatmap(ub(`${date}T${String(h).padStart(2, '0')}:${min}`), weather);
            expect(periodLabel.length).toBeGreaterThan(0);
            for (const p of points) {
              expect(p.weight).toBeGreaterThanOrEqual(0.05);
              expect(p.weight).toBeLessThanOrEqual(1);
              expect(p.radiusM).toBeGreaterThan(0);
            }
          }
        }
      }
    }
  });

  it('period mixes and the thermal palette stay in range', () => {
    for (const mix of Object.values(PERIOD_MIX)) for (const v of Object.values(mix)) expect(v >= 0 && v <= 1).toBe(true);
    expect(thermalColor(0)).toEqual([251, 191, 36]); // зөөлөн шар
    expect(thermalColor(0.5)).toEqual([249, 115, 22]); // улбар шар
    expect(thermalColor(1)).toEqual([239, 68, 68]); // шүрэн улаан
    expect(thermalColor(5)).toEqual([239, 68, 68]);
    expect(thermalColor(-1)).toEqual([251, 191, 36]);
    for (const c of thermalColor(0.25)) expect(c >= 0 && c <= 255).toBe(true);
  });
});

describe('admin zone heat points', () => {
  it('places counts on the zone centres from ubZones.ts, busiest first', () => {
    const pts = zoneHeatPoints([
      { zone_id: 'zaisan', count: 3 },
      { zone_id: 'khoroolol_34', count: 12 },
      { zone_id: 'center', count: 6 },
    ]);
    expect(pts.map((p) => p.zoneId)).toEqual(['khoroolol_34', 'center', 'zaisan']);
    expect(pts[0]).toEqual({ zoneId: 'khoroolol_34', label: '3,4-р хороолол', lat: 47.9235, lng: 106.876, count: 12, weight: 1, radiusM: 1800 });
    expect(pts[1]).toMatchObject({ lat: 47.9188, lng: 106.9176, weight: 0.5 });
    expect(pts[2]).toMatchObject({ label: 'Зайсан', weight: 0.25 });
  });

  it('keeps small zones visible and weights within 0.25..1', () => {
    const pts = zoneHeatPoints([{ zone_id: 'center', count: 400 }, { zone_id: 'yarmag', count: 1 }]);
    expect(pts.find((p) => p.zoneId === 'yarmag')).toMatchObject({ weight: 0.25, radiusM: 4500 });
    for (const p of pts) expect(p.weight >= 0.25 && p.weight <= 1).toBe(true);
  });

  it('skips unknown zones, "ub_other" and zero counts; merges duplicate rows', () => {
    const pts = zoneHeatPoints([
      { zone_id: 'ub_other', count: 9 },
      { zone_id: 'nowhere', count: 4 },
      { zone_id: 'vokzal', count: 0 },
      { zone_id: 'narantuul', count: 2 },
      { zone_id: 'narantuul', count: 3 },
    ]);
    expect(pts).toHaveLength(1);
    expect(pts[0]).toMatchObject({ zoneId: 'narantuul', count: 5, weight: 1 });
  });

  it('returns an empty list when there is no location data', () => {
    expect(zoneHeatPoints([])).toEqual([]);
    expect(zoneHeatPoints([{ zone_id: 'center', count: 0 }])).toEqual([]);
    expect(zoneHeatPoints([{ zone_id: 'ub_other', count: 5 }])).toEqual([]);
  });

  it('works for all 15 zones and for online_by_zone rows', () => {
    const online = UB_ZONES.map((z, i) => ({ zone_id: z.id, zone_label: z.label, count: i + 1 }));
    const pts = zoneHeatPoints(online);
    expect(pts).toHaveLength(15);
    expect(pts[0].zoneId).toBe('airport_khushig');
    expect(pts[0].weight).toBe(1);
  });
});
