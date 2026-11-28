import { describe, expect, it } from 'vitest';
import { bannerText, dockParts, fmtKm, haversineKm, isBannerCandidate, pickTopBanner, type BannerCandidate } from '../shared/topBanner';

const SQUARE = { lat: 47.9188, lng: 106.9176 }; // Сүхбаатарын талбай
const AIRPORT = { lat: 47.6469, lng: 106.8198 };
const cand = (patch: Partial<BannerCandidate>): BannerCandidate => ({
  id: 'x', kind: 'venue', name: 'Газар', lat: SQUARE.lat, lng: SQUARE.lng, state: 'peak', minutes: null, crowd: 500, peakLabel: 'Яг тарж байна', ...patch,
});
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

describe('banner candidates', () => {
  it('accepts peak and amber within 35 min; never idle or far-off amber', () => {
    expect(isBannerCandidate({ state: 'peak', minutes: null })).toBe(true);
    expect(isBannerCandidate({ state: 'surge', minutes: 18 })).toBe(true);
    expect(isBannerCandidate({ state: 'surge', minutes: 35 })).toBe(true);
    expect(isBannerCandidate({ state: 'surge', minutes: 36 })).toBe(false);
    expect(isBannerCandidate({ state: 'surge', minutes: null })).toBe(false);
    expect(isBannerCandidate({ state: 'idle', minutes: 5 })).toBe(false);
  });

  it('returns null when nothing is active', () => {
    expect(pickTopBanner([], SQUARE)).toBeNull();
    expect(pickTopBanner([cand({ state: 'idle' }), cand({ state: 'surge', minutes: 50 })], SQUARE)).toBeNull();
    expect(pickTopBanner([cand({ state: 'idle' })], null)).toBeNull();
  });
});

describe('ranking with GPS', () => {
  it('prefers a wave within 5 km over a bigger, more urgent one beyond 5 km', () => {
    const nearAmber = cand({ id: 'near', state: 'surge', minutes: 30, crowd: 240, ...north(4.8) });
    const farPeak = cand({ id: 'far', state: 'peak', crowd: 10000, ...north(5.4) });
    const pick = pickTopBanner([farPeak, nearAmber], SQUARE)!;
    expect(pick.candidate.id).toBe('near');
    expect(pick.near).toBe(true);
    expect(pick.distanceKm).toBeCloseTo(4.8, 2);
  });

  it('falls back to the best wave beyond 5 km when nothing is near, still showing the distance', () => {
    const airport = cand({ id: 'hub:airport', kind: 'hub', ...AIRPORT, crowd: 400, peakLabel: 'Зорчигчид гарч байна' });
    const far = cand({ id: 'far', state: 'surge', minutes: 30, crowd: 300, ...north(8) });
    const pick = pickTopBanner([airport, far], SQUARE)!;
    expect(pick.near).toBe(false);
    expect(pick.candidate.id).toBe('hub:airport'); // оргил > 30 минутын улбар шар, хол ч гэсэн
    expect(bannerText(pick)).toBe('Зорчигчид гарч байна · Газар · ~400 хүн · 31 км');
  });

  it('within 5 km: peak beats amber at the same distance and crowd', () => {
    const peak = cand({ id: 'peak', ...north(2) });
    const amber = cand({ id: 'amber', state: 'surge', minutes: 18, ...north(2) });
    expect(pickTopBanner([amber, peak], SQUARE)!.candidate.id).toBe('peak');
  });

  it('within 5 km: sooner amber beats later amber', () => {
    const soon = cand({ id: 'soon', state: 'surge', minutes: 5, ...north(2) });
    const later = cand({ id: 'later', state: 'surge', minutes: 30, ...north(2) });
    expect(pickTopBanner([later, soon], SQUARE)!.candidate.id).toBe('soon');
  });

  it('within 5 km: closer wins when urgency and crowd are equal', () => {
    const close = cand({ id: 'close', ...north(0.6) });
    const farther = cand({ id: 'farther', ...north(4) });
    expect(pickTopBanner([farther, close], SQUARE)!.candidate.id).toBe('close');
  });

  it('within 5 km: a much bigger crowd wins at similar distance and urgency', () => {
    const small = cand({ id: 'small', crowd: 150, ...north(2) });
    const big = cand({ id: 'big', crowd: 5000, ...north(2.2) });
    expect(pickTopBanner([small, big], SQUARE)!.candidate.id).toBe('big');
  });

  it('ignores idle pins even when they are right next to the driver', () => {
    const idleHere = cand({ id: 'idle', state: 'idle', crowd: 10000 });
    const amber = cand({ id: 'amber', state: 'surge', minutes: 20, ...north(3) });
    expect(pickTopBanner([idleHere, amber], SQUARE)!.candidate.id).toBe('amber');
  });

  it('includes live driver surge pins as peak candidates', () => {
    const signal = cand({ id: 'sig:1', kind: 'signal', name: 'Шангри-Ла урд', crowd: null, peakLabel: 'Хүн бужигнаж байна', ...north(0.4) });
    const amber = cand({ id: 'amber', state: 'surge', minutes: 30, crowd: 300, ...north(3) });
    const pick = pickTopBanner([amber, signal], SQUARE)!;
    expect(pick.candidate.id).toBe('sig:1');
    expect(bannerText(pick)).toBe('Хүн бужигнаж байна · Шангри-Ла урд · 0.4 км');
  });
});

describe('fallback without GPS', () => {
  const amber = cand({ id: 'amber', name: 'Өргөө Хороолол', state: 'surge', minutes: 18, crowd: 240, ...north(1.9) });
  const peak = cand({ id: 'peak', name: 'Бөхийн өргөө', crowd: 2500, ...north(1.2) });
  const airport = cand({ id: 'hub:airport', kind: 'hub', name: 'Нисэх', ...AIRPORT, crowd: 400 });

  it('picks the top city-wide surge by urgency and crowd, with no distance', () => {
    const pick = pickTopBanner([amber, airport, peak], null)!;
    expect(pick).toMatchObject({ distanceKm: null, near: false });
    expect(pick.candidate.id).toBe('peak');
    expect(bannerText(pick)).toBe('Яг тарж байна · Бөхийн өргөө · ~2,500 хүн');
    expect(bannerText(pick)).not.toContain('км');
  });

  it('distance does not matter without GPS: the far airport can win on crowd', () => {
    const small = cand({ id: 'small', crowd: 100 });
    expect(pickTopBanner([small, airport], null)!.candidate.id).toBe('hub:airport');
  });
});

describe('banner text', () => {
  it('formats the amber and peak examples', () => {
    const amber = cand({ name: 'Өргөө Хороолол', state: 'surge', minutes: 18, crowd: 240, ...north(1.9) });
    expect(bannerText(pickTopBanner([amber], SQUARE)!)).toBe('18 мин · Өргөө Хороолол · ~240 хүн · 1.9 км');
    const peak = cand({ name: 'Бөхийн өргөө', crowd: null, ...north(1.2) });
    expect(bannerText(pickTopBanner([peak], SQUARE)!)).toBe('Яг тарж байна · Бөхийн өргөө · 1.2 км');
  });

  it('formats distances', () => {
    expect(fmtKm(0.04)).toBe('100 м дотор');
    expect(fmtKm(1.94)).toBe('1.9 км');
    expect(fmtKm(31.2)).toBe('31 км');
  });

  it('splits the thumb-zone dock into title, status and details (distance before crowd)', () => {
    const peak = cand({ name: 'Бөхийн өргөө', crowd: 240, ...north(1.9) });
    expect(dockParts(pickTopBanner([peak], SQUARE)!)).toEqual({ title: 'Бөхийн өргөө', status: 'Яг тарж байна', details: ['1.9 км', '~240 хүн'] });
    const amber = cand({ name: 'Өргөө Хороолол', state: 'surge', minutes: 14, crowd: null, ...north(2.4) });
    expect(dockParts(pickTopBanner([amber], SQUARE)!)).toEqual({ title: 'Өргөө Хороолол', status: '14 мин', details: ['2.4 км'] });
    expect(dockParts(pickTopBanner([amber], null)!).details).toEqual([]);
  });
});
