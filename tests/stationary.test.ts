import { describe, expect, it } from 'vitest';
import { MAX_FIX_AGE_MS, SAMPLE_BUFFER_MS, STOP_SPEED_MS, addSample, isStopped, type GpsSample } from '../shared/stationary';

const T0 = 1_800_000_000_000;
const BASE = { lat: 47.9096, lng: 106.8835 };
const KMH = 1 / 3.6;
/** `m` метр хойд зүгт. */
const north = (m: number) => BASE.lat + m / 111_195;
const s = (sec: number, patch: Partial<GpsSample> = {}): GpsSample => ({ t: T0 + sec * 1000, lat: BASE.lat, lng: BASE.lng, speed: null, accuracy: 10, ...patch });
const build = (list: GpsSample[]) => list.reduce<GpsSample[]>((buf, x) => addSample(buf, x), []);
const at = (sec: number) => T0 + sec * 1000;

describe('stopped by GPS speed (< 8 km/h for 10 s)', () => {
  it('is stopped after 10 seconds under 8 km/h', () => {
    const buf = build([0, 3, 6, 9, 12].map((t) => s(t, { speed: 5 * KMH, lat: north(t * 1.4) })));
    expect(isStopped(buf, at(10))).toBe(true);
    expect(isStopped(buf, at(12))).toBe(true);
  });

  it('is not stopped before 10 seconds of slow samples', () => {
    const buf = build([s(0, { speed: 30 * KMH }), s(4, { speed: 3 * KMH }), s(8, { speed: 2 * KMH })]);
    expect(isStopped(buf, at(9))).toBe(false); // 0 сек дээр 30 км/ц
  });

  it('crawling at 9 km/h never counts as stopped', () => {
    const buf = build([0, 3, 6, 9, 12, 15, 18].map((t) => s(t, { speed: 9 * KMH, lat: north(t * 2.5) })));
    expect(isStopped(buf, at(18))).toBe(false);
  });

  it('the threshold is 8 km/h', () => {
    expect(STOP_SPEED_MS).toBeCloseTo(8 / 3.6, 10);
  });
});

describe('stopped by no meaningful movement for 15 s', () => {
  it('jitter within 25 m for 15 s counts as stopped (no speed reported)', () => {
    const buf = build([0, 5, 10, 15].map((t, i) => s(t, { lat: north([0, 8, -6, 12][i]) })));
    expect(isStopped(buf, at(14))).toBe(false); // 15 секунд бүтэн болоогүй
    expect(isStopped(buf, at(15))).toBe(true);
  });

  it('moving 60 m within the window is not stopped', () => {
    const buf = build([0, 5, 10, 15].map((t) => s(t, { lat: north(t * 4) })));
    expect(isStopped(buf, at(16))).toBe(false);
  });

  it('a phone that stops sending fixes while parked still counts as stopped', () => {
    const buf = build([s(0), s(2, { lat: north(3) })]);
    expect(isStopped(buf, at(30))).toBe(true);
  });

  it('uses GPS accuracy when it is worse than 25 m', () => {
    const buf = build([0, 5, 10, 15].map((t, i) => s(t, { accuracy: 60, lat: north([0, 40, -30, 45][i]) })));
    expect(isStopped(buf, at(16))).toBe(true);
  });
});

describe('never at speed, never without fresh GPS', () => {
  it('is never stopped when the latest speed is 8 km/h or more, even if the position barely changed', () => {
    const buf = build([s(0), s(5), s(10), s(15, { speed: 40 * KMH })]);
    expect(isStopped(buf, at(16))).toBe(false);
  });

  it('a car that just pulled up waits for the window to fill', () => {
    // 50 км/ц-аар ирээд 12 сек-д зогссон.
    const buf = build([s(0, { speed: 50 * KMH, lat: north(0) }), s(6, { speed: 50 * KMH, lat: north(80) }), s(12, { speed: 0, lat: north(160) }), s(16, { speed: 0, lat: north(161) })]);
    expect(isStopped(buf, at(16))).toBe(false); // 10 сек-ийн өмнө (6 сек) 50 км/ц байсан
    expect(isStopped(buf, at(22))).toBe(true); // 12 сек-ээс хойш 10 сек зогссон
  });

  it('no samples or a stale last fix means not stopped', () => {
    expect(isStopped([], at(0))).toBe(false);
    const buf = build([s(0), s(5)]);
    expect(isStopped(buf, at(5) + MAX_FIX_AGE_MS + 1)).toBe(false);
  });
});

describe('addSample', () => {
  it('keeps only the last 60 seconds and ignores out-of-order fixes', () => {
    let buf = build([s(0), s(30), s(61)]);
    expect(buf.map((x) => x.t)).toEqual([at(30), at(61)]);
    buf = addSample(buf, s(50));
    expect(buf.map((x) => x.t)).toEqual([at(30), at(61)]);
    expect(SAMPLE_BUFFER_MS).toBe(60_000);
  });
});
