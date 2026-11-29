import { describe, expect, it } from 'vitest';
import { fmtEta, osrmRouteUrl, parseOsrmRoute, routeSummary, straightRoute } from '../shared/route';

const A = { lat: 47.9184, lng: 106.9177 };
const B = { lat: 47.9, lng: 106.95 };

describe('route', () => {
  it('builds the OSRM url as lng,lat pairs', () => {
    expect(osrmRouteUrl(A, B)).toBe(
      'https://router.project-osrm.org/route/v1/driving/106.917700,47.918400;106.950000,47.900000?overview=full&geometries=geojson',
    );
  });

  it('parses an OSRM response into a [lat, lng] path', () => {
    const r = parseOsrmRoute({
      code: 'Ok',
      routes: [{ distance: 4200, duration: 660, geometry: { coordinates: [[106.9177, 47.9184], [106.93, 47.91], [106.95, 47.9]] } }],
    });
    expect(r).toEqual({ path: [[47.9184, 106.9177], [47.91, 106.93], [47.9, 106.95]], km: 4.2, minutes: 11, approx: false });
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
