import { describe, expect, it } from 'vitest';
import {
  applyVenueHint,
  buildHighSignalList,
  buildRefTemplates,
  buildVenueAttempts,
  extractRtkStrings,
  cyrillicEither,
  extractCodeSnippets,
  extractDataUrls,
  findEventItems,
  homeDataStrings,
  objectEntries,
  palaceContextSnippets,
  findVenueRef,
  formatVenueSourceDiagnostic,
  indexSourceSections,
  venueSourceSections,
  venueObjectHint,
  formatVenueProbeDiagnostic,
  joinUrl,
  buildDetailTemplates,
  buildSecondaryTemplates,
  collectVenueHints,
  durationWithUnit,
  extractChunkRefs,
  firstVenueHint,
  hasVenue,
  rankChunks,
  sessionIds,
  templateUrl,
  buildListCandidates,
  collectStarts,
  extractApiPaths,
  extractBaseUrls,
  extractSitemapEventIds,
  isAssetHost,
  isTicketHost,
  withFallbackBases,
  findEventArray,
  findEventObject,
  formatApiDiagnostic,
  mapJsonEvent,
  resolveVenue,
  venueSchemaSnippet,
  walkForVenue,
  resolveVar,
  toUbIso,
} from '../api/_ticketapi';

// Minify хийсэн index-*.js-ийг дуурайв: Fe/Vn/Ye хувьсагч + RTK Query маягийн baseUrl.
const INDEX_JS = `const Fe="https://tapi0.ticket.mn/",Vn="https://tapi1.ticket.mn/",Ye=\`https://ticket.mn/api/\`,zz="https://cdn.example.com/";
const a=q({baseUrl:\`\${Fe}\`}),b=q({baseUrl:\`\${Fe}v1\`}),c=q({baseUrl:\`\${Vn}\`}),d=q({baseUrl:\`\${Ye}\`}),e=q({baseUrl:\`\${Unknown}x\`});
const ep={list:()=>"/event/",one:t=>\`/event/\${t}/\`,dates:t=>\`/event/date/\${t}/\`,ce:()=>"/v1/ub_event/",login:()=>"/auth/login/",order:()=>"/order/list/"};`;
const HOME_JS = `const h={feat:()=>"/home/featured/",ban:()=>"/banner/list/?page=1",cat:()=>"/category/",pay:()=>"/payment/qpay/",img:"/assets/home-event.png",route:"/event/:id"};el.addEventListener("click",x)`;

describe('bundle → base URLs and endpoints', () => {
  it('resolves minified variables to literal URLs', () => {
    expect(resolveVar(INDEX_JS, 'Fe')).toBe('https://tapi0.ticket.mn/');
    expect(resolveVar(INDEX_JS, 'Ye')).toBe('https://ticket.mn/api/');
    expect(resolveVar(INDEX_JS, 'Nope')).toBeNull();
  });

  it('extracts baseUrl values on ticket.mn hosts only', () => {
    expect(extractBaseUrls(INDEX_JS)).toEqual([
      'https://tapi0.ticket.mn',
      'https://tapi0.ticket.mn/v1',
      'https://tapi1.ticket.mn',
      'https://ticket.mn/api',
    ]);
  });

  it('extracts API paths, marks dynamic ones, and never includes private endpoints or assets', () => {
    const paths = extractApiPaths(`${INDEX_JS}\n${HOME_JS}`);
    const flat = paths.map((p) => `${p.path}${p.dynamic ? '*' : ''}`);
    expect(flat).toEqual(
      expect.arrayContaining(['/event/', '/event/*', '/event/date/*', '/v1/ub_event/', '/home/featured/', '/banner/list/', '/category/']),
    );
    const joined = flat.join(' ');
    expect(joined).not.toMatch(/login|order|payment|qpay|\.png|:id/);
  });

  it('ranks list candidates with event endpoints first and builds detail templates', () => {
    const bases = extractBaseUrls(INDEX_JS);
    const paths = extractApiPaths(`${INDEX_JS}\n${HOME_JS}`);
    const list = buildListCandidates(bases, paths, 6);
    expect(list).toHaveLength(6);
    expect(list[0]).toMatch(/tapi\d\.ticket\.mn\/(?:v1\/)?event\/$/);
    expect(list.join(' ')).not.toMatch(/login|order/);
    expect(buildDetailTemplates(bases, paths)).toContain('https://tapi0.ticket.mn/event/');
  });
});

describe('toUbIso', () => {
  it.each([
    ['2026-11-28T13:00:00', '2026-11-28T13:00:00+08:00'],
    ['2026-11-28 13:00', '2026-11-28T13:00:00+08:00'],
    ['2026.11.28 13:00', '2026-11-28T13:00:00+08:00'],
    ['2026-11-28T05:00:00Z', '2026-11-28T13:00:00+08:00'],
    ['2026-11-28T05:00:00.000Z', '2026-11-28T13:00:00+08:00'],
    ['2026-11-28T14:00:00+09:00', '2026-11-28T13:00:00+08:00'],
    ['2026-11-28T20:00:00+0800', '2026-11-28T20:00:00+08:00'],
    ['2026-11-27T18:30:00Z', '2026-11-28T02:30:00+08:00'],
  ])('%s → %s', (input, expected) => {
    expect(toUbIso(input)).toBe(expected);
  });

  it('handles epoch seconds / milliseconds and rejects date-only or junk', () => {
    const ms = Date.parse('2026-11-28T05:00:00Z');
    expect(toUbIso(ms)).toBe('2026-11-28T13:00:00+08:00');
    expect(toUbIso(ms / 1000)).toBe('2026-11-28T13:00:00+08:00');
    expect(toUbIso('2026-11-28')).toBeNull();
    expect(toUbIso('маргааш')).toBeNull();
    expect(toUbIso(null)).toBeNull();
  });
});

describe('findEventArray / findEventObject', () => {
  const ev = { id: 1, title: 'A' };
  it('finds arrays at the top level and under common wrappers', () => {
    expect(findEventArray([ev])).toEqual([ev]);
    expect(findEventArray({ count: 1, next: null, results: [ev] })).toEqual([ev]);
    expect(findEventArray({ success: true, data: { events: [ev], total: 1 } })).toEqual([ev]);
    expect(findEventArray({ data: [{ category: 'x', items: [ev] }] })).toEqual([ev]);
    expect(findEventArray({ message: 'ok', data: [1, 2, 3] })).toBeNull();
  });
  it('finds a single event object', () => {
    expect(findEventObject(ev)).toEqual(ev);
    expect(findEventObject({ data: ev })).toEqual(ev);
    expect(findEventObject({ detail: 'Not found.' })).toBeNull();
  });
});

describe('mapJsonEvent', () => {
  const NOW = Date.parse('2026-11-27T12:00:00+08:00');

  it('maps a Django-REST style event with nested venue and sessions', () => {
    const item = {
      id: 3353,
      name: 'Улсын начин цолны төлөөх барилдаан',
      place: { id: 7, name: 'Монгол бөхийн өргөө' },
      event_type: { name: 'Бөхийн барилдаан' },
      duration: '8 Цаг',
      eventdates: [
        { id: 1, start_date: '2026-11-28T13:00:00+08:00' },
        { id: 2, date: '2026-11-29', time: '13:00' },
        { id: 3, start_date: '2026-11-20T13:00:00+08:00' },
      ],
    };
    const { rows, reason } = mapJsonEvent(item, NOW);
    expect(reason).toBeNull();
    expect(rows.map((r) => r.external_id)).toEqual([
      'ticketmn:3353:2026-11-28T13:00+08:00',
      'ticketmn:3353:2026-11-29T13:00+08:00',
    ]);
    expect(rows[0]).toMatchObject({
      title: 'Улсын начин цолны төлөөх барилдаан',
      venue: 'Монгол бөхийн өргөө',
      lat: 47.9177,
      lng: 106.9422,
      crowd_estimate: 2500,
      duration_minutes: 480,
      category: 'Бөхийн барилдаан',
      ticket_url: 'https://ticket.mn/event/3353',
      needs_review: false,
    });
    const endsAt = new Date(Date.parse(rows[0].starts_at) + rows[0].duration_minutes * 60_000);
    expect(endsAt.toISOString()).toBe('2026-11-28T13:00:00.000Z'); // 21:00 УБ
  });

  it('uses JSON coordinates for unknown venues and derives duration from end time', () => {
    const { rows } = mapJsonEvent(
      { event_id: 'abc', title: 'Шинэ танхимын нээлт', venue: 'Шинэ танхим', latitude: '47.9050', longitude: 106.9301, starts_at: '2026-12-01T11:00:00Z', ends_at: '2026-12-01T13:30:00Z' },
      NOW,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ lat: 47.905, lng: 106.9301, needs_review: false, crowd_estimate: null, duration_minutes: 150, starts_at: '2026-12-01T19:00:00+08:00' });
  });

  it('falls back to category defaults and flags unmapped venues', () => {
    const { rows } = mapJsonEvent({ id: 9, title: 'Хурд — Live концерт', location: 'Нууц зоорь', date: '2026-12-10 19:00', length: 2 }, NOW);
    expect(rows[0]).toMatchObject({ duration_minutes: 120, category: 'Концерт', needs_review: true, lat: 47.9188, lng: 106.9176 });
    const noDur = mapJsonEvent({ id: 10, title: 'Хурд — Live концерт', hall: 'UB Palace', start: 1796900400 }, NOW);
    expect(noDur.rows[0].duration_minutes).toBe(150);
    expect(noDur.rows[0].venue).toBe('UB Palace');
  });

  it('reports why nothing was produced', () => {
    expect(mapJsonEvent({ title: 'x' }, NOW).reason).toBe('no-id');
    expect(mapJsonEvent({ id: 1 }, NOW).reason).toBe('no-title');
    expect(mapJsonEvent({ id: 1, title: 'x', date: '2026-12-01' }, NOW)).toMatchObject({ reason: 'no-dates', id: '1' });
    expect(mapJsonEvent({ id: 1, title: 'x', date: '2026-01-01 10:00' }, NOW).reason).toBe('past');
  });

  it('collectStarts de-duplicates across fields', () => {
    expect(collectStarts({ start_date: '2026-12-01 10:00', dates: ['2026-12-01T10:00:00+08:00', '2026-12-02T02:00:00Z'] })).toEqual([
      '2026-12-01T10:00:00+08:00',
      '2026-12-02T10:00:00+08:00',
    ]);
  });
});

describe('formatApiDiagnostic', () => {
  it('lists bases, paths and probes within the limit', () => {
    const text = formatApiDiagnostic({
      bases: ['https://tapi0.ticket.mn'],
      paths: [{ path: '/event/', dynamic: false }, { path: '/event/', dynamic: true }],
      scripts: ['index-a.js(200)'],
      sitemap: 'HTTP 404',
      probes: [
        { url: 'https://tapi0.ticket.mn/event/', status: 200, keys: ['count', 'results'], items: 2, rows: 0, reasons: 'no-dates:2', sample: '{"id":1,"name":"A"}' },
        { url: 'https://tapi0.ticket.mn/home/', status: 404 },
      ],
    });
    expect(text).toContain('baseUrl: tapi0.ticket.mn');
    expect(text).toContain('/event/ ; /event/${…}');
    expect(text).toContain('GET tapi0.ticket.mn/event/ → 200 keys:[count,results] items:2 rows:0 (no-dates:2)');
    expect(text).toContain('first: {"id":1,"name":"A"}');
    expect(text).toContain('→ 404');
    const big = formatApiDiagnostic({ bases: [], paths: [], scripts: [], sitemap: '', probes: Array.from({ length: 80 }, (_, i) => ({ url: `https://tapi0.ticket.mn/${'x'.repeat(60)}${i}`, status: 200, sample: 'y'.repeat(700) })) });
    expect(big.length).toBeLessThanOrEqual(2500);
  });
});

describe('hosts, fallbacks and sitemap', () => {
  it('allows scripts from ticket.mn and its germedia.uk CDN, but API calls only on ticket.mn', () => {
    const cdn = 'https://cdna.germedia.uk/front_v3/abc/assets/index-D1.js';
    expect(isAssetHost(cdn)).toBe(true);
    expect(isAssetHost('https://ticket.mn/assets/index.js')).toBe(true);
    expect(isAssetHost('https://www.googletagmanager.com/gtag/js')).toBe(false);
    expect(isAssetHost('https://evilgermedia.uk/x.js')).toBe(false);
    expect(isTicketHost(cdn)).toBe(false);
    expect(isTicketHost('https://tapi0.ticket.mn/v1/')).toBe(true);
    expect(isTicketHost('https://ticket.mn.evil.com/')).toBe(false);
  });

  it('always includes the tapi0 fallback bases without duplicates', () => {
    expect(withFallbackBases([])).toEqual(['https://tapi0.ticket.mn', 'https://tapi0.ticket.mn/v1']);
    expect(withFallbackBases(['https://tapi0.ticket.mn', 'https://tapi1.ticket.mn'])).toEqual([
      'https://tapi0.ticket.mn',
      'https://tapi1.ticket.mn',
      'https://tapi0.ticket.mn/v1',
    ]);
  });

  it('reads event IDs from a sitemap with malformed https://https:// URLs, newest first', () => {
    const xml = `<urlset>
      <url><loc>https://https://www.ticket.mn/event/12</loc></url>
      <url><loc>https://https://www.ticket.mn/event/3353</loc></url>
      <url><loc>https://www.ticket.mn/event/987</loc></url>
      <url><loc>https://https://www.ticket.mn/event/3360/</loc></url>
      <url><loc>https://https://www.ticket.mn/event/3353</loc></url>
      <url><loc>https://https://www.ticket.mn/about</loc></url>
    </urlset>`;
    expect(extractSitemapEventIds(xml)).toEqual(['3360', '3353', '987', '12']);
    expect(extractSitemapEventIds(xml, 2)).toEqual(['3360', '3353']);
    expect(extractSitemapEventIds('<urlset></urlset>')).toEqual([]);
  });
});

describe('venue resolution across nested shapes', () => {
  it('finds the venue inside sessions and nested hall/location objects', () => {
    const v = resolveVenue({
      id: 3369,
      name: 'АМЬТНЫ ФЕРМ',
      eventdates: [{ id: 1, start_date: '2026-11-28T19:00:00+08:00', hall: { id: 4, title: 'Их танхим', location: { name: 'Улсын драмын эрдмийн театр' } } }],
    });
    expect(v.known?.name).toBe('Улсын драмын эрдмийн театр');
    expect(v.name).toBe('Улсын драмын эрдмийн театр');
  });

  it('reads coordinates from nested objects, coordinate pairs and Google Maps URLs', () => {
    expect(resolveVenue({ id: 1, title: 'x', venue: { name: 'Шинэ танхим', geo: { latitude: 47.905, longitude: 106.93 } } }).coords).toEqual({ lat: 47.905, lng: 106.93 });
    expect(resolveVenue({ id: 1, title: 'x', map_point: '106.9301, 47.9050' }).coords).toEqual({ lat: 47.905, lng: 106.9301 });
    expect(resolveVenue({ id: 1, title: 'x', coordinates: [47.9177, 106.9422] }).coords).toEqual({ lat: 47.9177, lng: 106.9422 });
    expect(
      resolveVenue({ id: 1, title: 'x', map: '<iframe src="https://www.google.com/maps/embed?pb=!1m18!2d106.9057!3d47.9184!2m3"></iframe>' }).coords,
    ).toEqual({ lat: 47.9184, lng: 106.9057 });
    expect(resolveVenue({ id: 1, title: 'x', location: { lat: 40.7, lng: -74 } }).coords).toBeNull();
  });

  it('falls back to a "Хаана:" label or a specific venue name in the description', () => {
    expect(resolveVenue({ id: 1, title: 'x', description: '<p>Хэзээ: 2026.12.01</p><p>Хаана: UB Palace, 2 давхар</p>' + 'я'.repeat(120) }).known?.name).toBe('UB Palace');
    const fromText = resolveVenue({ id: 2, title: 'y', body: `<div>${'Тайлбар '.repeat(20)} Тоглолт Соёлын төв өргөөнд болно.</div>` });
    expect(fromText.known?.name).toBe('Соёлын төв өргөө');
  });

  it('does not match short generic aliases in free text', () => {
    const v = resolveVenue({ id: 3, title: 'Циркийн шоу', description: `${'Гайхалтай цирк үзээрэй. '.repeat(8)}` });
    expect(v.known).toBeNull();
  });

  it('keeps an unknown venue name and ignores non-venue strings', () => {
    const v = resolveVenue({ id: 4, title: 'z', place_name: 'Нууц зоорь', placeholder: 'Хайх...', website_url: 'https://x.mn', location_id: 12 });
    expect(v.known).toBeNull();
    expect(v.name).toBe('Нууц зоорь');
    expect(walkForVenue({ address: '<b>html</b>', hall: 77 }).venueStrings).toEqual([]);
  });

  it('mapJsonEvent uses the nested venue and stops flagging the row', () => {
    const { rows } = mapJsonEvent(
      { id: 3369, name: 'АМЬТНЫ ФЕРМ', eventdates: [{ start_date: '2026-11-28T19:00:00+08:00', hall: { name: 'УДЭТ' } }] },
      Date.parse('2026-11-27T12:00:00+08:00'),
    );
    expect(rows[0]).toMatchObject({ venue: 'Улсын драмын эрдмийн театр', lat: 47.9163, lng: 106.9178, crowd_estimate: 600, needs_review: false });
  });
});

describe('venueSchemaSnippet', () => {
  it('shows keys and location-related values compactly, hiding HTML', () => {
    const text = venueSchemaSnippet({
      id: 3369,
      name: 'АМЬТНЫ ФЕРМ',
      description: '<p>урт HTML</p>',
      hall_id: 12,
      org: { id: 3, name: 'Тоглолт ХХК' },
      address: '<div>html</div>',
      eventdates: [{ id: 9, start_date: '2026-11-28T19:00:00+08:00', hall: 12, price: [1, 2, 3] }],
    });
    expect(text).toContain('id=3369');
    expect(text).toContain('keys: id,name,description,hall_id,org,address,eventdates');
    expect(text).toContain('"hall_id":12');
    expect(text).toContain('"org":{"id":3,"name":"Тоглолт ХХК"}');
    expect(text).toContain('"address":"(HTML)"');
    expect(text).toContain('eventdates[0]: {"id":9,"start_date":"2026-11-28T19:00:00+08:00","hall":12,"price":"[3]"}');
    expect(venueSchemaSnippet({ id: 1, name: 'x', blob: 'y'.repeat(5000), location: 'z'.repeat(3000) }).length).toBeLessThanOrEqual(800);
  });
});

describe('lazy chunks and secondary venue endpoints', () => {
  const INDEX_URL = 'https://cdna.germedia.uk/front_v3/abc/assets/index-D1.js';

  it('resolves dynamic-import and mapDeps chunk references against the CDN', () => {
    const js = 'const r=()=>import("./event-route-Zx9.js");__vite__mapDeps=["assets/home-route-1.js","assets/style.css","assets/vendor-22.js"];import("./index-D1.js")';
    expect(extractChunkRefs(js, INDEX_URL)).toEqual([
      'https://cdna.germedia.uk/front_v3/abc/assets/event-route-Zx9.js',
      'https://cdna.germedia.uk/front_v3/abc/assets/home-route-1.js',
      'https://cdna.germedia.uk/front_v3/abc/assets/vendor-22.js',
    ]);
  });

  it('ranks the event page chunk first and auth/vendor chunks last', () => {
    const ranked = rankChunks(['https://c/assets/vendor-1.js', 'https://c/assets/login-route-2.js', 'https://c/assets/event-route-3.js', 'https://c/assets/about-4.js']);
    expect(ranked[0]).toContain('event-route-3.js');
    expect(ranked[3]).toContain('login-route-2.js');
  });

  it('extracts query-style and date endpoints as dynamic templates', () => {
    const paths = extractApiPaths('q=e=>`/event/datx/${e}/`;w=e=>`/v1/eventdates/?event=${e}`;h=e=>`/hall/${e}/`;p=e=>`/order/?event=${e}`');
    const flat = paths.map((p) => `${p.path}${p.dynamic ? '*' : ''}`);
    expect(flat).toEqual(expect.arrayContaining(['/event/datx/*', '/v1/eventdates/?event=*', '/hall/*']));
    expect(flat.join(' ')).not.toContain('order');
    const tpls = buildSecondaryTemplates(['https://tapi0.ticket.mn'], paths, 'https://tapi0.ticket.mn/event/');
    expect(tpls).toEqual(expect.arrayContaining(['https://tapi0.ticket.mn/event/datx/', 'https://tapi0.ticket.mn/v1/eventdates/?event=', 'https://tapi0.ticket.mn/hall/']));
    expect(templateUrl('https://tapi0.ticket.mn/event/datx/', '77')).toBe('https://tapi0.ticket.mn/event/datx/77/');
    expect(templateUrl('https://tapi0.ticket.mn/v1/eventdates/?event=', '3369')).toBe('https://tapi0.ticket.mn/v1/eventdates/?event=3369');
  });

  it('collects venue hints keyed by event id and eventdate id', () => {
    const hints = new Map();
    collectVenueHints(
      {
        results: [
          { id: 3369, name: 'АМЬТНЫ ФЕРМ', hall: { name: 'УДЭТ' }, eventdates: [{ id: 501 }, { id: 502 }] },
          { id: 900, event: 3353, date: '2026-11-28T13:00:00+08:00', location: { title: 'Монгол бөхийн өргөө', lat: 47.9177, lng: 106.9422 } },
          { id: 901, name: 'Байршилгүй' },
        ],
      },
      hints,
    );
    expect(hints.get('e:3369')?.name).toBe('УДЭТ');
    expect(hints.get('d:501')?.name).toBe('УДЭТ');
    expect(hints.get('e:3353')).toEqual({ name: 'Монгол бөхийн өргөө', lat: 47.9177, lng: 106.9422 });
    expect(hints.get('d:900')?.name).toBe('Монгол бөхийн өргөө');
    expect(hints.has('e:901')).toBe(false);
    expect(firstVenueHint([{ id: 1 }, { id: 2, place: 'МУБИС 9 БАЙР' }])?.name).toBe('МУБИС 9 БАЙР');
    expect(firstVenueHint({ detail: 'Not found.' })).toBeNull();
  });

  it('applies a hint so the event maps to a known venue', () => {
    const item: Record<string, unknown> = { id: 3353, name: 'Барилдаан', duration: 8, duration_by: 'цаг', eventdates: [{ id: 900, date: '2026-11-28T13:00:00+08:00' }] };
    expect(hasVenue(item)).toBe(false);
    expect(sessionIds(item)).toEqual(['900']);
    applyVenueHint(item, { name: 'Монгол бөхийн өргөө', lat: null, lng: null });
    expect(hasVenue(item)).toBe(true);
    const { rows } = mapJsonEvent(item, Date.parse('2026-11-27T12:00:00+08:00'));
    expect(rows[0]).toMatchObject({ venue: 'Монгол бөхийн өргөө', lat: 47.9177, needs_review: false, duration_minutes: 480 });
  });
});

describe('duration + duration_by', () => {
  it.each([
    [8, 'цаг', 480],
    [2, 'hour', 120],
    ['1.5', 'Hours', 90],
    [90, 'минут', 90],
    [120, 'min', 120],
    ['45', 'мин', 45],
    [2, 'h', 120],
    [1, 'өдөр', 1440],
  ])('%s %s → %d min', (value, unit, minutes) => {
    expect(durationWithUnit(value, unit)).toBe(minutes);
  });

  it('returns null for unknown units and out-of-range values so the heuristics take over', () => {
    expect(durationWithUnit(2, 'x')).toBeNull();
    expect(durationWithUnit(2, null)).toBeNull();
    expect(durationWithUnit(5, 'мин')).toBeNull();
  });

  it('is used by mapJsonEvent ahead of the hours/minutes guess', () => {
    const now = Date.parse('2026-11-27T12:00:00+08:00');
    const base = { id: 1, name: 'x', date: '2026-12-01 19:00' };
    expect(mapJsonEvent({ ...base, duration: 20, duration_by: 'мин' }, now).rows[0].duration_minutes).toBe(20);
    expect(mapJsonEvent({ ...base, duration: 30, duration_by: 'цаг' }, now).rows[0].duration_minutes).toBe(150); // 30 цаг боломжгүй → ангиллын default
    expect(mapJsonEvent({ ...base, duration: 3, duration_by: 1 }, now).rows[0].duration_minutes).toBe(180); // үл мэдэгдэх нэгж → ≤24 бол цаг
  });
});

describe('joinUrl never duplicates a version or shared segment', () => {
  it.each([
    ['https://ticket.mn/v1', '/v1/eventdates/5/', 'https://ticket.mn/v1/eventdates/5/'],
    ['https://ticket.mn/v1/', 'v1/event/', 'https://ticket.mn/v1/event/'],
    ['https://tapi0.ticket.mn/v1', '/v2/event/', 'https://tapi0.ticket.mn/v2/event/'],
    ['https://tapi0.ticket.mn/v1', '/event/date/', 'https://tapi0.ticket.mn/v1/event/date/'],
    ['https://tapi0.ticket.mn', '/v1/ub_event/', 'https://tapi0.ticket.mn/v1/ub_event/'],
    ['https://ticket.mn/api', 'api/halls/', 'https://ticket.mn/api/halls/'],
    ['https://ticket.mn/', '/meta/events/', 'https://ticket.mn/meta/events/'],
    ['https://ticket.mn/v1', '/v1/eventdates/?event=', 'https://ticket.mn/v1/eventdates/?event='],
  ])('%s + %s → %s', (base, path, expected) => {
    expect(joinUrl(base, path)).toBe(expected);
  });

  it('holds for every base × path combination the sync builds', () => {
    const bases = ['https://ticket.mn', 'https://ticket.mn/v1', 'https://tapi0.ticket.mn', 'https://tapi0.ticket.mn/v1'];
    const paths = extractApiPaths('a="/v1/ub_event/";b=`/v1/edtd/${x}/`;c="/event/datx/";d=`/v1/eventdates/?event=${x}`;e="meta/events/";f=`api/halls/${x}/`');
    const urls = [
      ...buildListCandidates(bases, paths, 99),
      ...buildDetailTemplates(bases, paths, 99),
      ...buildSecondaryTemplates(bases, paths, null, 99),
      ...buildRefTemplates(paths),
      ...buildHighSignalList(),
      ...buildVenueAttempts('3369', '501', buildSecondaryTemplates(bases, paths, null, 99)).map((a) => a.url),
    ];
    expect(urls.length).toBeGreaterThan(20);
    for (const u of urls) {
      expect(u).not.toMatch(/\/v\d+\/v\d+\//);
      expect(u).not.toMatch(/([^:])\/\//);
    }
  });
});

describe('high-signal endpoints', () => {
  it('probes only upcoming_v3 (every earlier guess returned 404/401)', () => {
    expect(buildHighSignalList()).toEqual(['https://ticket.mn/v1/upcoming_v3/']);
  });

  it('builds upcoming_v3/d attempts by eventdate id first, then event id', () => {
    const urls = buildVenueAttempts('3367', '14052').map((a) => `${a.url} ${a.by}`);
    expect(urls).toEqual(['https://ticket.mn/v1/upcoming_v3/d/14052/ date', 'https://ticket.mn/v1/upcoming_v3/d/3367/ event']);
    const all = buildVenueAttempts('3367', '14052', ['https://tapi0.ticket.mn/upcoming_v3/d/']).map((a) => a.url);
    expect(all).toContain('https://tapi0.ticket.mn/upcoming_v3/d/14052/');
    expect(all.join(' ')).not.toMatch(/api\/show|event\/date|event\/datx|ub_event|meta\/|edtd|\/ula\//);
    expect(buildVenueAttempts('3367', null)).toHaveLength(1);
  });

  it('extracts the upcoming_v3 RTK path as a dynamic template', () => {
    const paths = extractApiPaths('getMaplessDrf:e.query({query:t=>`upcoming_v3/d/${t}/`}),list:e.query({query:()=>"upcoming_v3/"})');
    expect(paths).toEqual(expect.arrayContaining([{ path: 'upcoming_v3/d/', dynamic: true }]));
    expect(buildSecondaryTemplates(['https://ticket.mn/v1'], paths, null)[0]).toBe('https://ticket.mn/v1/upcoming_v3/d/');
  });

  it('skips staff/report/client/giftcard/ticketpdf paths', () => {
    const flat = extractApiPaths('a="/v1/client_event/";b="/v1/staff/event/";c="/report/event/";d="/giftcard/list/";e="/ticketpdf/event/";f="/v1/ub_event/"').map((p) => p.path);
    expect(flat).toEqual(['/v1/ub_event/']);
  });

  it('finds venue reference ids and hall lookup templates', () => {
    expect(findVenueRef({ id: 501, hall: 12 })).toBe('12');
    expect(findVenueRef({ id: 501, hall_id: '7' })).toBe('7');
    expect(findVenueRef({ id: 501, location: { id: 4 } })).toBe('4');
    expect(findVenueRef({ id: 501, hall: { id: 4, name: 'УДЭТ' } })).toBeNull();
    expect(findVenueRef({ id: 501, seatmap_type: 2 })).toBeNull();
    expect(venueObjectHint({ id: 12, name: 'МУБИС 9 БАЙР', lat: 47.9212, lng: 106.9261 })).toEqual({ name: 'МУБИС 9 БАЙР', lat: 47.9212, lng: 106.9261 });
    expect(venueObjectHint({ data: { id: 3, title: 'Их танхим' } })?.name).toBe('Их танхим');
    expect(venueObjectHint({ detail: 'Not found.' })).toBeNull();
    expect(buildRefTemplates([{ path: 'api/halls/', dynamic: true }])).toEqual(['https://ticket.mn/api/halls/', 'https://tapi0.ticket.mn/api/halls/']);
    expect(buildRefTemplates([])[0]).toBe('https://ticket.mn/api/halls/');
  });

  it('extracts RTK url:/query: strings about events and venues only', () => {
    const js = 'endpoints:e=>({a:e.query({query:t=>`/v1/edtd/${t}/`}),b:e.query({query:()=>({url:"/meta/events/",method:"GET"})}),c:e.mutation({query:t=>({url:"/order/create/",body:t})}),d:e.query({query:t=>`event/ula/${t}/`}),z:e.query({query:()=>"/about/"})})';
    expect(extractRtkStrings(js)).toEqual(['query:/v1/edtd/${t}/', 'query:/meta/events/', 'query:event/ula/${t}/']);
    expect(extractRtkStrings('x({url:`/v1/event/datx/${e}/`,method:"GET"})')).toEqual(['url:/v1/event/datx/${e}/']);
  });

  it('formats every probe on one line and shrinks snippets to fit the limit', () => {
    const probes = Array.from({ length: 30 }, (_, i) => ({ url: `https://ticket.mn/v1/event/date/${i}/ (event id)`, status: 200, keys: ['id', 'date'], sample: 's'.repeat(300) }));
    const text = formatVenueProbeDiagnostic({ header: '[Байршлын схем — high-signal endpoint-ууд]', rtk: ['url:/meta/events/'], probes });
    expect(text.length).toBeLessThanOrEqual(3800);
    expect(text.split('\n').filter((l) => l.startsWith('GET ')).length).toBe(30);
    expect(text).toContain('url/query (event-*, home-shared-*): url:/meta/events/');
    const small = formatVenueProbeDiagnostic({ header: 'h', rtk: [], probes: [{ url: 'https://ticket.mn/v1/edtd/5/ (date id)', status: 404 }, probes[0]] });
    expect(small).toContain('GET ticket.mn/v1/edtd/5/ (date id) → 404');
    expect(small).toContain(`→ 200 | id,date | ${'s'.repeat(200)}`);
    expect(small).not.toContain('s'.repeat(201));
  });
});

describe('baseUrl resolution with relative literals', () => {
  it('resolves variables assigned to relative paths against the site origin', () => {
    const js = 'const Vn="/",A="/api/",Fe="/v1/",Ye="https://tapi0.ticket.mn/";x({baseUrl:`${Vn}`}),y({baseUrl:`${A}`}),z({baseUrl:`${Fe}`}),w({baseUrl:`${Ye}`}),u({baseUrl:""})';
    expect(resolveVar(js, 'A')).toBe('/api/');
    expect(extractBaseUrls(js)).toEqual(['https://ticket.mn', 'https://ticket.mn/api', 'https://ticket.mn/v1', 'https://tapi0.ticket.mn']);
  });

  it('skips baseUrl values whose variable cannot be resolved', () => {
    expect(extractBaseUrls('x({baseUrl:`${Zz}v1`})')).toEqual([]);
  });
});

describe('source snippets', () => {
  it('extracts raw code around each match without overlapping windows', () => {
    const js = `${'a'.repeat(300)}fetchBaseQuery({baseUrl:\`\${Fe}v1\`})${'b'.repeat(300)}baseUrl:"/api/"${'c'.repeat(300)}`;
    const snippets = extractCodeSnippets(js, /baseUrl|fetchBaseQuery/, { radius: 40, max: 5 });
    expect(snippets).toHaveLength(2);
    expect(snippets[0]).toContain('fetchBaseQuery({baseUrl:`${Fe}v1`})');
    expect(snippets[1]).toContain('baseUrl:"/api/"');
    expect(snippets[0].length).toBeLessThanOrEqual(40 * 2 + 'fetchBaseQuery'.length);
  });

  it('keeps only endpoint definitions that mention events, shows or venues', () => {
    const js = `endpoints:e=>({getShow:e.query({query:t=>\`api/show/\${t}/\`})})${'x'.repeat(400)}endpoints:e=>({login:e.mutation({query:t=>({url:"/auth/"})})})`;
    const sections = indexSourceSections(js);
    expect(sections.map((s) => s.title)).toEqual(['index: baseUrl / fetchBaseQuery', 'index: endpoints / query']);
    expect(sections[1].snippets.join(' ')).toContain('api/show/${t}/');
    expect(sections[1].snippets.join(' ')).not.toContain('/auth/');
  });

  it('finds the venue rendering code, including \\u-escaped Cyrillic', () => {
    expect(new RegExp(cyrillicEither('Хаана')).test('label:"\\u0425\\u0430\\u0430\\u043d\\u0430"')).toBe(true);
    const escaped = `${'p'.repeat(200)}children:["\\u0425\\u0430\\u0430\\u043d\\u0430",": ",d.hall_name]${'q'.repeat(200)}`;
    const plain = `${'p'.repeat(200)}const{data:d}=useGetShowQuery(id);return a("span",{children:"Хаана: "+d.place})${'q'.repeat(200)}iframe src="https://www.google.com/maps/d/embed?mid=1"`;
    expect(venueSourceSections('event', escaped)[0].snippets[0]).toContain('d.hall_name');
    const found = venueSourceSections('event', plain)[0].snippets.join(' ');
    expect(found).toContain('useGetShowQuery(id)');
    expect(found).toContain('d.place');
    expect(found).toContain('google.com/maps');
    expect(venueSourceSections('home', 'nothing here')[0].snippets).toEqual([]);
  });

  it('formats probes first, then interleaves snippets within the limit', () => {
    const text = formatVenueSourceDiagnostic({
      header: '[Байршлын схем — эх код]',
      probes: [
        { url: 'https://ticket.mn/api/show/3367/ (event id)', status: 200, keys: ['id', 'hall'], sample: '{"id":3367,"hall":12}' },
        { url: 'https://ticket.mn/event/date/3367/ (event id)', status: '200 (JSON биш: <!doctype html>)' },
      ],
      sections: [
        { title: 'index: baseUrl / fetchBaseQuery', snippets: ['const Fe="/v1/"', 'baseUrl:`${Fe}`'] },
        { title: 'home: Хаана / map / Query(', snippets: [] },
        { title: 'event: Хаана / map / Query(', snippets: ['children:"Хаана"'] },
      ],
    });
    const lines = text.split('\n');
    expect(lines[1]).toBe('GET ticket.mn/api/show/3367/ (event id) → 200 | id,hall | {"id":3367,"hall":12}');
    expect(lines[2]).toContain('→ 200 (JSON биш');
    expect(text).toContain('— home: Хаана / map / Query(: олдсонгүй');
    expect(text).toContain('— index: baseUrl / fetchBaseQuery:\n«const Fe="/v1/"»');
    expect(text).toContain('«children:"Хаана"»');
    expect(text.indexOf('«children:"Хаана"»')).toBeLessThan(text.indexOf('«baseUrl:`${Fe}`»'));
    const big = formatVenueSourceDiagnostic({ header: 'h', probes: [], sections: [{ title: 't', snippets: Array.from({ length: 40 }, () => 'z'.repeat(250)) }] });
    expect(big.length).toBeLessThanOrEqual(3800);
    expect(big.length).toBeGreaterThan(3300);
  });
});

describe('homepage dataset: palace / palace_en / w3w / map_url', () => {
  const NOW = Date.parse('2026-11-27T12:00:00+08:00');

  it('maps palace and reads coordinates from map_url', () => {
    const { rows } = mapJsonEvent(
      {
        id: 3367,
        name: 'МУБИС-ийн тоглолт',
        palace: 'МУБИС 9 БАЙР',
        palace_en: 'MNUE Building 9',
        w3w: 'apple.banana.cherry',
        map_url: 'https://www.google.com/maps/d/embed?mid=1abc&ll=47.9215,106.9255&z=17',
        duration: 2,
        duration_by: 'цаг',
        eds: [{ id: 14052, date: '2026-11-28T19:00:00+08:00' }],
      },
      NOW,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ venue: 'МУБИС', lat: 47.9212, lng: 106.9261, crowd_estimate: 300, needs_review: false, duration_minutes: 120 });
  });

  it('keeps an unknown palace name but places it with map_url coordinates', () => {
    const { rows } = mapJsonEvent(
      { id: 1, name: 'x', palace: 'Шинэ соёлын ордон', map_url: 'https://www.google.com/maps?q=47.9050,106.9301', eventdates: [{ id: 2, date: '2026-12-01 19:00' }] },
      NOW,
    );
    expect(rows[0]).toMatchObject({ venue: 'Шинэ соёлын ордон', lat: 47.905, lng: 106.9301, needs_review: false });
  });

  it('matches palace_en when the Mongolian name is not in the directory', () => {
    expect(resolveVenue({ id: 1, name: 'x', palace: 'Төв талбайн тайз', palace_en: 'UB Palace' }).known?.name).toBe('UB Palace');
  });

  it('joins a separate id-keyed palace map onto events by eventdate or event id', () => {
    const hints = new Map();
    collectVenueHints({ eds: { '14052': { palace: 'Монгол бөхийн өргөө', w3w: 'a.b.c' }, '14060': { palace: 'UB Palace' } }, meta: { '3369': { palace: 'УДЭТ', map_url: null } } }, hints);
    expect(hints.get('d:14052')?.name).toBe('Монгол бөхийн өргөө');
    expect(hints.get('x:14060')?.name).toBe('UB Palace');
    expect(hints.get('x:3369')?.name).toBe('УДЭТ');
    const item: Record<string, unknown> = { id: 3353, name: 'Барилдаан', eventdates: [{ id: 14052, date: '2026-11-28T13:00:00+08:00' }] };
    applyVenueHint(item, hints.get('d:14052'));
    expect(mapJsonEvent(item, NOW).rows[0]).toMatchObject({ venue: 'Монгол бөхийн өргөө', needs_review: false });
  });

  it('finds events spread over several arrays and id-keyed maps', () => {
    const items = findEventItems({
      featured: [{ id: 1, name: 'A' }],
      categories: [{ title_x: 'Концерт', events: [{ id: 2, name: 'B' }, { id: 1, name: 'A' }] }],
      byId: { '7': { name: 'C', palace: 'UB Palace' } },
    });
    expect(items.map((i) => String(i.id)).sort()).toEqual(['1', '2', '7']);
    expect(objectEntries({ a: [{ id: 1 }], b: { '5': { x: 1 } } }).map((e) => e.key ?? String(e.obj.id))).toEqual(['1', '5']);
  });
});

describe('home chunk data sources', () => {
  const CHUNK = 'https://cdna.germedia.uk/front_v3/abc/assets/home-shared-X1.js';
  const js = `const Dt="https://cdna.germedia.uk/front_v3/data/",u=await fetch(\`\${Dt}upcoming.json\`),v=await fetch("/v1/upcoming_v3/");
    const p="files/home/palaces.json",i="https://cdna.germedia.uk/front_v3/img/logo.png",o=fetch(\`/v1/order/\${id}/\`),q=t=>\`upcoming_v3/d/\${t}/\`;
    return{...iE(g),eds:w,prices:P,palace:b==null?void 0:b.palace,palace_en:b==null?void 0:b.palace_en,w3w:b==null?void 0:b.w3w,map_url:b==null?void 0:b.map_url}`;

  it('extracts fetchable data URLs on ticket.mn / germedia.uk only', () => {
    const urls = extractDataUrls(js, CHUNK);
    expect(urls).toEqual(
      expect.arrayContaining([
        'https://cdna.germedia.uk/front_v3/data/upcoming.json',
        'https://ticket.mn/v1/upcoming_v3/',
        'https://ticket.mn/files/home/palaces.json',
        'https://cdna.germedia.uk/front_v3/abc/files/home/palaces.json',
      ]),
    );
    const joined = urls.join(' ');
    expect(joined).not.toMatch(/logo\.png|order|\$\{/);
    expect(extractDataUrls('fetch("https://evil.example.com/data.json")', CHUNK)).toEqual([]);
  });

  it('shows the code before the palace assignment and lists data strings', () => {
    const [ctx] = palaceContextSnippets(js);
    expect(ctx).toContain('fetch(`${Dt}upcoming.json`)');
    expect(ctx.endsWith('palace:b==null?void 0:b.palace,palace_en:b==null') || ctx.includes('palace:b==null')).toBe(true);
    expect(palaceContextSnippets('x={palace:E?.palace};y={palace:b?.palace};z={palace:E?.palace}')).toHaveLength(2);
    const strings = homeDataStrings(js);
    expect(strings).toEqual(expect.arrayContaining(['fetch(`${Dt}upcoming.json`)', 'files/home/palaces.json', 'upcoming_v3/d/${…}']));
    expect(strings.join(' ')).not.toContain('logo.png');
  });
});
