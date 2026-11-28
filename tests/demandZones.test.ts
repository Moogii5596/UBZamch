import { describe, expect, it } from 'vitest';
import {
  DEMAND_ZONES,
  ER_BADGE,
  buildZonePins,
  isCommuteWindow,
  isPostBusCutoff,
  reconcileWithVenues,
  transitDemand,
  zonePinsForFilter,
  zoneStatus,
  type DemandZone,
} from '../shared/demandZones';
import { TRANSPORT_HUBS } from '../shared/transportHubs';
import { buildVenuePins } from '../shared/venueRadar';
import { LANDMARKS, distanceMeters, landmarkOfVenue, matchVenue } from '../shared/venues';
import type { UbWeather } from '../shared/weather';

// 2026-06-01 = Даваа … 2026-06-07 = Ням. 2026-12-01 = Мягмар. 2027-01-05 = Мягмар.
const ub = (s: string) => Date.parse(`${s}:00+08:00`);
const zone = (id: string): DemandZone => {
  const z = DEMAND_ZONES.find((x) => x.id === id);
  if (!z) throw new Error(id);
  return z;
};
const state = (id: string, at: string, weather?: UbWeather | null) => zoneStatus(zone(id), ub(at), weather).state;
const wx = (tempC: number, weatherCode = 0): UbWeather => ({ tempC, weatherCode, observedAt: null });
const MILD = wx(-14, 3);

describe('markets', () => {
  it('Нарантуул peaks 17:15–19:15 with a 30-minute amber pre-surge', () => {
    expect(state('market-narantuul', '2026-06-01T16:44')).toBe('idle');
    expect(state('market-narantuul', '2026-06-01T16:45')).toBe('surge');
    expect(state('market-narantuul', '2026-06-01T17:14')).toBe('surge');
    expect(state('market-narantuul', '2026-06-01T17:15')).toBe('peak');
    expect(state('market-narantuul', '2026-06-01T19:14')).toBe('peak');
    expect(state('market-narantuul', '2026-06-01T19:15')).toBe('idle');
    const pre = zoneStatus(zone('market-narantuul'), ub('2026-06-01T16:55'));
    expect(pre).toMatchObject({ minutesToStart: 20, text: '20 мин дараа оргил эхэлнэ · 17:15–19:15' });
  });

  it('Нарантуул automatically skips Tuesday (Мягмар гарагт амардаг)', () => {
    for (const t of ['16:50', '17:15', '18:00', '19:00']) expect(state('market-narantuul', `2026-06-02T${t}`)).toBe('idle');
    // Бусад 6 өдөр ажиллана.
    for (const day of ['01', '03', '04', '05', '06', '07']) expect(state('market-narantuul', `2026-06-${day}T18:00`)).toBe('peak');
    expect(zone('market-narantuul').daysNote).toBe('Мягмарт амарна');
    // Мягмарын орой дараагийн оргилыг Лхагва гэж заана.
    expect(zoneStatus(zone('market-narantuul'), ub('2026-06-02T18:00'))).toMatchObject({ nextStartAt: ub('2026-06-03T17:15'), text: 'Дараагийн оргил: Маргааш 17:15' });
  });

  it('Дүнжингарав skips Monday and runs Tue–Sun 17:30–19:30', () => {
    for (const t of ['17:10', '17:30', '18:30']) expect(state('market-dunjingarav', `2026-06-01T${t}`)).toBe('idle');
    for (const day of ['02', '03', '04', '05', '06', '07']) expect(state('market-dunjingarav', `2026-06-${day}T18:30`)).toBe('peak');
    expect(state('market-dunjingarav', '2026-06-02T17:20')).toBe('surge');
    expect(state('market-dunjingarav', '2026-06-02T19:30')).toBe('idle');
    expect(zone('market-dunjingarav').daysNote).toBe('Даваа гарагт амарна');
  });

  it('Барс, Хархорин, 100 айл run daily 17:30–19:30; Emart exits 19:30–22:00 daily', () => {
    for (const id of ['market-bars', 'market-kharkhorin', 'market-100ail']) {
      for (const day of ['01', '02', '07']) expect(state(id, `2026-06-${day}T18:00`)).toBe('peak');
      expect(state(id, '2026-06-01T17:29')).toBe('surge');
    }
    for (const id of ['emart-chinggis', 'emart-khoroolol', 'emart-khanuul', 'emart-dragon']) {
      for (const day of ['01', '02', '07']) expect(state(id, `2026-06-${day}T20:30`)).toBe('peak');
      expect(state(id, '2026-06-02T19:10')).toBe('surge');
      expect(state(id, '2026-06-02T22:00')).toBe('idle');
    }
  });
});

describe('New Year banquet halls', () => {
  const HALLS = ['banquet-crocus', 'banquet-shangrila', 'banquet-bluesky', 'banquet-corporate', 'banquet-ubpalace', 'banquet-ugarena', 'banquet-zaisanhill', 'banquet-riversounds'];

  it('are active every night from Dec 1 to Jan 5 (peak 22:15–01:30)', () => {
    for (const id of HALLS) {
      expect(state(id, '2026-12-01T23:00')).toBe('peak'); // Мягмар, улирлын эхний шөнө
      expect(state(id, '2026-12-16T22:15')).toBe('peak'); // Лхагва
      expect(state(id, '2027-01-05T23:00')).toBe('peak'); // Мягмар, улирлын сүүлийн шөнө
    }
    expect(state('banquet-crocus', '2026-12-16T21:44')).toBe('idle');
    expect(state('banquet-crocus', '2026-12-16T21:45')).toBe('surge');
    expect(state('banquet-crocus', '2026-12-17T01:29')).toBe('peak'); // шөнө дунд давна
    expect(state('banquet-crocus', '2026-12-17T01:30')).toBe('idle');
    expect(state('banquet-crocus', '2027-01-06T01:00')).toBe('peak'); // 1/5-ны шөнийн үргэлжлэл
    expect(zoneStatus(zone('banquet-crocus'), ub('2026-12-16T23:00')).text).toBe('Шинэ жилийн цэнгүүн тарж байна · 22:15–01:30');
  });

  it('are off on weeknights outside the season', () => {
    expect(state('banquet-crocus', '2026-11-30T23:00')).toBe('idle'); // Даваа, улирлын өмнөх шөнө
    expect(state('banquet-crocus', '2026-12-01T01:00')).toBe('idle'); // 11/30-ны шөнийн үргэлжлэл биш
    expect(state('banquet-crocus', '2027-01-06T23:00')).toBe('idle'); // Лхагва, улирлын дараа
    for (const day of ['01', '02', '03', '04', '07']) expect(state('banquet-crocus', `2026-06-${day}T23:00`)).toBe('idle');
  });

  it('are active on Friday and Saturday nights year-round', () => {
    for (const id of HALLS) {
      expect(state(id, '2026-06-05T23:00')).toBe('peak'); // Баасан
      expect(state(id, '2026-06-06T23:00')).toBe('peak'); // Бямба
    }
    expect(state('banquet-crocus', '2026-06-05T21:50')).toBe('surge');
    expect(state('banquet-crocus', '2026-06-06T01:00')).toBe('peak'); // Баасны шөнө → Бямбын 01:00
    expect(state('banquet-crocus', '2026-06-07T01:00')).toBe('peak'); // Бямбын шөнө → Нямын 01:00
    expect(state('banquet-crocus', '2026-06-05T01:00')).toBe('idle'); // Пүрэвийн шөнө
    expect(state('banquet-crocus', '2026-06-08T01:00')).toBe('idle'); // Нямын шөнө
    expect(zoneStatus(zone('banquet-crocus'), ub('2026-06-05T23:00')).text).toBe('Хүлээн авалт тарж байна · 22:15–01:30');
  });
});

describe('UG Arena banquet hall', () => {
  it('is in the banquet list next to UB Palace, on its existing venue coordinates', () => {
    const ug = zone('banquet-ugarena');
    const lm = landmarkOfVenue('UG Arena')!;
    expect(ug).toMatchObject({ name: 'UG Arena', category: 'night', kind: 'banquet', landmarkId: lm.id, lat: 47.9096, lng: 106.8835 });
    expect(zone('banquet-ubpalace').landmarkId).toBe(landmarkOfVenue('UB Palace')!.id);
    expect(ug.landmarkId).not.toBe(zone('banquet-ubpalace').landmarkId);
    expect(DEMAND_ZONES.filter((z) => z.kind === 'banquet')).toHaveLength(8);
  });

  it('follows the Dec 1 – Jan 5 / Fri-Sat rule', () => {
    expect(state('banquet-ugarena', '2026-12-09T23:00')).toBe('peak'); // Лхагва, улиралд
    expect(state('banquet-ugarena', '2026-06-06T23:00')).toBe('peak'); // Бямба, улирлын гадна
    expect(state('banquet-ugarena', '2026-06-03T23:00')).toBe('idle'); // Лхагва, улирлын гадна
  });
});

describe('nightlife clusters', () => {
  const CLUSTERS = ['night-seoul', 'night-13', 'night-circus', 'night-zaisan'];

  it('peak 23:30–00:45 and 03:30–04:45 on Friday and Saturday nights', () => {
    for (const id of CLUSTERS) {
      expect(state(id, '2026-06-05T23:30')).toBe('peak'); // Баасан
      expect(state(id, '2026-06-06T00:44')).toBe('peak');
      expect(state(id, '2026-06-06T00:45')).toBe('idle');
      expect(state(id, '2026-06-06T03:00')).toBe('surge');
      expect(state(id, '2026-06-06T03:30')).toBe('peak'); // Баасны шөнийн хаах цаг
      expect(state(id, '2026-06-07T04:44')).toBe('peak'); // Бямбын шөнийн хаах цаг
      expect(state(id, '2026-06-07T04:45')).toBe('idle');
    }
    expect(state('night-seoul', '2026-06-05T23:05')).toBe('surge');
  });

  it('stay off on other nights', () => {
    expect(state('night-seoul', '2026-06-04T23:45')).toBe('idle'); // Пүрэв
    expect(state('night-seoul', '2026-06-05T04:00')).toBe('idle'); // Пүрэвийн шөнө
    expect(state('night-seoul', '2026-06-07T23:45')).toBe('idle'); // Ням
    expect(state('night-seoul', '2026-06-08T04:00')).toBe('idle'); // Нямын шөнө
  });

  it('run every night Dec 25–31', () => {
    expect(state('night-seoul', '2026-12-28T23:45')).toBe('peak'); // Даваа
    expect(state('night-seoul', '2026-12-29T04:00')).toBe('peak');
    expect(state('night-seoul', '2026-12-31T23:45')).toBe('peak'); // Пүрэв
    expect(state('night-seoul', '2027-01-01T04:00')).toBe('peak');
    expect(state('night-seoul', '2026-12-23T23:45')).toBe('idle'); // Лхагва, 25-наас өмнө
    expect(state('night-seoul', '2027-01-04T23:45')).toBe('idle'); // Даваа, 31-нээс хойш
  });
});

describe('hospitals', () => {
  const HOSPITALS = ['med-gssut', 'med-ehemut', 'med-1', 'med-3', 'med-intermed'];

  it('peak 15:30–17:15 Monday–Friday and carry the 24/7 emergency badge', () => {
    for (const id of HOSPITALS) {
      expect(state(id, '2026-06-01T15:00')).toBe('surge');
      expect(state(id, '2026-06-01T15:30')).toBe('peak');
      expect(state(id, '2026-06-05T17:14')).toBe('peak');
      expect(state(id, '2026-06-05T17:15')).toBe('idle');
      expect(state(id, '2026-06-06T16:00')).toBe('idle'); // Бямба
      expect(state(id, '2026-06-07T16:00')).toBe('idle'); // Ням
      expect(zone(id).badge).toBe('24/7 Яаралтай хүлээн авах');
      expect(zone(id).category).toBe('medical');
    }
    expect(ER_BADGE).toBe('24/7 Яаралтай хүлээн авах');
  });
});

describe('transit hubs: post-bus-cutoff + cold-weather multiplier', () => {
  const TRANSIT = DEMAND_ZONES.filter((z) => z.category === 'transit_hub');

  it('has the six transfer points', () => {
    expect(TRANSIT.map((z) => z.name)).toEqual(['Саппоро', '10-р хороолол', '3,4-р хороолол', 'Багшийн дээд', '120 мянгат', 'Офицеруудын ордон']);
  });

  it('postBusCutoff is 22:15–00:45 Ulaanbaatar time', () => {
    expect(isPostBusCutoff(ub('2026-06-02T22:14'))).toBe(false);
    expect(isPostBusCutoff(ub('2026-06-02T22:15'))).toBe(true);
    expect(isPostBusCutoff(ub('2026-06-02T23:59'))).toBe(true);
    expect(isPostBusCutoff(ub('2026-06-03T00:00'))).toBe(true);
    expect(isPostBusCutoff(ub('2026-06-03T00:45'))).toBe(true);
    expect(isPostBusCutoff(ub('2026-06-03T00:46'))).toBe(false);
    expect(isPostBusCutoff(ub('2026-06-03T12:00'))).toBe(false);
    // Төхөөрөмжийн цагийн бүсээс үл хамаарна: 14:15 UTC = 22:15 УБ.
    expect(isPostBusCutoff(Date.parse('2026-06-02T14:15:00Z'))).toBe(true);
  });

  it('commute windows are 07:30–09:30 and 17:30–23:30', () => {
    for (const t of ['07:30', '09:30', '17:30', '23:30']) expect(isCommuteWindow(ub(`2026-06-02T${t}`))).toBe(true);
    for (const t of ['07:29', '09:31', '12:00', '17:29', '23:31', '03:00']) expect(isCommuteWindow(ub(`2026-06-02T${t}`))).toBe(false);
  });

  it('activates after the bus cutoff whatever the weather', () => {
    for (const weather of [MILD, null, undefined, wx(-30)]) {
      expect(transitDemand(ub('2026-06-02T22:30'), weather)).toEqual({ active: true, reason: 'bus_cutoff', text: 'Автобус зогссон · Эрэлт өндөр' });
    }
    for (const z of TRANSIT) expect(zoneStatus(z, ub('2026-06-03T00:30'), MILD)).toMatchObject({ state: 'peak', text: 'Автобус зогссон · Эрэлт өндөр' });
  });

  it('activates in severe cold (≤ −25 °C) during the commute windows only', () => {
    expect(transitDemand(ub('2026-12-15T08:00'), wx(-27))).toEqual({ active: true, reason: 'cold', text: 'Хүйтний эрэлт · -27°C' });
    expect(transitDemand(ub('2026-12-15T18:30'), wx(-25)).active).toBe(true);
    expect(transitDemand(ub('2026-12-15T18:30'), wx(-24.9)).active).toBe(false);
    expect(transitDemand(ub('2026-12-15T12:00'), wx(-35)).active).toBe(false); // өдрийн цагаар биш
    expect(transitDemand(ub('2026-12-15T03:00'), wx(-35)).active).toBe(false);
    for (const z of TRANSIT) expect(zoneStatus(z, ub('2026-12-15T08:00'), wx(-27))).toMatchObject({ state: 'peak', text: 'Хүйтний эрэлт · -27°C' });
  });

  it('activates on snow / freezing-precipitation codes during the commute windows', () => {
    for (const code of [71, 73, 75, 77, 85, 86, 56, 57, 66, 67]) {
      expect(transitDemand(ub('2026-11-10T18:00'), wx(-8, code))).toMatchObject({ active: true, reason: 'snow', text: 'Цасны эрэлт · -8°C' });
      expect(transitDemand(ub('2026-11-10T13:00'), wx(-8, code)).active).toBe(false);
    }
    expect(transitDemand(ub('2026-11-10T18:00'), wx(-8, 3)).active).toBe(false);
  });

  it('stays inactive when the weather is unavailable outside the bus cutoff', () => {
    expect(transitDemand(ub('2026-12-15T08:00'), null).active).toBe(false);
    for (const z of TRANSIT) expect(zoneStatus(z, ub('2026-12-15T08:00'), null).state).toBe('idle');
  });
});

describe('map clutter control', () => {
  it('"Бүгд" shows no recurring zone at a quiet hour', () => {
    const quiet = buildZonePins(ub('2026-06-02T12:00'), MILD);
    expect(quiet).toHaveLength(DEMAND_ZONES.length);
    expect(zonePinsForFilter(quiet, 'all')).toEqual([]);
  });

  it('"Бүгд" shows only the zones that are surging right now', () => {
    // Мягмар 18:00: Нарантуул амарна; Дүнжингарав, Барс, Хархорин, 100 айл оргил.
    const evening = zonePinsForFilter(buildZonePins(ub('2026-06-02T18:00'), MILD), 'all');
    expect(evening.map((p) => p.zone.id).sort()).toEqual(['market-100ail', 'market-bars', 'market-dunjingarav', 'market-kharkhorin']);
    expect(evening.every((p) => p.state !== 'idle')).toBe(true);
    // Мягмар 22:30: зөвхөн автобус зогссоны дараах 6 цэг.
    const night = zonePinsForFilter(buildZonePins(ub('2026-06-02T22:30'), MILD), 'all');
    expect(night).toHaveLength(6);
    expect(night.every((p) => p.zone.category === 'transit_hub')).toBe(true);
  });

  it('transit hubs are completely hidden in "Бүгд" when inactive', () => {
    const pins = zonePinsForFilter(buildZonePins(ub('2026-12-15T08:00'), MILD), 'all');
    expect(pins.some((p) => p.zone.category === 'transit_hub')).toBe(false);
    const cold = zonePinsForFilter(buildZonePins(ub('2026-12-15T08:00'), wx(-27)), 'all');
    expect(cold.filter((p) => p.zone.category === 'transit_hub')).toHaveLength(6);
  });

  it('category pills show every landmark of the category, active ones first', () => {
    const pins = buildZonePins(ub('2026-06-02T18:00'), MILD);
    const nightMarket = zonePinsForFilter(pins, 'night_market');
    expect(nightMarket).toHaveLength(DEMAND_ZONES.filter((z) => z.category === 'night' || z.category === 'market').length);
    expect(nightMarket).toHaveLength(21);
    expect(nightMarket.slice(0, 4).every((p) => p.state === 'peak')).toBe(true);
    expect(nightMarket.some((p) => p.zone.id === 'market-narantuul' && p.state === 'idle')).toBe(true);
    expect(zonePinsForFilter(pins, 'medical').map((p) => p.zone.category)).toEqual(Array(5).fill('medical'));
    expect(zonePinsForFilter(pins, 'hub')).toHaveLength(6);
    expect(zonePinsForFilter(pins, 'hot')).toEqual([]);
    expect(zonePinsForFilter(pins, 'event')).toEqual([]);
  });
});

describe('zero duplicate pins against shared/venues.ts', () => {
  const MIN_GAP_M = 50;

  it('zones that exist in the venue directory reuse its canonical coordinates', () => {
    const linked: [string, string][] = [
      ['banquet-crocus', 'Crocus Event Hall'],
      ['banquet-shangrila', 'Шангри-Ла'],
      ['banquet-corporate', 'Corporate Hotel & Convention Centre'],
      ['banquet-ubpalace', 'UB Palace'],
      ['banquet-ugarena', 'UG Arena'],
      ['banquet-zaisanhill', 'Zaisan Hill'],
    ];
    for (const [id, venue] of linked) {
      const lm = landmarkOfVenue(venue)!;
      expect(zone(id)).toMatchObject({ landmarkId: lm.id, lat: lm.lat, lng: lm.lng });
    }
    expect(DEMAND_ZONES.filter((z) => z.landmarkId).map((z) => z.id).sort()).toEqual(linked.map(([id]) => id).sort());
  });

  it('no stand-alone zone sits on top of a venue landmark', () => {
    for (const z of DEMAND_ZONES.filter((x) => !x.landmarkId)) {
      for (const lm of LANDMARKS) {
        expect(distanceMeters(z, lm), `${z.name} ↔ ${lm.name}`).toBeGreaterThan(MIN_GAP_M);
      }
    }
  });

  it('no two zones, and no zone and transport hub, share a location; ids are unique', () => {
    expect(new Set(DEMAND_ZONES.map((z) => z.id)).size).toBe(DEMAND_ZONES.length);
    for (let i = 0; i < DEMAND_ZONES.length; i++) {
      for (let j = i + 1; j < DEMAND_ZONES.length; j++) {
        expect(distanceMeters(DEMAND_ZONES[i], DEMAND_ZONES[j]), `${DEMAND_ZONES[i].name} ↔ ${DEMAND_ZONES[j].name}`).toBeGreaterThan(MIN_GAP_M);
      }
    }
    for (const hub of TRANSPORT_HUBS) {
      for (const z of DEMAND_ZONES) expect(distanceMeters(hub, z), `${hub.name} ↔ ${z.name}`).toBeGreaterThan(MIN_GAP_M);
      for (const lm of LANDMARKS) expect(distanceMeters(hub, lm), `${hub.name} ↔ ${lm.name}`).toBeGreaterThan(MIN_GAP_M);
    }
  });

  it('renders exactly one pin per building when a banquet zone and its venue overlap', () => {
    const now = ub('2026-12-16T23:00');
    const zones = zonePinsForFilter(buildZonePins(now, MILD), 'all');
    const crocus = landmarkOfVenue('Crocus Event Hall')!;
    const at = (list: { lat: number; lng: number }[]) => list.filter((p) => distanceMeters(p, crocus) < 1).length;

    // Эвентгүй: тайван venue цэг нуугдаж, идэвхтэй бүсийн цэг үлдэнэ.
    const quietVenues = buildVenuePins([], now);
    const a = reconcileWithVenues(zones, quietVenues, true);
    expect(at(a.zones)).toBe(1);
    expect(at(a.venues)).toBe(0);
    expect(a.venues).toHaveLength(quietVenues.length - zones.filter((z) => z.zone.landmarkId).length);

    // Яг тэнд эвент тарж байна: эвентийн цэг үлдэж, бүсийн цэг нуугдана.
    const busyVenues = buildVenuePins([{ id: 'e1', title: 'Шинэ жил', venue: 'Crocus Event Hall', lat: crocus.lat, lng: crocus.lng, endsAt: now + 10 * 60_000, crowd: 800 }], now);
    const b = reconcileWithVenues(zones, busyVenues, true);
    expect(at(b.zones)).toBe(0);
    expect(at(b.venues)).toBe(1);

    // Нийлбэрээр: нэг ч координатад хоёр цэг байхгүй.
    for (const r of [a, b]) {
      const all = [...r.zones, ...r.venues];
      for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) expect(distanceMeters(all[i], all[j])).toBeGreaterThan(1);
    }

    // Venue давхарга харагдахгүй шүүлтүүрт («Шөнө/Зах») бүсүүд хэвээр.
    const c = reconcileWithVenues(zonePinsForFilter(buildZonePins(now, MILD), 'night_market'), quietVenues, false);
    expect(c.venues).toEqual([]);
    expect(c.zones).toHaveLength(21);
  });

  it('Steppe Arena and Спортын төв ордон are in the venue directory for event matching', () => {
    expect(matchVenue('AIC Steppe Arena')?.name).toBe('AIC Steppe Arena');
    expect(matchVenue('Степпе Арена')?.name).toBe('AIC Steppe Arena');
    expect(matchVenue('Спортын төв ордон, сагсан бөмбөг')).toMatchObject({ name: 'Спортын төв ордон', lat: 47.9206, lng: 106.9204 });
    expect(LANDMARKS.filter((l) => l.members.includes('Спортын төв ордон'))).toHaveLength(1);
  });
});
