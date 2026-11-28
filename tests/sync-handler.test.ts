import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import handler from '../api/sync-ticketmn';

const HOME = '<a href="/event/3353">Барилдаан</a><a href="/event/3360">Концерт</a><a href="/event/3353">давхар</a>';
const page = (title: string, venue: string, when: string, extra = '') =>
  `<h1>${title}</h1><p>Хаана: ${venue}</p><p>Хэзээ: ${when}</p>${extra}`;

interface Captured {
  status: number;
  body: Record<string, unknown>;
}

function run(req: { method: string; headers?: Record<string, string>; body?: unknown }): Promise<Captured> {
  return new Promise((resolve) => {
    let status = 200;
    const res = {
      status(code: number) {
        status = code;
        return res;
      },
      json(body: unknown) {
        resolve({ status, body: body as Record<string, unknown> });
      },
      setHeader() {},
    };
    void handler({ method: req.method, headers: req.headers ?? {}, body: req.body }, res);
  });
}

describe('/api/sync-ticketmn', () => {
  let rpcCalls: { fn: string; args: Record<string, unknown> }[];
  let ticketCalls: string[];
  let homeStatus: number;

  beforeEach(() => {
    rpcCalls = [];
    ticketCalls = [];
    homeStatus = 200;
    process.env.CRON_SECRET = 'cron-secret';
    process.env.VITE_SUPABASE_URL = 'https://db.example';
    process.env.VITE_SUPABASE_ANON_KEY = 'anon';
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-27T12:00:00+08:00'));

    vi.stubGlobal('fetch', async (input: string, init?: { body?: string }) => {
      const url = String(input);
      const text = (status: number, body: string) => new Response(body, { status });
      if (url.startsWith('https://db.example/rest/v1/rpc/')) {
        const fn = url.split('/rpc/')[1];
        const args = JSON.parse(init?.body ?? '{}') as Record<string, unknown>;
        rpcCalls.push({ fn, args });
        if (fn === 'ubzamch_admin_ping') {
          return Response.json(args.p_admin_pin === '221617' ? { ok: true } : { ok: false, error: 'Админ PIN буруу байна' });
        }
        const events = args.p_events as unknown[];
        return Response.json({ ok: true, status: events.length ? 'ok' : args.p_error ? 'error' : 'empty', upserted: events.length, skipped: 0 });
      }
      ticketCalls.push(url);
      if (url.endsWith('/robots.txt')) return text(200, 'User-agent: *\nDisallow: /admin\n');
      if (url === 'https://ticket.mn/') return text(homeStatus, HOME);
      if (url.endsWith('/event/3353')) return text(200, page('Барилдаан', 'Монгол бөхийн өргөө', '2026.11.28 13:00', '<p>Үргэлжлэх хугацаа: 8 Цаг</p><p>Үзвэрийн төрөл: Бөхийн барилдаан</p>'));
      if (url.endsWith('/event/3360')) return text(200, page('Өнгөрсөн концерт', 'UB Palace', '2026.11.20 19:00'));
      return text(404, '');
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('rejects requests without the cron secret or a valid admin PIN', async () => {
    expect((await run({ method: 'GET' })).status).toBe(401);
    expect((await run({ method: 'GET', headers: { authorization: 'Bearer wrong' } })).status).toBe(401);
    const bad = await run({ method: 'POST', body: { adminPin: '000000' } });
    expect(bad.status).toBe(401);
    expect(bad.body.error).toBe('Админ PIN буруу байна');
    expect(ticketCalls).toHaveLength(0);
  });

  it('syncs upcoming events for the cron secret and skips past ones', async () => {
    const out = await run({ method: 'GET', headers: { authorization: 'Bearer cron-secret' } });
    expect(out.status).toBe(200);
    expect(out.body).toMatchObject({ ok: true, fetched: 2, parsed: 1, upserted: 1 });

    const sync = rpcCalls.find((c) => c.fn === 'ubzamch_sync_events')!;
    expect(sync.args.p_secret).toBe('cron-secret');
    expect(sync.args.p_fetched).toBe(2);
    expect(sync.args.p_events).toEqual([
      {
        external_id: 'ticketmn:3353:2026-11-28T13:00+08:00',
        title: 'Барилдаан',
        venue: 'Монгол бөхийн өргөө',
        lat: 47.9177,
        lng: 106.9422,
        crowd_estimate: 2500,
        starts_at: '2026-11-28T13:00:00+08:00',
        duration_minutes: 480,
        category: 'Бөхийн барилдаан',
        ticket_url: 'https://ticket.mn/event/3353',
        needs_review: false,
      },
    ]);
    // давхардсан холбоосыг нэг л удаа татна
    expect(ticketCalls.filter((u) => u.includes('/event/'))).toHaveLength(2);
  });

  it('accepts a valid admin PIN via POST', async () => {
    const out = await run({ method: 'POST', body: JSON.stringify({ adminPin: '221617' }) });
    expect(out.status).toBe(200);
    expect(out.body.upserted).toBe(1);
  });

  describe('SPA home page → JSON API', () => {
    const shell =
      '<!doctype html><title>Ticket.mn</title><div id="root"></div>' +
      '<script type="module" crossorigin src="https://cdna.germedia.uk/front_v3/x/assets/index-abc123.js"></script>' +
      '<link rel="modulepreload" href="https://cdna.germedia.uk/front_v3/x/assets/home-shared-1.js">' +
      '<link rel="modulepreload" href="https://cdna.germedia.uk/front_v3/x/assets/home-route-2.js">' +
      '<script src="https://www.googletagmanager.com/gtag/js?id=G-1"></script>';
    const indexJs = 'const Fe="https://tapi0.ticket.mn/";const a=q({baseUrl:`${Fe}`});const e={one:t=>`/event/${t}/`,pay:()=>"/payment/list/"};';
    const homeJs = 'const h={list:()=>"/v1/ub_event/"};';
    let apiCalls: { url: string; headers: Record<string, string> }[];
    let listBody: unknown;
    let bundlesBroken: boolean;
    let sitemap: string;

    beforeEach(() => {
      apiCalls = [];
      bundlesBroken = false;
      sitemap = '';
      const original = globalThis.fetch;
      vi.stubGlobal('fetch', async (input: string, init?: { body?: string; headers?: Record<string, string> }) => {
        const url = String(input);
        if (url === 'https://ticket.mn/') return new Response(shell, { status: 200 });
        if (url === 'https://ticket.mn/sitemap.xml') return new Response(sitemap, { status: sitemap ? 200 : 404 });
        if (url.startsWith('https://cdna.germedia.uk/')) {
          ticketCalls.push(url);
          if (bundlesBroken) return new Response('', { status: 503 });
          return new Response(url.includes('/index-') ? indexJs : homeJs, { status: 200 });
        }
        if (url.startsWith('https://tapi0.ticket.mn/')) {
          apiCalls.push({ url, headers: init?.headers ?? {} });
          if (url === 'https://tapi0.ticket.mn/v1/ub_event/') return Response.json(listBody);
          if (url === 'https://tapi0.ticket.mn/event/3360/') {
            return Response.json({ id: 3360, name: 'Хурд — Live', place: 'UB Palace', start_date: '2026-12-05T19:00:00+08:00' });
          }
          if (url === 'https://tapi0.ticket.mn/event/3353/') {
            return Response.json({ id: 3353, name: 'Барилдаан', place: 'Монгол бөхийн өргөө', start_date: '2026-11-28T13:00:00+08:00' });
          }
          return new Response('{"detail":"Not found."}', { status: 404 });
        }
        return original(input, init);
      });
    });

    it('reads events from the discovered list endpoint and fills gaps from the detail endpoint', async () => {
      listBody = {
        count: 2,
        results: [
          { id: 3353, name: 'Барилдаан', place: { name: 'Монгол бөхийн өргөө' }, duration: '8 Цаг', eventdates: [{ start_date: '2026-11-28T13:00:00+08:00' }] },
          { id: 3360, name: 'Хурд — Live', place: 'UB Palace' },
        ],
      };
      const out = await run({ method: 'GET', headers: { authorization: 'Bearer cron-secret' } });
      expect(out.body).toMatchObject({ ok: true, parsed: 2, upserted: 2 });
      const sync = rpcCalls.find((c) => c.fn === 'ubzamch_sync_events')!;
      const events = sync.args.p_events as { external_id: string; venue: string }[];
      expect(events.map((e) => e.external_id).sort()).toEqual([
        'ticketmn:3353:2026-11-28T13:00+08:00',
        'ticketmn:3360:2026-12-05T19:00+08:00',
      ]);
      expect(String(sync.args.p_error)).toContain('JSON API: tapi0.ticket.mn/v1/ub_event/');
      // Сайтын frontend шиг header-тэй, зөвхөн нийтийн endpoint руу.
      expect(apiCalls[0].headers).toMatchObject({ Origin: 'https://ticket.mn', Referer: 'https://ticket.mn/' });
      expect(apiCalls.some((c) => /payment/.test(c.url))).toBe(false);
      expect(ticketCalls.some((u) => u.includes('googletagmanager'))).toBe(false);
      // CDN дээрх гурван bundle бүгд татагдсан.
      expect(ticketCalls.filter((u) => u.startsWith('https://cdna.germedia.uk/')).map((u) => u.split('/').pop()).sort()).toEqual([
        'home-route-2.js',
        'home-shared-1.js',
        'index-abc123.js',
      ]);
    });

    it('falls back to tapi0 + newest sitemap IDs when bundles and list endpoints give nothing', async () => {
      bundlesBroken = true;
      listBody = { detail: 'Not found.' };
      sitemap =
        '<urlset><url><loc>https://https://www.ticket.mn/event/41</loc></url>' +
        '<url><loc>https://https://www.ticket.mn/event/3353</loc></url>' +
        '<url><loc>https://https://www.ticket.mn/event/3360</loc></url></urlset>';
      const out = await run({ method: 'GET', headers: { authorization: 'Bearer cron-secret' } });
      expect(out.body).toMatchObject({ ok: true, parsed: 2, upserted: 2 });
      const detail = apiCalls.map((c) => c.url).filter((u) => /\/event\/\d+\/$/.test(u));
      // Хамгийн шинэ ID-аас эхэлнэ; бүх дуудлага зөвхөн ticket.mn-ийн API хост руу.
      expect(detail[0]).toBe('https://tapi0.ticket.mn/event/3360/');
      expect(apiCalls.every((c) => new URL(c.url).hostname.endsWith('ticket.mn'))).toBe(true);
    });

    it('adds a venue schema snippet when a synced event has no resolvable venue', async () => {
      listBody = {
        results: [{ id: 3369, name: 'АМЬТНЫ ФЕРМ', hall_id: 12, org: { name: 'Тоглолт ХХК' }, eventdates: [{ start_date: '2026-11-28T19:00:00+08:00' }] }],
      };
      const out = await run({ method: 'GET', headers: { authorization: 'Bearer cron-secret' } });
      const error = String(out.body.error);
      expect(out.body).toMatchObject({ ok: true, upserted: 1 });
      expect(error).toContain('Байршил шалгах (1/1)');
      expect(error).toContain('[Байршлын схем — palace эх сурвалж] жишээ эвент id=3369');
      expect(error).toContain('baseUrl: tapi0.ticket.mn');
      expect(error).toContain('home chunks: home-shared-1.js, home-route-2.js');
      expect(error).toContain('GET ticket.mn/v1/upcoming_v3/ → 404');
      // Эвентийн өөрийнх нь дэлгэрэнгүй endpoint-ийг байршлын эх сурвалж гэж дахин асуухгүй.
      expect(error).not.toMatch(/GET [^\n]*\/event\/3369\/ \(event id\)/);
    });

    it('returns a rich diagnostic when nothing can be mapped', async () => {
      listBody = { count: 1, results: [{ id: 5, name: 'Огноогүй эвент', starts: 'удахгүй' }] };
      const out = await run({ method: 'GET', headers: { authorization: 'Bearer cron-secret' } });
      const error = String(out.body.error);
      expect(out.body.ok).toBe(false);
      expect(error).toContain('[API оношилгоо]');
      expect(error).toContain('baseUrl: tapi0.ticket.mn');
      expect(error).toContain('/v1/ub_event/');
      expect(error).toContain('keys:[count,results] items:1 rows:0 (no-dates:1)');
      expect(error).toContain('first: {"id":5,"name":"Огноогүй эвент"');
      expect(error.length).toBeLessThanOrEqual(2700);
      expect(rpcCalls.find((c) => c.fn === 'ubzamch_sync_events')!.args.p_events).toEqual([]);
    });
  });

  describe('venue from a secondary endpoint found in the lazy event chunk', () => {
    const CDN = 'https://cdna.germedia.uk/front_v3/x/assets/';
    const shell = `<div id="root"></div><script type="module" src="${CDN}index-1.js"></script>`;
    const indexJs = 'const Fe="https://tapi0.ticket.mn/";q({baseUrl:`${Fe}v1`});const r=()=>import("./event-route-9.js"),l=()=>import("./login-route-2.js");const e={one:t=>`/event/${t}/`};';
    const eventChunk = 'const d={dx:t=>`/event/datx/${t}/`};t("Хаана")';
    let venueBody: unknown;
    let apiUrls: string[];

    beforeEach(() => {
      apiUrls = [];
      const original = globalThis.fetch;
      vi.stubGlobal('fetch', async (input: string, init?: { body?: string }) => {
        const url = String(input);
        if (url === 'https://ticket.mn/') return new Response(shell, { status: 200 });
        if (url === 'https://ticket.mn/sitemap.xml') return new Response('<loc>https://https://www.ticket.mn/event/3353</loc><loc>https://https://www.ticket.mn/event/3369</loc>', { status: 200 });
        if (url.startsWith(CDN)) {
          ticketCalls.push(url);
          if (url.endsWith('index-1.js')) return new Response(indexJs, { status: 200 });
          if (url.endsWith('event-route-9.js')) return new Response(eventChunk, { status: 200 });
          return new Response('', { status: 404 });
        }
        if (/^https:\/\/(tapi0\.)?ticket\.mn\//.test(url)) {
          apiUrls.push(url);
          const detail = /^https:\/\/tapi0\.ticket\.mn\/v1\/event\/(\d+)\/$/.exec(url);
          if (detail) {
            return Response.json({ id: Number(detail[1]), name: `Эвент ${detail[1]}`, duration: 8, duration_by: 'цаг', eventdates: [{ id: Number(detail[1]) + 10000, date: '2026-11-28T13:00:00+08:00', is_upcoming: true }] });
          }
          const datx = /\/v1\/event\/datx\/(\d+)\/$/.exec(url);
          if (datx && url.startsWith('https://tapi0.ticket.mn/') && Number(datx[1]) > 10000) return Response.json(venueBody);
          return new Response('{"detail":"Not found."}', { status: 404 });
        }
        return original(input, init);
      });
    });

    it('fetches the lazy chunk, finds the per-date endpoint and resolves every venue', async () => {
      venueBody = { id: 1, hall: { name: 'Монгол бөхийн өргөө' }, w3w: 'a.b.c' };
      const out = await run({ method: 'GET', headers: { authorization: 'Bearer cron-secret' } });
      expect(out.body).toMatchObject({ ok: true, upserted: 2 });
      const events = rpcCalls.find((c) => c.fn === 'ubzamch_sync_events')!.args.p_events as Record<string, unknown>[];
      expect(events).toHaveLength(2);
      for (const e of events) {
        expect(e).toMatchObject({ venue: 'Монгол бөхийн өргөө', lat: 47.9177, lng: 106.9422, needs_review: false, duration_minutes: 480 });
      }
      const error = String(out.body.error);
      expect(error).toContain('Байршлын endpoint: tapi0.ticket.mn/v1/event/datx/{date_id}/');
      expect(error).not.toContain('Байршил шалгах');
      // event chunk татагдсан, login chunk-д хүрээгүй; API зөвхөн ticket.mn хостууд руу.
      expect(ticketCalls.some((u) => u.endsWith('event-route-9.js'))).toBe(true);
      expect(apiUrls.every((u) => /^https:\/\/(tapi0\.)?ticket\.mn\//.test(u))).toBe(true);
    });

    it('prints the palace-source diagnostic when no venue is found', async () => {
      venueBody = { id: 1, seatmap_type: 2, ready: true };
      const out = await run({ method: 'GET', headers: { authorization: 'Bearer cron-secret' } });
      const error = String(out.body.error);
      expect(out.body).toMatchObject({ ok: true, upserted: 2 });
      expect(error).toContain('Байршил шалгах (2/2)');
      expect(error).toContain('[Байршлын схем — palace эх сурвалж] жишээ эвент id=3369, eventdate id=13369');
      // Зөвхөн upcoming_v3 оролдлогууд (үзвэрийн өдрийн ID түрүүнд) — хуучин 404 таамгууд байхгүй.
      expect(error).toContain('GET ticket.mn/v1/upcoming_v3/ → 404');
      expect(error).toContain('GET ticket.mn/v1/upcoming_v3/d/13369/ (date id) → 404');
      expect(error).toContain('GET ticket.mn/v1/upcoming_v3/d/3369/ (event id) → 404');
      expect(error).not.toMatch(/api\/show|event\/date\/|ub_event|meta\/events|edtd|\/ula\/|paths\(|lazy chunks/);
      expect(apiUrls.some((u) => /api\/show|api\/halls|\/event\/date\/|ub_event|\/meta\/|edtd|\/ula\//.test(u))).toBe(false);
      expect(apiUrls.some((u) => /\/v\d\/v\d\//.test(u))).toBe(false);
      expect(error.length).toBeLessThanOrEqual(4000);
    });

    it('wires upcoming_v3/d/{eventdate_id}/ when it returns palace + map_url', async () => {
      venueBody = { id: 1, ready: true };
      const original = globalThis.fetch;
      vi.stubGlobal('fetch', async (input: string, init?: { body?: string }) => {
        const m = /^https:\/\/ticket\.mn\/v1\/upcoming_v3\/d\/(\d+)\/$/.exec(String(input));
        if (m && Number(m[1]) > 10000) {
          return Response.json({ id: Number(m[1]), palace: 'Монгол бөхийн өргөө', palace_en: 'Wrestling Palace', w3w: 'a.b.c', map_url: 'https://www.google.com/maps/d/embed?mid=1&ll=47.9177,106.9422' });
        }
        return original(input, init);
      });
      const out = await run({ method: 'GET', headers: { authorization: 'Bearer cron-secret' } });
      const events = rpcCalls.find((c) => c.fn === 'ubzamch_sync_events')!.args.p_events as Record<string, unknown>[];
      expect(events).toHaveLength(2);
      for (const e of events) expect(e).toMatchObject({ venue: 'Монгол бөхийн өргөө', lat: 47.9177, lng: 106.9422, needs_review: false });
      expect(String(out.body.error)).toContain('Байршлын endpoint: ticket.mn/v1/upcoming_v3/d/{date_id}/');
      expect(String(out.body.error)).not.toContain('Байршил шалгах');
    });

    it('resolves a hall id through api/halls/{id}/ when a response only references one', async () => {
      venueBody = { id: 1, hall: 12, ready: true };
      const original = globalThis.fetch;
      vi.stubGlobal('fetch', async (input: string, init?: { body?: string }) => {
        if (String(input) === 'https://ticket.mn/api/halls/12/') return Response.json({ id: 12, name: 'МУБИС 9 БАЙР', lat: 47.9212, lng: 106.9261 });
        return original(input, init);
      });
      await run({ method: 'GET', headers: { authorization: 'Bearer cron-secret' } });
      const events = rpcCalls.find((c) => c.fn === 'ubzamch_sync_events')!.args.p_events as Record<string, unknown>[];
      for (const e of events) expect(e).toMatchObject({ venue: 'МУБИС', lat: 47.9212, lng: 106.9261, needs_review: false });
    });
  });

  describe('home chunk dataset as the primary source', () => {
    const CDN = 'https://cdna.germedia.uk/front_v3/x/';
    const shell = `<div id="root"></div><script type="module" src="${CDN}assets/index-1.js"></script><link rel="modulepreload" href="${CDN}assets/home-shared-2.js">`;
    const indexJs = 'const Fe="/v1/";q({baseUrl:`${Fe}`});const e={one:t=>`/event/${t}/`,m:t=>`upcoming_v3/d/${t}/`};';
    const homeJs = `const Dt="${CDN}data/";const r=await fetch(\`\${Dt}home.json\`);return{...iE(g),eds:w,palace:b==null?void 0:b.palace,map_url:b==null?void 0:b.map_url}`;
    let dataset: unknown;
    let calls: string[];

    beforeEach(() => {
      calls = [];
      const original = globalThis.fetch;
      vi.stubGlobal('fetch', async (input: string, init?: { body?: string }) => {
        const url = String(input);
        if (url === 'https://ticket.mn/') return new Response(shell, { status: 200 });
        if (url === 'https://ticket.mn/sitemap.xml') return new Response('<loc>https://https://www.ticket.mn/event/3353</loc>', { status: 200 });
        if (url === `${CDN}assets/index-1.js`) return new Response(indexJs, { status: 200 });
        if (url === `${CDN}assets/home-shared-2.js`) return new Response(homeJs, { status: 200 });
        if (url.startsWith('https://ticket.mn/') || url.startsWith('https://tapi0.ticket.mn/') || url.startsWith(CDN)) {
          calls.push(url);
          if (url === `${CDN}data/home.json`) return Response.json(dataset);
          return new Response('{"detail":"Not found."}', { status: 404 });
        }
        return original(input, init);
      });
    });

    it('syncs events, sessions and venues from the dataset without per-event calls', async () => {
      dataset = {
        events: Array.from({ length: 22 }, (_, i) => ({
          id: 3300 + i,
          name: `Эвент ${i}`,
          duration: 2,
          duration_by: 'цаг',
          palace: i % 2 ? 'UB Palace' : 'Монгол бөхийн өргөө',
          map_url: 'https://www.google.com/maps/d/embed?mid=1',
          eds: [{ id: 14000 + i, date: '2026-11-29T19:00:00+08:00' }],
        })),
      };
      const out = await run({ method: 'GET', headers: { authorization: 'Bearer cron-secret' } });
      expect(out.body).toMatchObject({ ok: true, parsed: 22, upserted: 22 });
      const events = rpcCalls.find((c) => c.fn === 'ubzamch_sync_events')!.args.p_events as { venue: string; needs_review: boolean }[];
      expect(new Set(events.map((e) => e.venue))).toEqual(new Set(['UB Palace', 'Монгол бөхийн өргөө']));
      expect(events.every((e) => !e.needs_review)).toBe(true);
      expect(String(out.body.error)).toContain('JSON API: cdna.germedia.uk/front_v3/x/data/home.json');
      // Жагсаалт бүрэн тул эвент тус бүрийн болон upcoming_v3/d дуудлага байхгүй.
      expect(calls.filter((u) => /\/event\/\d+\/$|upcoming_v3\/d\//.test(u))).toEqual([]);
      expect(calls.length).toBeLessThanOrEqual(12);
    });

    it('prints the palace context and data strings when the dataset has no venues', async () => {
      dataset = { events: [{ id: 3353, name: 'Барилдаан', eds: [{ id: 14052, date: '2026-11-29T13:00:00+08:00' }] }] };
      const out = await run({ method: 'GET', headers: { authorization: 'Bearer cron-secret' } });
      const error = String(out.body.error);
      expect(out.body).toMatchObject({ ok: true });
      expect(error).toContain('[Байршлын схем — palace эх сурвалж]');
      expect(error).toContain('baseUrl: ticket.mn/v1');
      expect(error).toContain('home chunks: home-shared-2.js');
      expect(error).toContain('GET cdna.germedia.uk/front_v3/x/data/home.json → 200 | events | items:1');
      expect(error).toContain('— home: palace-ийн өмнөх 600 тэмдэгт:');
      expect(error).toContain('const r=await fetch(`${Dt}home.json`)');
      expect(error).toContain('— home: .json / upcoming / files / fetch( / API зам:');
      expect(error).toContain('fetch(`${Dt}home.json`)');
      expect(error).toContain('GET ticket.mn/v1/upcoming_v3/d/14052/ (date id) → 404');
    });
  });

  it('logs a diagnostic when the home page is blocked', async () => {
    homeStatus = 403;
    const out = await run({ method: 'GET', headers: { authorization: 'Bearer cron-secret' } });
    expect(out.body.ok).toBe(false);
    expect(String(out.body.error)).toContain('HTTP 403');
    const sync = rpcCalls.find((c) => c.fn === 'ubzamch_sync_events')!;
    expect(sync.args.p_events).toEqual([]);
    expect(String(sync.args.p_error)).toContain('HTTP 403');
  });
});
