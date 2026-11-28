import { describe, expect, it } from 'vitest';
import {
  PICK_WEIGHTS,
  crowdPart,
  distancePart,
  dockParts,
  driverPenalty,
  kindFactor,
  pickReason,
  pickTop,
  scoreCandidate,
  timingPart,
  type PickCandidate,
} from '../shared/topPicks';

// Сүхбаатарын талбай орчим.
const ME = { lat: 47.9188, lng: 106.9176 };
const c = (patch: Partial<PickCandidate> & Pick<PickCandidate, 'id'>): PickCandidate => ({
  kind: 'venue', name: patch.id, lat: ME.lat, lng: ME.lng, crowd: 1000, minutesToExit: 10, ...patch,
});
// ~0.01° өргөрөг ≈ 1.1 км.
const north = (km: number) => ME.lat + km / 111.2;

describe('component scores', () => {
  it('timing: best from now to 20 min, fades to 60, excluded after', () => {
    expect(timingPart(-5)).toBe(1);
    expect(timingPart(0)).toBe(1);
    expect(timingPart(20)).toBe(1);
    expect(timingPart(40)).toBeCloseTo(0.55, 5);
    expect(timingPart(60)).toBeCloseTo(PICK_WEIGHTS.timingFloor, 5);
    expect(timingPart(61)).toBe(0);
  });

  it('crowd: 1,000 people = 0.5, 3,000 = 0.75, unknown gets a floor', () => {
    expect(crowdPart(1000)).toBe(0.5);
    expect(crowdPart(3000)).toBe(0.75);
    expect(crowdPart(300)).toBeGreaterThan(crowdPart(60));
    expect(crowdPart(20000)).toBeLessThan(1);
    expect(crowdPart(null)).toBe(PICK_WEIGHTS.unknownCrowd);
  });

  it('kind factor trusts scheduled events over pattern-based zones', () => {
    expect(kindFactor('venue')).toBe(1);
    expect(kindFactor('flight')).toBe(1);
    expect(kindFactor('zone')).toBeLessThan(kindFactor('signal'));
  });

  it('distance: 1 at the spot, 0.5 at 5 km', () => {
    expect(distancePart(0)).toBe(1);
    expect(distancePart(5)).toBeCloseTo(0.5, 5);
    expect(distancePart(30)).toBeLessThan(0.2);
  });

  it('driver penalty grows with drivers per expected taxi rider', () => {
    expect(driverPenalty(0, 3000)).toBe(0);
    expect(driverPenalty(15, 3000)).toBeCloseTo(PICK_WEIGHTS.drivers * 0.1, 5); // 150 хэрэглэгчид 15 жолооч
    expect(driverPenalty(5, 60)).toBe(PICK_WEIGHTS.drivers); // 3 хэрэглэгчид 5 жолооч — бүрэн торгууль
  });
});

describe('scoreCandidate', () => {
  it('drops the distance term and renormalises without GPS', () => {
    const s = scoreCandidate(c({ id: 'a', crowd: 3000, minutesToExit: 5 }), null);
    expect(s.distance).toBeNull();
    const w = PICK_WEIGHTS;
    expect(s.total).toBeCloseTo((w.crowd * 0.75 + w.timing * 1) / (w.crowd + w.timing), 5);
  });

  it('applies the Phase 4 "nobody here" reduction at two or more reports', () => {
    const one = scoreCandidate(c({ id: 'a', noReports: 1 }), 0);
    const two = scoreCandidate(c({ id: 'a', noReports: 2 }), 0);
    expect(one.noReportsApplied).toBe(false);
    expect(two.noReportsApplied).toBe(true);
    expect(two.total).toBeCloseTo(one.total * PICK_WEIGHTS.noReportsFactor, 5);
  });

  it('is zero beyond the 60 minute lead', () => {
    expect(scoreCandidate(c({ id: 'a', minutesToExit: 75 }), 0).total).toBe(0);
  });

  it('accepts tuned weights', () => {
    const crowdOnly = { ...PICK_WEIGHTS, crowd: 1, timing: 0, distance: 0 };
    expect(scoreCandidate(c({ id: 'a', crowd: 1000, minutesToExit: 50 }), 12, crowdOnly).total).toBeCloseTo(0.5, 5);
  });
});

describe('pickTop', () => {
  it('ranks a big crowd exiting soon nearby first', () => {
    const top = pickTop(
      [
        c({ id: 'small-near', crowd: 200, minutesToExit: 5 }),
        c({ id: 'big-near', crowd: 3000, minutesToExit: 15, lat: north(1) }),
        c({ id: 'big-far-late', crowd: 3000, minutesToExit: 55, lat: north(20) }),
        c({ id: 'too-late', crowd: 10000, minutesToExit: 90, lat: north(2) }),
      ],
      ME,
    );
    expect(top.map((p) => p.candidate.id)).toEqual(['big-near', 'small-near', 'big-far-late']);
    expect(top[0].distanceKm).toBeCloseTo(1, 1);
  });

  it('a big scheduled event a few km away beats small pattern zones next door (regression)', () => {
    const top = pickTop(
      [
        c({ id: 'concert', crowd: 3000, minutesToExit: 20, lat: north(3) }),
        c({ id: 'zone-near', kind: 'zone', crowd: 500, minutesToExit: 0, lat: north(0.3) }),
        c({ id: 'zone-hotel', kind: 'zone', crowd: 800, minutesToExit: 0, lat: north(0.9) }),
      ],
      ME,
    );
    expect(top[0].candidate.id).toBe('concert');
  });

  it('nearer wins between otherwise equal places', () => {
    const top = pickTop([c({ id: 'far', lat: north(8) }), c({ id: 'near', lat: north(1) })], ME, 1);
    expect(top[0].candidate.id).toBe('near');
  });

  it('drivers already heading there push a place down', () => {
    const a = c({ id: 'a', crowd: 300, lat: north(1) });
    const b = c({ id: 'b', crowd: 300, lat: north(1.5) });
    expect(pickTop([a, b], ME)[0].candidate.id).toBe('a');
    expect(pickTop([{ ...a, driversHeading: 12 }, b], ME)[0].candidate.id).toBe('b');
  });

  it('ranks without distance when GPS is unavailable', () => {
    const top = pickTop([c({ id: 'far-big', crowd: 4000, lat: north(25) }), c({ id: 'near-small', crowd: 100 })], null);
    expect(top[0].candidate.id).toBe('far-big');
    expect(top.every((p) => p.distanceKm === null && p.score.distance === null)).toBe(true);
  });

  it('keeps one row per place (200 m separation) and at most three', () => {
    const top = pickTop(
      [
        c({ id: 'flight-1', kind: 'flight', crowd: 230 }),
        c({ id: 'flight-2', kind: 'flight', crowd: 150, lat: ME.lat + 0.0005 }),
        c({ id: 'x', lat: north(2) }),
        c({ id: 'y', lat: north(4) }),
        c({ id: 'z', lat: north(6) }),
      ],
      ME,
    );
    expect(top).toHaveLength(3);
    expect(top.map((p) => p.candidate.id)).not.toContain('flight-2');
  });

  it('is stable regardless of input order', () => {
    const list = [c({ id: 'a' }), c({ id: 'b', lat: north(1) }), c({ id: 'c', lat: north(2) })];
    expect(pickTop([...list].reverse(), ME).map((p) => p.candidate.id)).toEqual(pickTop(list, ME).map((p) => p.candidate.id));
  });
});

describe('pickReason', () => {
  it('matches the spec wording', () => {
    expect(pickReason({ kind: 'venue', minutesToExit: 15, crowd: 3000 })).toBe('15 минутын дараа тарна · ~3,000 хүн');
    expect(pickReason({ kind: 'venue', minutesToExit: -3, crowd: 2500 })).toBe('Яг одоо тарж байна · ~2,500 хүн');
    expect(pickReason({ kind: 'flight', minutesToExit: 12, crowd: 150 })).toBe('12 минутын дараа зорчигч гарна · ~150 хүн');
    expect(pickReason({ kind: 'zone', minutesToExit: 0, crowd: 300 })).toBe('Оргил цаг · ~300 хүн');
    expect(pickReason({ kind: 'signal', minutesToExit: 0, crowd: null })).toBe('Жолооч нар: хүн их байна');
  });
});

describe('dock uses the top-3 #1 pick (one source of truth)', () => {
  it('dock #1 equals the card #1, with GPS and without', () => {
    const list = [c({ id: 'concert', crowd: 3000, minutesToExit: 20, lat: north(3) }), c({ id: 'zone', kind: 'zone', crowd: 500, minutesToExit: 0, lat: north(0.3) })];
    expect(pickTop(list, ME)[0].candidate.id).toBe('concert');
    expect(pickTop(list, null)[0].candidate.id).toBe('concert');
  });

  it('splits #1 into title, status and details (distance, crowd, drivers heading)', () => {
    const [top] = pickTop([c({ id: 'UG Arena', crowd: 3000, minutesToExit: 20, lat: north(2.7), driversHeading: 4 })], ME);
    expect(dockParts(top)).toEqual({ title: 'UG Arena', status: '20 минутын дараа тарна', details: ['2.7 км', '~3,000 хүн', '4 жолооч явж байна'] });
    const [noGps] = pickTop([c({ id: 'UG Arena', crowd: 3000, minutesToExit: 20 })], null);
    expect(dockParts(noGps).details).toEqual(['~3,000 хүн']);
  });

  it('says drivers confirmed it when they did', () => {
    expect(pickReason({ kind: 'venue', minutesToExit: 0, crowd: 2500, confirmed: true })).toBe('Жолооч нар баталлаа · ~2,500 хүн');
  });
});
