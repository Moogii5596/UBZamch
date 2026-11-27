import { describe, expect, it } from 'vitest';
import {
  buildEventRows,
  extractDateTimes,
  extractEventIds,
  extractMapCoords,
  parseDuration,
  parseEventPage,
} from '../api/_ticketmn';
import { matchVenue } from '../api/_venues';

// ticket.mn/event/3353 хуудасны бүтцийг дуурайсан fixture.
const EVENT_3353 = `<!doctype html><html lang="mn"><head>
<title>Улсын начин цолны төлөөх барилдаан | Ticket.mn</title>
<meta property="og:title" content="Улсын начин цолны төлөөх барилдаан" />
<script>window.__data = { sold: "2025.01.01 10:00" };</script>
</head><body>
<header><a href="/event/3301">Өөр эвент</a></header>
<main>
  <h1 class="event-title">Улсын начин цолны төлөөх барилдаан</h1>
  <ul class="event-info">
    <li><span class="label">Хаана:</span> <span class="value">Монгол бөхийн өргөө</span></li>
    <li><span class="label">Хэзээ:</span> <span class="value">2026.11.28 13:00</span></li>
    <li><span class="label">Үргэлжлэх хугацаа:</span> <span class="value">8 Цаг</span></li>
    <li><span class="label">Үзвэрийн төрөл:</span> <span class="value">Бөхийн барилдаан</span></li>
    <li><span class="label">Насны ангилал:</span> <span class="value">6+</span></li>
  </ul>
  <section class="sessions">
    <h3>Өдөр, цагаа сонгоно уу</h3>
    <button class="slot"><span>2026.11.28</span><span>13:00</span></button>
    <button class="slot"><span>2026.11.29</span><span>13:00</span></button>
  </section>
  <p>Тасалбар борлуулалт 2026.11.01 10:00 цагаас эхэлнэ.</p>
</main></body></html>`;

describe('parseDuration', () => {
  it.each([
    ['8 Цаг', 480],
    ['2 цаг', 120],
    ['1 цаг 30 минут', 90],
    ['2ц 30м', 150],
    ['90 минут', 90],
    ['120 мин', 120],
    ['1.5 цаг', 90],
    ['2 hours', 120],
  ])('%s → %d', (raw, minutes) => {
    expect(parseDuration(raw)).toBe(minutes);
  });

  it('returns null for missing or nonsense input', () => {
    expect(parseDuration(null)).toBeNull();
    expect(parseDuration('тодорхойгүй')).toBeNull();
    expect(parseDuration('5 мин')).toBeNull();
  });
});

describe('extractDateTimes', () => {
  it('reads YYYY.MM.DD HH:mm as Ulaanbaatar time (+08:00)', () => {
    expect(extractDateTimes('2026.11.28 13:00')).toEqual(['2026-11-28T13:00:00+08:00']);
    // 13:00 UB = 05:00 UTC
    expect(new Date('2026-11-28T13:00:00+08:00').toISOString()).toBe('2026-11-28T05:00:00.000Z');
  });

  it('handles date and time split across elements, single-digit parts and duplicates', () => {
    expect(extractDateTimes('2026.12.5\n9:30\n2026.12.5 9:30\n2026-12-31 23:59')).toEqual([
      '2026-12-05T09:30:00+08:00',
      '2026-12-31T23:59:00+08:00',
    ]);
  });

  it('ignores impossible values', () => {
    expect(extractDateTimes('2026.13.40 25:99')).toEqual([]);
  });
});

describe('parseEventPage (event 3353 fixture)', () => {
  const page = parseEventPage(EVENT_3353);

  it('extracts the labelled fields', () => {
    expect(page.title).toBe('Улсын начин цолны төлөөх барилдаан');
    expect(page.venue).toBe('Монгол бөхийн өргөө');
    expect(page.rawType).toBe('Бөхийн барилдаан');
    expect(page.category).toBe('Бөхийн барилдаан');
    expect(page.durationMinutes).toBe(480);
    expect(page.durationSource).toBe('page');
  });

  it('collects every showtime slot but not unrelated dates', () => {
    expect(page.startTimes).toEqual(['2026-11-28T13:00:00+08:00', '2026-11-29T13:00:00+08:00']);
  });

  it('builds one row per session with correct end time and venue mapping', () => {
    const now = new Date('2026-11-27T12:00:00+08:00').getTime();
    const rows = buildEventRows('3353', page, now);
    expect(rows).toHaveLength(2);
    const [first] = rows;
    expect(first.external_id).toBe('ticketmn:3353:2026-11-28T13:00+08:00');
    expect(first.lat).toBe(47.9177);
    expect(first.lng).toBe(106.9422);
    expect(first.crowd_estimate).toBe(2500);
    expect(first.needs_review).toBe(false);
    expect(first.ticket_url).toBe('https://ticket.mn/event/3353');
    const endsAt = new Date(new Date(first.starts_at).getTime() + first.duration_minutes * 60_000);
    // 13:00 + 8 цаг = 21:00 УБ = 13:00 UTC
    expect(endsAt.toISOString()).toBe('2026-11-28T13:00:00.000Z');
  });

  it('skips sessions that have already ended', () => {
    const now = new Date('2026-11-28T21:30:00+08:00').getTime();
    const rows = buildEventRows('3353', page, now);
    expect(rows.map((r) => r.external_id)).toEqual(['ticketmn:3353:2026-11-29T13:00+08:00']);
  });
});

describe('fallbacks', () => {
  it('uses category default duration and og:title when the page omits them', () => {
    const html = `<head><meta content="Хурд хамтлаг — Live | ticket.mn" property="og:title"></head>
      <div>Хаана</div><div>UB Palace</div><div>Хэзээ</div><div>2026.12.10 19:00</div>
      <div>Үзвэрийн төрөл</div><div>Концерт</div>`;
    const page = parseEventPage(html);
    expect(page.title).toBe('Хурд хамтлаг — Live');
    expect(page.venue).toBe('UB Palace');
    expect(page.durationMinutes).toBe(150);
    expect(page.durationSource).toBe('default');
    expect(page.startTimes).toEqual(['2026-12-10T19:00:00+08:00']);
  });

  it('flags unknown venues and falls back to the city centre', () => {
    const html = `<h1>Нууц үдэшлэг</h1><p>Хаана: Хэн ч мэдэхгүй зоорь</p><p>Хэзээ: 2026.12.10 22:00</p>`;
    const rows = buildEventRows('77', parseEventPage(html), 0);
    expect(rows[0].needs_review).toBe(true);
    expect([rows[0].lat, rows[0].lng]).toEqual([47.9188, 106.9176]);
    expect(rows[0].crowd_estimate).toBeNull();
  });

  it('uses Google Maps embed coordinates for unknown venues', () => {
    const html = `<h1>Шинэ газар</h1><p>Хаана: Шинэ танхим</p><p>Хэзээ: 2026.12.10 18:00</p>
      <iframe src="https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d2673.9!2d106.9057!3d47.9184!2m3"></iframe>`;
    const rows = buildEventRows('78', parseEventPage(html), 0);
    expect(rows[0].needs_review).toBe(false);
    expect([rows[0].lat, rows[0].lng]).toEqual([47.9184, 106.9057]);
  });
});

describe('helpers', () => {
  it('extractEventIds returns unique ids in order, capped', () => {
    const html = '<a href="/event/3353">a</a><a href="https://ticket.mn/event/3301?x=1">b</a><a href="/event/3353">c</a>';
    expect(extractEventIds(html)).toEqual(['3353', '3301']);
    expect(extractEventIds(html, 1)).toEqual(['3353']);
  });

  it('extractMapCoords understands q= and @ forms and rejects non-UB points', () => {
    expect(extractMapCoords('<a href="https://www.google.com/maps?q=47.9177,106.9422">x</a>')).toEqual({ lat: 47.9177, lng: 106.9422 });
    expect(extractMapCoords('<a href="https://www.google.com/maps/place/x/@47.9096,106.8835,17z">x</a>')).toEqual({ lat: 47.9096, lng: 106.8835 });
    expect(extractMapCoords('<a href="https://www.google.com/maps?q=40.7,-74.0">x</a>')).toBeNull();
  });

  it('matchVenue is case-insensitive and prefers the longest alias', () => {
    expect(matchVenue('МОНГОЛ БӨХИЙН ӨРГӨӨ')?.name).toBe('Монгол бөхийн өргөө');
    expect(matchVenue('Улсын драмын эрдмийн театр, их танхим')?.name).toBe('Улсын драмын эрдмийн театр');
    expect(matchVenue('AIC Steppe Arena')?.crowd).toBe(2600);
    expect(matchVenue('«Шангри-Ла» зочид буудал')?.name).toBe('Шангри-Ла');
    expect(matchVenue('Хаа нэгтээ')).toBeNull();
  });
});
