import { describe, expect, it } from 'vitest';
import {
  coordsFromMapUrl,
  durationWithUnit,
  eventDuration,
  isUpcomingPayload,
  mapUpcomingV3,
  parseDuration,
  toUbIso,
} from '../api/_upcoming';

const NOW = Date.parse('2026-11-28T10:00:00+08:00');

/** ticket.mn/v1/upcoming_v3/-ийн бүтцийг дуурайсан хариу. */
const PAYLOAD = {
  events: [
    { id: 3353, name: 'Улсын начин цолны төлөөх барилдаан', slug: 'nachin', duration: 8, duration_by: 'цаг', category: 4 },
    { id: 3369, name: 'АМЬТНЫ ФЕРМ', duration: 2, duration_by: 'цаг', category: 2, category_en: 'Theatre' },
    { id: 3370, name: 'Хоёр газрын аялан тоглолт', duration: 150, duration_by: 'минут', category: 1 },
    { id: 3371, name: 'Уран зургийн үзэсгэлэнгийн нээлт', duration: 2, duration_by: 'цаг', category: 9 },
    { id: 3372, name: 'Аялан тоглолт', duration: 2, duration_by: 'цаг', category: 1 },
    { id: 3373, name: 'Өнгөрсөн тоглолт', duration: 2, duration_by: 'цаг', category: 1 },
    { id: 3374, name: 'Нууц газрын үдэшлэг', category: 1 },
  ],
  eventdates: [
    { id: 14052, event_id: 3353, hall_id: 7, date: '2026-11-28T13:00:00+08:00', is_upcoming: true, palace: 'Монгол бөхийн өргөө', palace_en: 'Wrestling Palace', w3w: 'a.b.c', map_url: 'https://www.google.com/maps/d/embed?mid=1abc' },
    { id: 14060, event_id: 3369, hall_id: 8, date: '2026-11-28T11:00:00Z', palace: 'Улсын драмын эрдмийн театр' },
    // Нэг эвент хоёр өөр газарт — үзвэр бүр өөрийн байршилтай.
    { id: 14070, event_id: 3370, hall_id: 9, date: '2026-11-29 19:00', palace: 'UB Palace' },
    { id: 14071, event_id: 3370, hall_id: 10, date: '2026-11-30 19:00', palace: 'Шинэ танхим', map_url: 'https://www.google.com/maps?q=47.9050,106.9301' },
    // Латин M-тэй бичигдсэн нэр.
    { id: 14080, event_id: 3371, hall_id: 11, date: '2026-11-29 15:00', palace: 'Mонголын Уран зургийн галерей' },
    // Орон нутаг: газрын нэрээр, координатаар.
    { id: 14090, event_id: 3372, hall_id: 12, date: '2026-11-29 18:00', palace: 'Дархан-Уул аймгийн Залуучууд театр' },
    { id: 14091, event_id: 3372, hall_id: 13, date: '2026-11-30 18:00', palace: 'Соёлын ордон', map_url: 'https://www.google.com/maps?q=49.0270,104.0440' },
    { id: 14100, event_id: 3373, hall_id: 9, date: '2026-11-20 19:00', palace: 'UB Palace' },
    { id: 14110, event_id: 3374, hall_id: 99, date: '2026-12-01 21:00' },
    { id: 14120, event_id: 9999, hall_id: 9, date: '2026-12-01 21:00', palace: 'UB Palace' },
    { id: 14121, event_id: 3369, hall_id: 8, date: '2026-12-02', palace: 'УДЭТ' },
    { id: 14122, event_id: 3369, hall_id: 8, date: '2026-12-03 19:00', palace: 'УДЭТ', is_upcoming: false },
  ],
  hall: [
    { id: 7, name: 'Үндсэн танхим' },
    { id: 8, name: 'Их танхим' },
    { id: 9, name: 'Концертын танхим' },
    { id: 99, name: 'Жижиг заал' },
  ],
  categories: [
    { id: 1, name: 'Концерт' },
    { id: 2, name: 'Жүжиг' },
    { id: 4, name: 'Бөхийн барилдаан' },
    { id: 9, name: 'Үзэсгэлэн' },
  ],
  museums: [{ id: 1, name: 'Үндэсний музей', palace: 'UB Palace' }],
  museums_eds: [{ id: 50000, event_id: 1, date: '2026-11-29 10:00', palace: 'UB Palace' }],
};

describe('mapUpcomingV3', () => {
  const result = mapUpcomingV3(PAYLOAD, NOW);
  const byId = Object.fromEntries(result.rows.map((r) => [r.external_id, r]));

  it('recognises the payload shape', () => {
    expect(isUpcomingPayload(PAYLOAD)).toBe(true);
    expect(isUpcomingPayload({ events: [] })).toBe(false);
    expect(isUpcomingPayload([])).toBe(false);
  });

  it('joins events, eventdates and categories into one row per session', () => {
    expect(Object.keys(byId).sort()).toEqual([
      'ticketmn:3353:2026-11-28T13:00+08:00',
      'ticketmn:3369:2026-11-28T19:00+08:00',
      'ticketmn:3370:2026-11-29T19:00+08:00',
      'ticketmn:3370:2026-11-30T19:00+08:00',
      'ticketmn:3371:2026-11-29T15:00+08:00',
      'ticketmn:3374:2026-12-01T21:00+08:00',
    ]);
    expect(byId['ticketmn:3353:2026-11-28T13:00+08:00']).toEqual({
      external_id: 'ticketmn:3353:2026-11-28T13:00+08:00',
      title: 'Улсын начин цолны төлөөх барилдаан',
      venue: 'Монгол бөхийн өргөө',
      lat: 47.9177,
      lng: 106.9422,
      crowd_estimate: 2500,
      starts_at: '2026-11-28T13:00:00+08:00',
      duration_minutes: 480,
      category: 'Бөхийн барилдаан',
      ticket_url: 'https://ticket.mn/event/3353',
      needs_review: false,
      fill_pct: null,
    });
  });

  it('keeps Ulaanbaatar time exact: UTC input, duration and end time', () => {
    const row = byId['ticketmn:3369:2026-11-28T19:00+08:00'];
    expect(row.starts_at).toBe('2026-11-28T19:00:00+08:00'); // 11:00Z
    expect(row.duration_minutes).toBe(120);
    expect(new Date(Date.parse(row.starts_at) + row.duration_minutes * 60_000).toISOString()).toBe('2026-11-28T13:00:00.000Z'); // 21:00 УБ
    expect(row.category).toBe('Жүжиг');
    expect(byId['ticketmn:3370:2026-11-29T19:00+08:00'].duration_minutes).toBe(150);
  });

  it('uses the venue of each eventdate, so one event can be at two places', () => {
    expect(byId['ticketmn:3370:2026-11-29T19:00+08:00']).toMatchObject({ venue: 'UB Palace', lat: 47.9154, lng: 106.8669, needs_review: false });
    expect(byId['ticketmn:3370:2026-11-30T19:00+08:00']).toMatchObject({ venue: 'Шинэ танхим', lat: 47.905, lng: 106.9301, crowd_estimate: null, needs_review: false });
  });

  it('matches a palace written with a Latin M', () => {
    expect(byId['ticketmn:3371:2026-11-29T15:00+08:00']).toMatchObject({ venue: 'Монголын Уран зургийн галерей', lat: 47.9192, lng: 106.9204, crowd_estimate: 250, needs_review: false });
  });

  it('skips events outside Ulaanbaatar by venue name and by coordinates', () => {
    expect(result.stats.outside).toBe(2);
    expect(result.outsideVenues).toEqual(['Дархан-Уул аймгийн Залуучууд театр', 'Соёлын ордон']);
    expect(result.rows.some((r) => r.external_id.startsWith('ticketmn:3372'))).toBe(false);
  });

  it('skips past, orphaned, date-only and not-upcoming sessions, and ignores museums', () => {
    expect(result.stats).toMatchObject({ events: 7, eventdates: 12, past: 1, invalid: 3 });
    expect(result.rows.some((r) => /музей/i.test(r.title))).toBe(false);
  });

  it('flags venues it cannot place and falls back to the hall name', () => {
    expect(byId['ticketmn:3374:2026-12-01T21:00+08:00']).toMatchObject({ venue: 'Жижиг заал', lat: 47.9188, lng: 106.9176, needs_review: true, duration_minutes: 150 });
    expect(result.unmapped).toEqual(['Жижиг заал']);
  });

  it('accepts id-keyed maps instead of arrays', () => {
    const r = mapUpcomingV3(
      {
        events: { '5': { name: 'Map хэлбэр', duration: 90, duration_by: 'мин', category: 'Концерт' } },
        eventdates: { '700': { event_id: 5, hall_id: 1, date: '2026-12-05 20:00', palace: 'UG Arena' } },
        hall: {},
        categories: {},
      },
      NOW,
    );
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]).toMatchObject({ external_id: 'ticketmn:5:2026-12-05T20:00+08:00', venue: 'UG Arena', duration_minutes: 90, category: 'Концерт' });
  });

  it('never filters a known Ulaanbaatar venue because of the title', () => {
    const r = mapUpcomingV3(
      {
        events: [
          { id: 1, name: 'Дархан аварга Б.Бат-Эрдэнийн нэрэмжит барилдаан' },
          { id: 2, name: 'Дархан хотод болох тоглолт' },
          { id: 3, name: 'Булганы бие даасан тоглолт' },
        ],
        eventdates: [
          { id: 10, event_id: 1, date: '2026-12-05 13:00', palace: 'Тодорхойгүй заал' },
          { id: 11, event_id: 2, date: '2026-12-05 19:00', palace: 'Залуучуудын ордон' },
          { id: 12, event_id: 3, date: '2026-12-05 19:00', palace: 'Сүхбаатар дүүргийн соёлын ордон' },
        ],
      },
      NOW,
    );
    expect(r.rows.map((x) => x.title)).toEqual(['Дархан аварга Б.Бат-Эрдэнийн нэрэмжит барилдаан', 'Булганы бие даасан тоглолт']);
    expect(r.stats.outside).toBe(1);
  });
});

describe('time and duration helpers', () => {
  it.each([
    ['2026-11-28T13:00:00', '2026-11-28T13:00:00+08:00'],
    ['2026-11-28 13:00', '2026-11-28T13:00:00+08:00'],
    ['2026.11.28 13:00', '2026-11-28T13:00:00+08:00'],
    ['2026-11-28T05:00:00Z', '2026-11-28T13:00:00+08:00'],
    ['2026-11-28T14:00:00+09:00', '2026-11-28T13:00:00+08:00'],
    ['2026-11-27T18:30:00.000Z', '2026-11-28T02:30:00+08:00'],
  ])('toUbIso(%s) → %s', (input, expected) => {
    expect(toUbIso(input)).toBe(expected);
  });

  it('rejects date-only and junk values', () => {
    expect(toUbIso('2026-11-28')).toBeNull();
    expect(toUbIso('маргааш')).toBeNull();
    expect(toUbIso(null)).toBeNull();
    expect(toUbIso(Date.parse('2026-11-28T05:00:00Z') / 1000)).toBe('2026-11-28T13:00:00+08:00');
  });

  it.each([
    [8, 'цаг', 480],
    [2, 'hour', 120],
    ['1.5', 'Hours', 90],
    [90, 'минут', 90],
    ['45', 'мин', 45],
    [1, 'өдөр', 1440],
  ])('durationWithUnit(%s, %s) → %d', (value, unit, minutes) => {
    expect(durationWithUnit(value, unit)).toBe(minutes);
  });

  it('falls back sensibly when the unit is missing, unknown or impossible', () => {
    expect(eventDuration({ duration: 30, duration_by: 'цаг' }, 'Концерт')).toBe(150); // 30 цаг боломжгүй → default
    expect(eventDuration({ duration: 3, duration_by: 1 }, 'Концерт')).toBe(180); // үл мэдэгдэх нэгж → ≤24 бол цаг
    expect(eventDuration({ duration: 100 }, 'Концерт')).toBe(100);
    expect(eventDuration({ duration: '1 цаг 30 минут' }, 'Концерт')).toBe(90);
    expect(eventDuration({}, 'Бөхийн барилдаан')).toBe(240);
    expect(parseDuration('2ц 30м')).toBe(150);
    expect(parseDuration('5 мин')).toBeNull();
  });

  it('reads coordinates from common Google Maps URL forms', () => {
    expect(coordsFromMapUrl('https://www.google.com/maps?q=47.9177,106.9422')).toEqual({ lat: 47.9177, lng: 106.9422 });
    expect(coordsFromMapUrl('https://www.google.com/maps/d/embed?mid=1&amp;ll=47.9215%2C106.9255&z=17')).toEqual({ lat: 47.9215, lng: 106.9255 });
    expect(coordsFromMapUrl('https://www.google.com/maps/place/x/@47.9096,106.8835,17z')).toEqual({ lat: 47.9096, lng: 106.8835 });
    expect(coordsFromMapUrl('https://www.google.com/maps/embed?pb=!1m18!2d106.9057!3d47.9184!2m3')).toEqual({ lat: 47.9184, lng: 106.9057 });
    expect(coordsFromMapUrl('https://www.google.com/maps/d/embed?mid=1abc')).toBeNull();
    expect(coordsFromMapUrl(null)).toBeNull();
  });
});

describe('overseas venues and newly added UB venues', () => {
  const payload = {
    events: [
      { id: 1, name: 'Япон соёлын өдөрлөг', duration: 3, duration_by: 'цаг' },
      { id: 2, name: 'Солонгос хамтлагийн тоглолт Улаанбаатарт', duration: 2, duration_by: 'цаг' },
      { id: 3, name: 'Asia tour', duration: 2, duration_by: 'цаг' },
      { id: 4, name: 'Циркийн шинэ жилийн шоу', duration: 2, duration_by: 'цаг' },
      { id: 5, name: 'Киноны нээлт', duration: 2, duration_by: 'цаг' },
      { id: 6, name: 'Tokyo night', duration: 2, duration_by: 'цаг' },
    ],
    eventdates: [
      { id: 10, event_id: 1, date: '2026-12-05 12:00', palace: 'Тусгаар тогтнолын ордон' },
      { id: 11, event_id: 2, date: '2026-12-05 19:00', palace: 'Тодорхойгүй шинэ заал' },
      { id: 12, event_id: 3, date: '2026-12-06 19:00', palace: 'SINGAPORE' },
      { id: 13, event_id: 3, date: '2026-12-07 19:00', palace: 'Tokyo-Japan' },
      { id: 14, event_id: 3, date: '2026-12-08 19:00', palace: 'HONGKONG-MACAO' },
      { id: 15, event_id: 3, date: '2026-12-09 19:00', palace: 'HONGKONG', palace_en: 'Hong Kong' },
      { id: 16, event_id: 4, date: '2026-12-10 18:00', palace: 'ASA Arena' },
      { id: 17, event_id: 5, date: '2026-12-10 20:00', palace: 'Тэнгис кино театр' },
      { id: 18, event_id: 6, date: '2026-12-11 22:00', palace: 'Сөүлийн гудамж, Tokyo паб' },
    ],
  };
  const result = mapUpcomingV3(payload, NOW);
  const venueOf = (eventId: number) => result.rows.filter((r) => r.external_id.startsWith(`ticketmn:${eventId}:`)).map((r) => r.venue);

  it('skips sessions whose venue is overseas', () => {
    expect(result.stats.outside).toBe(4);
    expect(result.outsideVenues).toEqual(['SINGAPORE', 'Tokyo-Japan', 'HONGKONG-MACAO', 'HONGKONG']);
    expect(venueOf(3)).toEqual([]);
  });

  it('keeps Ulaanbaatar events whose title mentions Japan or Korea', () => {
    expect(venueOf(1)).toEqual(['Тусгаар тогтнолын ордон']);
    expect(venueOf(2)).toEqual(['Тодорхойгүй шинэ заал']);
    expect(result.unmapped).toContain('Тодорхойгүй шинэ заал');
  });

  it('keeps a UB venue on Seoul Street even though it names foreign cities', () => {
    expect(venueOf(6)).toEqual(['Сөүлийн гудамж, Tokyo паб']);
  });

  it('places ASA Arena and Tengis cinema', () => {
    const asa = result.rows.find((r) => r.external_id.startsWith('ticketmn:4:'))!;
    expect(asa).toMatchObject({ venue: 'Улсын цирк', lat: 47.9125, lng: 106.9114, crowd_estimate: 1500, needs_review: false });
    const tengis = result.rows.find((r) => r.external_id.startsWith('ticketmn:5:'))!;
    expect(tengis).toMatchObject({ venue: 'Тэнгис кино театр', lat: 47.9244, lng: 106.906, crowd_estimate: 400, needs_review: false });
  });
});

describe('seat information carried by upcoming_v3 itself', () => {
  const payload = {
    events: [
      { id: 1, name: 'Суудлын тоотой', duration: 2, duration_by: 'цаг', seatmap_type: 'seatmap' },
      { id: 2, name: 'Зураглалгүй', duration: 2, duration_by: 'цаг' },
      { id: 3, name: 'Танхимын багтаамжтай', duration: 2, duration_by: 'цаг' },
    ],
    eventdates: [
      { id: 10, event_id: 1, hall_id: 1, date: '2026-11-28 19:00', palace: 'UB Palace', total_seats: 2000, available_seats: 500 },
      { id: 11, event_id: 2, hall_id: 1, date: '2026-11-28 20:00', palace: 'UG Arena', seatmap_type: 'no_seatmap' },
      { id: 12, event_id: 3, hall_id: 2, date: '2026-11-28 21:00', palace: 'Шинэ заал', map_url: 'https://www.google.com/maps?q=47.9050,106.9301' },
    ],
    hall: [{ id: 1, name: 'Их танхим' }, { id: 2, name: 'Жижиг', capacity: 350 }],
  };
  const result = mapUpcomingV3(payload, NOW);
  const row = (id: number) => result.rows.find((r) => r.external_id.startsWith(`ticketmn:${id}:`))!;
  const session = (id: number) => result.sessions.find((x) => x.externalId.startsWith(`ticketmn:${id}:`))!;

  it('uses inline seat totals when the payload already has them', () => {
    expect(row(1)).toMatchObject({ fill_pct: 75, crowd_estimate: 1500 });
  });

  it('keeps the venue default for mapless sessions and marks them', () => {
    expect(row(2)).toMatchObject({ fill_pct: null, crowd_estimate: 3000 });
    expect(session(2)).toMatchObject({ eventdateId: '11', mapless: true, capacity: 3000 });
    expect(session(1).mapless).toBe(false);
  });

  it('falls back to the hall capacity for venues outside the directory', () => {
    expect(row(3)).toMatchObject({ fill_pct: null, crowd_estimate: 350 });
    expect(session(3)).toMatchObject({ eventdateId: '12', capacity: 350, startMs: Date.parse('2026-11-28T21:00:00+08:00'), endMs: Date.parse('2026-11-28T23:00:00+08:00') });
  });
});
