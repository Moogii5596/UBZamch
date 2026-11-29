import { describe, expect, it } from 'vitest';
import { bearingDeg, fmtEta, fmtTurnDistance, osrmRouteUrl, parseOsrmRoute, routeProgress, routeSummary, stepView, straightRoute, type RouteInfo } from '../shared/route';

const A = { lat: 47.9184, lng: 106.9177 };
const B = { lat: 47.9, lng: 106.95 };

describe('route', () => {
  it('builds the OSRM url as lng,lat pairs', () => {
    expect(osrmRouteUrl(A, B)).toBe(
      'https://router.project-osrm.org/route/v1/driving/106.917700,47.918400;106.950000,47.900000?overview=full&geometries=geojson&steps=true',
    );
  });

  it('parses an OSRM response into a [lat, lng] path', () => {
    const r = parseOsrmRoute({
      code: 'Ok',
      routes: [{ distance: 4200, duration: 660, geometry: { coordinates: [[106.9177, 47.9184], [106.93, 47.91], [106.95, 47.9]] } }],
    });
    expect(r).toEqual({ path: [[47.9184, 106.9177], [47.91, 106.93], [47.9, 106.95]], km: 4.2, minutes: 11, approx: false, steps: [] });
    expect(routeSummary(r!)).toBe('4.2 км · ~11 мин');
  });

  it('rejects malformed responses', () => {
    expect(parseOsrmRoute(null)).toBeNull();
    expect(parseOsrmRoute({ code: 'NoRoute', routes: [] })).toBeNull();
    expect(parseOsrmRoute({ code: 'Ok', routes: [] })).toBeNull();
    expect(parseOsrmRoute({ code: 'Ok', routes: [{ distance: 1, duration: 1, geometry: { coordinates: [[1, 2]] } }] })).toBeNull();
    expect(parseOsrmRoute({ code: 'Ok', routes: [{ distance: 1, duration: 1, geometry: { coordinates: [[1, 2], ['x', 3]] } }] })).toBeNull();
  });

  it('falls back to a straight line marked approximate', () => {
    const r = straightRoute(A, B);
    expect(r.approx).toBe(true);
    expect(r.path).toEqual([[A.lat, A.lng], [B.lat, B.lng]]);
    expect(r.km).toBeGreaterThan(3);
    expect(r.km).toBeLessThan(5);
    expect(routeSummary(r)).toMatch(/^Ойролцоогоор \d\.\d км · ~\d+ мин$/);
  });

  it('formats eta', () => {
    expect(fmtEta(0.2)).toBe('1 мин');
    expect(fmtEta(11.4)).toBe('11 мин');
    expect(fmtEta(65)).toBe('1 ц 05 мин');
  });
});

describe('turn-by-turn', () => {
  // Зүүн тийш ~750 м, дараа нь хойш ~1.1 км: булан дээр «зүүн эргэ».
  const osrm = {
    code: 'Ok',
    routes: [
      {
        distance: 1860,
        duration: 300,
        geometry: { coordinates: [[106.9, 47.9], [106.91, 47.9], [106.91, 47.91]] },
        legs: [
          {
            steps: [
              { distance: 750, name: 'Энхтайвны өргөн чөлөө', maneuver: { type: 'depart', modifier: 'right' } },
              { distance: 0, name: 'Энхтайвны өргөн чөлөө', maneuver: { type: 'new name', modifier: 'straight' } },
              { distance: 1110, name: 'Чингисийн өргөн чөлөө', maneuver: { type: 'turn', modifier: 'left' } },
              { distance: 0, name: '', maneuver: { type: 'arrive' } },
            ],
          },
        ],
      },
    ],
  };
  const route = parseOsrmRoute(osrm) as RouteInfo;

  it('keeps only real maneuvers with their distance along the route', () => {
    expect(route.steps.map((s) => [s.type, s.modifier, s.atKm])).toEqual([
      ['turn', 'left', 0.75],
      ['arrive', null, 1.86],
    ]);
  });

  it('snaps a position onto the route and finds the next turn', () => {
    const p = routeProgress({ lat: 47.9001, lng: 106.905 }, route);
    expect(p.offKm).toBeCloseTo(0.011, 2);
    expect(p.remainingKm).toBeCloseTo(1.86 - 0.375, 1);
    expect(p.next?.type).toBe('turn');
    expect(p.nextInKm).toBeCloseTo(0.375, 1);
    expect(p.bearing).toBeCloseTo(90, 0);
    expect(p.ahead[0][0]).toBeCloseTo(47.9, 5);
    expect(p.ahead).toHaveLength(3);
  });

  it('moves on to the arrival after the turn and reports being off the route', () => {
    const p = routeProgress({ lat: 47.905, lng: 106.91 }, route);
    expect(p.next?.type).toBe('arrive');
    expect(p.bearing).toBeCloseTo(0, 0);
    expect(p.remainingMin).toBeGreaterThan(0);
    expect(routeProgress({ lat: 47.895, lng: 106.905 }, route).offKm).toBeGreaterThan(0.5);
  });

  it('describes maneuvers in Mongolian', () => {
    expect(stepView(route.steps[0])).toEqual({ text: 'Зүүн эргэ', arrow: -90 });
    expect(stepView(route.steps[1]).arrow).toBe('arrive');
    const mk = (type: string, modifier: string | null, exit: number | null = null) => stepView({ atKm: 0, type, modifier, name: '', exit });
    expect(mk('turn', 'slight right')).toEqual({ text: 'Баруун тийш хазай', arrow: 45 });
    expect(mk('turn', 'sharp left')).toEqual({ text: 'Зүүн тийш огцом эргэ', arrow: -135 });
    expect(mk('continue', 'uturn')).toEqual({ text: 'Буцаж эргэ', arrow: 180 });
    expect(mk('roundabout', 'right', 2)).toEqual({ text: 'Тойргоос 2-р гарцаар гар', arrow: 'roundabout' });
    expect(mk('fork', 'left').text).toBe('Зүүн салаагаар яв');
    expect(mk('end of road', 'right').text).toBe('Баруун эргэ');
  });

  it('formats turn distances and bearings', () => {
    expect(fmtTurnDistance(0.01)).toBe('Одоо');
    expect(fmtTurnDistance(0.154)).toBe('150 м');
    expect(fmtTurnDistance(1.24)).toBe('1.2 км');
    expect(bearingDeg({ lat: 47.9, lng: 106.9 }, { lat: 47.91, lng: 106.9 })).toBeCloseTo(0, 0);
    expect(bearingDeg({ lat: 47.9, lng: 106.9 }, { lat: 47.9, lng: 106.89 })).toBeCloseTo(270, 0);
  });
});
