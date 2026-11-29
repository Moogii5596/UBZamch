import { describe, expect, it } from 'vitest';
import { LANDMARKS, VENUES, distanceMeters, landmarkOfVenue } from '../shared/venues';
import { PEAK_WINDOW_MIN, buildVenuePins, minutesUntil, radarState, radarStatusText, ubClock, ubDay, ubDayLabel, type RadarEvent } from '../shared/venueRadar';

const NOW = Date.parse('2026-11-28T20:00:00+08:00');
const at = (hhmm: string, day = '2026-11-28') => Date.parse(`${day}T${hhmm}:00+08:00`);
let seq = 0;
const ev = (venue: string, lat: number, lng: number, endsAt: number, extra: Partial<RadarEvent> = {}): RadarEvent => ({
  id: `e${++seq}`,
  title: `Эвент ${seq}`,
  venue,
  lat,
  lng,
  startsAt: endsAt - 2 * 3_600_000,
  endsAt,
  crowd: null,
  ...extra,
});

describe('landmarks', () => {
  it('lists each physical venue once and keeps every directory entry reachable', () => {
    expect(LANDMARKS.length).toBeLessThan(VENUES.length);
    for (const v of VENUES) expect(landmarkOfVenue(v.name), v.name).not.toBeNull();
    const ids = new Set(LANDMARKS.map((l) => l.id));
    expect(ids.size).toBe(LANDMARKS.length);
    // Нэг барилгад байрлах байгууллагууд нэг цэг болно, хамгийн их багтаамжаар.
    const drama = landmarkOfVenue('Улсын драмын эрдмийн театр')!;
    expect(landmarkOfVenue('Үндэсний Урлагийн Их Театр')).toBe(drama);
    expect(drama.members).toEqual(['Улсын драмын эрдмийн театр', 'Үндэсний Урлагийн Их Театр']);
    expect(drama.crowd).toBe(600);
    expect(landmarkOfVenue('Улсын филармони')).toBe(landmarkOfVenue('Соёлын төв өргөө'));
    expect(landmarkOfVenue('Соёлын төв өргөө')!.crowd).toBe(1300);
    // Ойролцоо ч өөр барилгууд тусдаа.
    expect(landmarkOfVenue('Хүүхэлдэйн театр')).not.toBe(landmarkOfVenue('Улсын дуурь бүжгийн эрдмийн театр'));
    for (const [i, a] of LANDMARKS.entries()) for (const b of LANDMARKS.slice(i + 1)) expect(distanceMeters(a, b)).toBeGreaterThan(30);
  });

  it('gives every venue a short name and a category', () => {
    for (const v of VENUES) {
      expect(v.shortName.length, v.name).toBeGreaterThan(1);
      expect(v.shortName.length, v.name).toBeLessThanOrEqual(16);
      expect(['arena', 'theatre', 'hall', 'hotel', 'stadium', 'cinema', 'other']).toContain(v.category);
    }
  });
});

describe('radarState thresholds', () => {
  it.each([
    [-26, 'idle'],
    [-11, 'idle'],
    [-10, 'peak'],
    [-1, 'peak'],
    [0, 'peak'],
    [1, 'surge'],
    [35, 'surge'],
    [60, 'surge'],
    [61, 'idle'],
    [600, 'idle'],
    [null, 'idle'],
  ] as const)('%s min → %s', (minutes, state) => {
    expect(radarState(minutes)).toBe(state);
  });

  it('rounds minutes so that "just ended" is 0 and "almost over" is 1', () => {
    expect(minutesUntil(NOW + 12_000, NOW)).toBe(1);
    expect(minutesUntil(NOW, NOW)).toBe(0);
    expect(minutesUntil(NOW - 20_000, NOW)).toBe(0);
    expect(minutesUntil(NOW - 61_000, NOW)).toBe(-1);
    expect(minutesUntil(NOW + 35 * 60_000, NOW)).toBe(35);
    expect(Object.is(minutesUntil(NOW - 1, NOW), -0)).toBe(false);
  });
});

describe('buildVenuePins', () => {
  const pins = buildVenuePins(
    [
      // Бөхийн өргөө: 10 минутын өмнө тарсан + маргааш нэг.
      ev('Монгол бөхийн өргөө', 47.9177, 106.9422, at('19:50')),
      ev('Бөхийн өргөө', 47.9177, 106.9422, at('21:00', '2026-11-29')),
      // UB Palace: 35 минутын дараа тарна.
      ev('UB Palace', 47.9154, 106.8669, at('20:35')),
      // УДЭТ + ҮУИТ (нэг барилга): 3 цагийн дараа, мөн өнөөдөр.
      ev('Улсын драмын эрдмийн театр', 47.9163, 106.9178, at('23:00')),
      ev('ҮУИТ', 47.9163, 106.9178, at('22:30')),
      // Нэр нь лавлахад алга ч Steppe Arena-аас ~60 м.
      ev('Мөсөн ордны хажуугийн талбай', 47.848, 106.7934, at('20:50')),
      // Огт өөр газар — өөрийн цэг; хоёр эвент нэг цэгт.
      ev('Шинэ клуб', 47.9, 106.95, at('20:20'), { crowd: 300 }),
      ev('Шинэ клуб', 47.9001, 106.9501, at('23:30'), { crowd: 450 }),
      // 40 минутын өмнө тарсан — радарт хамаагүй.
      ev('UG Arena', 47.9096, 106.8835, at('19:20')),
      // 11 минутын өмнө тарсан — «тарж байна» цонх (10 мин) өнгөрсөн тул хасагдана.
      ev('Төв цэнгэлдэх хүрээлэн', 47.9013, 106.9162, at('19:49')),
    ],
    NOW,
  );
  const pin = (name: string) => pins.find((p) => p.name === name)!;

  it('drops an event 10+ minutes after it ended', () => {
    expect(PEAK_WINDOW_MIN).toBe(10);
    const late = buildVenuePins([ev('Шинэ клуб', 47.9, 106.95, NOW - 10 * 60_000 - 30_000)], NOW);
    expect(late.filter((p) => !p.official)).toEqual([]);
    const fresh = buildVenuePins([ev('Шинэ клуб', 47.9, 106.95, NOW - 9 * 60_000)], NOW);
    expect(fresh.find((p) => p.name === 'Шинэ клуб')).toMatchObject({ state: 'peak', minutesToEnd: -9 });
  });

  it('returns every official landmark plus custom venues with events', () => {
    expect(pins.filter((p) => p.official)).toHaveLength(LANDMARKS.length);
    expect(pins.filter((p) => !p.official).map((p) => p.name)).toEqual(['Шинэ клуб']);
  });

  it('peak: an event that ended within the last 10 minutes', () => {
    expect(pin('Монгол бөхийн өргөө')).toMatchObject({ state: 'peak', minutesToEnd: -10, registeredCount: 2, todayCount: 1, nextEndAt: at('19:50'), crowd: 2500, official: true });
    expect(radarStatusText(pin('Монгол бөхийн өргөө'), NOW)).toBe('Яг одоо тарж байна');
    // 11 минутын өмнө тарсан эвент идэвхтэй жагсаалтад үлдэхгүй.
    expect(pin('Төв цэнгэлдэх хүрээлэн')).toMatchObject({ state: 'idle', registeredCount: 0, nextEndAt: null });
  });

  it('surge: an event ending within the next 60 minutes', () => {
    expect(pin('UB Palace')).toMatchObject({ state: 'surge', minutesToEnd: 35, registeredCount: 1, todayCount: 1 });
    expect(radarStatusText(pin('UB Palace'), NOW)).toBe('35 мин дараа тарна · 20:35');
  });

  it('idle with events: more than 60 minutes away, counted and merged per building', () => {
    const drama = pin('Улсын драмын эрдмийн театр');
    expect(drama).toMatchObject({ state: 'idle', minutesToEnd: 150, registeredCount: 2, todayCount: 2, nextEndAt: at('22:30') });
    expect(drama.events.map((e) => e.endsAt)).toEqual([at('22:30'), at('23:00')]);
    expect(radarStatusText(drama, NOW)).toBe('Дараагийн тарах цаг: Өнөөдөр 22:30');
  });

  it('idle with no events: a quiet landmark', () => {
    expect(pin('UG Arena')).toMatchObject({ state: 'idle', registeredCount: 0, todayCount: 0, nextEndAt: null, minutesToEnd: null, events: [] });
    expect(radarStatusText(pin('UG Arena'), NOW)).toBe('Ойрын хуваарь бүртгэгдээгүй');
    expect(pin('Тэнгис кино театр')).toMatchObject({ state: 'idle', registeredCount: 0 });
  });

  it('attaches an unlisted name to the nearest official venue within ~150 m', () => {
    expect(pin('AIC Steppe Arena')).toMatchObject({ state: 'surge', minutesToEnd: 50, registeredCount: 1 });
  });

  it('gives an unlisted venue its own pin, grouping its events and taking the largest crowd', () => {
    expect(pin('Шинэ клуб')).toMatchObject({ official: false, state: 'surge', minutesToEnd: 20, registeredCount: 2, crowd: 450, category: 'other' });
  });

  it('sorts active venues first: peak, then surge by soonest exit, then idle', () => {
    expect(pins.slice(0, 4).map((p) => `${p.state}:${p.name}`)).toEqual(['peak:Монгол бөхийн өргөө', 'surge:Шинэ клуб', 'surge:UB Palace', 'surge:AIC Steppe Arena']);
    expect(pins.slice(4).every((p) => p.state === 'idle')).toBe(true);
  });

  it('with no events at all still returns the landmarks, all idle', () => {
    const empty = buildVenuePins([], NOW);
    expect(empty).toHaveLength(LANDMARKS.length);
    expect(empty.every((p) => p.state === 'idle' && p.registeredCount === 0 && p.nextEndAt === null)).toBe(true);
  });
});

describe('Ulaanbaatar-time helpers', () => {
  it('uses the +08:00 calendar regardless of the device time zone', () => {
    expect(ubClock(Date.parse('2026-11-28T13:00:00Z'))).toBe('21:00');
    expect(ubDay(Date.parse('2026-11-28T15:59:00Z'))).toBe(ubDay(NOW)); // 23:59 УБ
    expect(ubDay(Date.parse('2026-11-28T16:00:00Z'))).toBe(ubDay(NOW) + 1); // 00:00 УБ
    expect(ubDayLabel(at('21:00'), NOW)).toBe('Өнөөдөр');
    expect(ubDayLabel(at('19:00', '2026-11-29'), NOW)).toBe('Маргааш');
    expect(ubDayLabel(at('19:00', '2026-12-05'), NOW)).toBe('12/05');
  });

  it('counts an event that runs past midnight as today', () => {
    const pins = buildVenuePins([ev('UB Palace', 47.9154, 106.8669, at('01:30', '2026-11-29'), { startsAt: at('22:00') })], NOW);
    expect(pins.find((p) => p.name === 'UB Palace')).toMatchObject({ todayCount: 1, state: 'idle', minutesToEnd: 330 });
    expect(radarStatusText(pins.find((p) => p.name === 'UB Palace')!, NOW)).toBe('Дараагийн тарах цаг: Маргааш 01:30');
  });
});
