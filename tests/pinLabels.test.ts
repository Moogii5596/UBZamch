import { describe, expect, it } from 'vitest';
import {
  CITY_MAX_LABELS,
  CITY_MIN_SEPARATION_PX,
  STREET_BOX_PX,
  labelPriority,
  microLabel,
  pickVisibleLabels,
  projectToPixels,
  type LabelCandidate,
} from '../shared/pinLabels';

const UB = { lat: 47.9188, lng: 106.9176 };
/** УБ-ын өргөрөгт 1 км ≈ 0.01337° уртраг. */
const KM_LNG = 1 / (111.32 * Math.cos((UB.lat * Math.PI) / 180));
const KM_LAT = 1 / 110.57;

function at(id: string, eastKm: number, northKm: number, priority: number, label = 'ОДОО'): LabelCandidate {
  return { id, lat: UB.lat + northKm * KM_LAT, lng: UB.lng + eastKm * KM_LNG, label, priority };
}

function pxBetween(a: LabelCandidate, b: LabelCandidate, zoom: number): number {
  const p = projectToPixels(a.lat, a.lng, zoom);
  const q = projectToPixels(b.lat, b.lng, zoom);
  return Math.hypot(p.x - q.x, p.y - q.y);
}

describe('microLabel', () => {
  it('uses ultra-concise labels per pin kind', () => {
    expect(microLabel({ kind: 'venue', state: 'peak' })).toBe('ОДОО');
    expect(microLabel({ kind: 'zone', state: 'peak' })).toBe('ОРГИЛ');
    expect(microLabel({ kind: 'hub', state: 'peak' })).toBe('БУУЖ БН');
    expect(microLabel({ kind: 'hub', state: 'peak', flight: true })).toBe('ГАРЧ БН');
    expect(microLabel({ kind: 'venue', state: 'surge', minutes: 14 })).toBe('14м');
    expect(microLabel({ kind: 'zone', state: 'surge', minutes: 3.4 })).toBe('3м');
  });

  it('shows «ОДОО» for any driver-confirmed pin and nothing for idle or unknown minutes', () => {
    expect(microLabel({ kind: 'zone', state: 'peak', driverConfirmed: true })).toBe('ОДОО');
    expect(microLabel({ kind: 'hub', state: 'peak', driverConfirmed: true })).toBe('ОДОО');
    expect(microLabel({ kind: 'venue', state: 'idle' })).toBe('');
    expect(microLabel({ kind: 'hub', state: 'surge', minutes: null })).toBe('');
  });
});

describe('labelPriority', () => {
  it('ranks selected > peak > sooner surge > later surge > idle', () => {
    const peak = labelPriority({ state: 'peak' });
    const soon = labelPriority({ state: 'surge', minutes: 5 });
    const later = labelPriority({ state: 'surge', minutes: 30 });
    expect(peak).toBeGreaterThan(soon);
    expect(soon).toBeGreaterThan(later);
    expect(later).toBeGreaterThan(0);
    expect(labelPriority({ state: 'idle' })).toBe(0);
    expect(labelPriority({ state: 'surge', minutes: 30, selected: true })).toBeGreaterThan(peak);
  });

  it('uses crowd only as a tie-breaker inside the same state', () => {
    expect(labelPriority({ state: 'peak', crowd: 5000 })).toBeGreaterThan(labelPriority({ state: 'peak', crowd: 100 }));
    expect(labelPriority({ state: 'surge', minutes: 5, crowd: 1_000_000 })).toBeLessThan(labelPriority({ state: 'peak' }));
    expect(labelPriority({ state: 'surge', minutes: 10, crowd: 1_000_000 })).toBeLessThan(labelPriority({ state: 'surge', minutes: 9 }));
  });
});

describe('projectToPixels', () => {
  it('doubles pixel distances per zoom level and puts ~900 m at ~70 px on zoom 13', () => {
    const a = at('a', 0, 0, 1);
    const b = at('b', 0.9, 0, 1);
    const z13 = pxBetween(a, b, 13);
    expect(z13).toBeGreaterThan(66);
    expect(z13).toBeLessThan(74);
    expect(pxBetween(a, b, 14)).toBeCloseTo(z13 * 2, 5);
  });
});

describe('pickVisibleLabels — city zoom (< 14)', () => {
  it('suppresses the lower-priority label of two pins closer than the minimum separation', () => {
    const pins = [at('strong', 0, 0, 300), at('weak', 0.4, 0, 190)];
    expect(pxBetween(pins[0], pins[1], 13)).toBeLessThan(CITY_MIN_SEPARATION_PX);
    expect([...pickVisibleLabels(pins, 13)]).toEqual(['strong']);
  });

  it('classifies exactly at the 70 px threshold: just under is suppressed, at or over is shown', () => {
    expect(CITY_MIN_SEPARATION_PX).toBe(70);
    // Экваторт zoom 12-т 1px = 360 / (256 · 2^12)° уртраг — зайг пикселээр нарийн тавина.
    const degPerPx = 360 / (256 * 2 ** 12);
    const pair = (px: number): LabelCandidate[] => [
      { id: 'strong', lat: 0, lng: 0, label: 'ОДОО', priority: 300 },
      { id: 'weak', lat: 0, lng: px * degPerPx, label: '14м', priority: 190 },
    ];
    expect(pickVisibleLabels(pair(69.5), 12)).toEqual(new Set(['strong']));
    expect(pickVisibleLabels(pair(70.5), 12)).toEqual(new Set(['strong', 'weak']));
    expect(pickVisibleLabels(pair(140), 12).size).toBe(2);
    // Эрэмбэ солигдвол дарагдах нь мөн солигдоно.
    const flipped = pair(40).map((c) => ({ ...c, priority: c.id === 'weak' ? 400 : 100 }));
    expect(pickVisibleLabels(flipped, 12)).toEqual(new Set(['weak']));
  });

  it('keeps both labels once the pins are far enough apart', () => {
    const pins = [at('a', 0, 0, 300), at('b', 1.2, 0, 190)];
    expect(pxBetween(pins[0], pins[1], 13)).toBeGreaterThan(CITY_MIN_SEPARATION_PX);
    expect(pickVisibleLabels(pins, 13)).toEqual(new Set(['a', 'b']));
  });

  it('never returns two labels closer than the minimum separation, whatever the cluster', () => {
    const pins: LabelCandidate[] = [];
    for (let i = 0; i < 40; i++) pins.push(at(`p${i}`, (i % 8) * 0.35, Math.floor(i / 8) * 0.35, 100 + ((i * 37) % 200)));
    for (const zoom of [11, 12, 13]) {
      const shown = pins.filter((p) => pickVisibleLabels(pins, zoom).has(p.id));
      for (let i = 0; i < shown.length; i++)
        for (let j = i + 1; j < shown.length; j++) expect(pxBetween(shown[i], shown[j], zoom)).toBeGreaterThanOrEqual(CITY_MIN_SEPARATION_PX);
    }
  });

  it('caps visible labels and keeps the highest priorities', () => {
    // 8 цэг, бүгд бие биеэсээ хол (3 км алхамтай) — зайн шүүлтүүрт өртөхгүй.
    const pins = Array.from({ length: 8 }, (_, i) => at(`p${i}`, i * 3, 0, 100 + i));
    const shown = pickVisibleLabels(pins, 13);
    expect(shown.size).toBe(CITY_MAX_LABELS);
    expect(shown).toEqual(new Set(['p7', 'p6', 'p5', 'p4', 'p3']));
  });

  it('lets a suppressed neighbour not block a third pin (only placed labels reserve space)', () => {
    // a — b — c нэг шугаманд, 0.5 км алхамтай: b нь a-д дарагдана, c нь a-аас 1 км тул харагдана.
    const pins = [at('a', 0, 0, 300), at('b', 0.5, 0, 250), at('c', 1.0, 0, 200)];
    expect(pickVisibleLabels(pins, 13)).toEqual(new Set(['a', 'c']));
  });

  it('is independent of input order and ignores empty labels and idle pins', () => {
    const pins = [at('b', 0.3, 0, 200), at('a', 0, 0, 200), at('blank', 5, 5, 999, ''), at('idle', 8, 8, 0)];
    expect(pickVisibleLabels(pins, 13)).toEqual(new Set(['a']));
    expect(pickVisibleLabels([...pins].reverse(), 13)).toEqual(new Set(['a']));
  });
});

describe('pickVisibleLabels — street zoom (>= 14)', () => {
  it('reveals labels that were suppressed at city zoom', () => {
    const pins = [at('strong', 0, 0, 300), at('weak', 0.4, 0, 190)];
    expect(pickVisibleLabels(pins, 13).size).toBe(1);
    expect(pickVisibleLabels(pins, 14)).toEqual(new Set(['strong', 'weak']));
  });

  it('has no cap', () => {
    const pins = Array.from({ length: 12 }, (_, i) => at(`p${i}`, i * 0.6, 0, 100 + i));
    expect(pickVisibleLabels(pins, 14).size).toBe(12);
    expect(pickVisibleLabels(pins, 13).size).toBeLessThanOrEqual(CITY_MAX_LABELS);
  });

  it('still drops a label whose box would sit on top of a higher-priority one', () => {
    // 60 м зайтай хоёр цэг: zoom 14-т ≈ 9px, zoom 16-д ≈ 37px — хоёуланд нь хайрцаг давхцана.
    const pins = [at('strong', 0, 0, 300), at('weak', 0.06, 0, 190)];
    expect(pickVisibleLabels(pins, 14)).toEqual(new Set(['strong']));
    expect(pickVisibleLabels(pins, 16)).toEqual(new Set(['strong']));
    // zoom 17-д ≈ 75px > хайрцгийн өргөн — хоёул харагдана.
    expect(pxBetween(pins[0], pins[1], 17)).toBeGreaterThan(STREET_BOX_PX.w);
    expect(pickVisibleLabels(pins, 17).size).toBe(2);
  });

  it('allows vertically stacked pins once they clear the label box height', () => {
    const north = (km: number) => [at('a', 0, 0, 300), at('b', 0, km, 200)];
    const near = north(0.15); // zoom 14: ≈ 23px < 34
    const far = north(0.3); // zoom 14: ≈ 47px > 34
    expect(pickVisibleLabels(near, 14).size).toBe(1);
    expect(pickVisibleLabels(far, 14).size).toBe(2);
  });
});
