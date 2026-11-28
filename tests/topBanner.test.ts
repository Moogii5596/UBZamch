import { describe, expect, it } from 'vitest';
import { fmtKm, haversineKm } from '../shared/topBanner';

const SQUARE = { lat: 47.9188, lng: 106.9176 }; // Сүхбаатарын талбай
const AIRPORT = { lat: 47.6469, lng: 106.8198 };
/** Талбайгаас яг хойш `km` километрт. */
const north = (km: number) => ({ lat: SQUARE.lat + km / 111.195, lng: SQUARE.lng });

describe('haversineKm', () => {
  it('is zero for the same point and symmetric', () => {
    expect(haversineKm(SQUARE, SQUARE)).toBe(0);
    expect(haversineKm(SQUARE, AIRPORT)).toBeCloseTo(haversineKm(AIRPORT, SQUARE), 10);
  });

  it('matches known distances', () => {
    expect(haversineKm({ lat: 47, lng: 106 }, { lat: 48, lng: 106 })).toBeCloseTo(111.195, 2); // өргөргийн 1°
    expect(haversineKm({ lat: 0, lng: 0 }, { lat: 0, lng: 1 })).toBeCloseTo(111.195, 2); // экватор дээрх уртрагийн 1°
    expect(haversineKm(SQUARE, AIRPORT)).toBeGreaterThan(30); // Хөшигийн хөндий ~31 км
    expect(haversineKm(SQUARE, AIRPORT)).toBeLessThan(32);
    expect(haversineKm(SQUARE, north(1.9))).toBeCloseTo(1.9, 3);
  });
});

describe('fmtKm', () => {
  it('formats distances', () => {
    expect(fmtKm(0.04)).toBe('100 м дотор');
    expect(fmtKm(1.94)).toBe('1.9 км');
    expect(fmtKm(31.2)).toBe('31 км');
  });
});
