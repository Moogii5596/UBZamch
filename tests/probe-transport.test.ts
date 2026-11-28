import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import handler from '../api/probe-transport';
import { appScripts, detectFramework, robotsSummary, transportApis, wafVerdict } from '../api/_probe';
import { html, run, stubWorld, unstubWorld, type World } from './helpers';

const UBTZ = 'https://eticket.ubtz.mn';
const BUS = 'https://eticket.transdep.mn';

describe('/api/probe-transport', () => {
  let w: World;
  beforeEach(() => {
    w = stubWorld([UBTZ, BUS]);
    w.site = {
      [`${UBTZ}/robots.txt`]: () => new Response('User-agent: *\nDisallow: /mn/order\nDisallow: /api/private\n', { status: 200, headers: { 'content-type': 'text/plain' } }),
      [`${UBTZ}/`]: () => html('<div id="app"></div><script src="/js/chunk-vendors.1a.js"></script><script src="/js/app.9f3c2b1a.js"></script><script src="/js/passenger.1.js"></script>'),
      [`${UBTZ}/js/app.9f3c2b1a.js`]: () => new Response('axios.create({baseURL:"https://eticket.ubtz.mn/api"});get("/api/v1/schedule/stations");get("/api/v1/train/timetable");post("/api/v1/order/create");get("/api/v1/passenger/list");get("/api/v1/ticket/print")', { status: 200, headers: { 'content-type': 'application/javascript' } }),
      [`${BUS}/robots.txt`]: () => new Response('', { status: 404 }),
      [`${BUS}/`]: () => new Response('<html><title>Just a moment...</title><div class="cf-browser-verification"></div></html>', { status: 403, headers: { 'content-type': 'text/html', server: 'cloudflare', 'cf-ray': 'abc' } }),
    };
  });
  afterEach(unstubWorld);

  it('requires the admin PIN (or cron secret) and makes no request without it', async () => {
    expect((await run(handler, { method: 'GET' })).status).toBe(401);
    expect((await run(handler, { method: 'POST', body: { adminPin: '000000' } })).status).toBe(401);
    expect(w.outbound).toHaveLength(0);
  });

  it('returns both diagnostic blocks, read-only, with no database writes', async () => {
    const out = await run(handler, { method: 'POST', body: { adminPin: '221617' } });
    const text = String(out.body.error);
    expect(out.body).toMatchObject({ ok: true, status: 'probe', upserted: 0, requests: 5 });
    expect(w.rpcCalls.map((c) => c.fn)).toEqual(['ubzamch_admin_ping']); // синкийн RPC дуудагдаагүй

    expect(text).toContain('[UBTZ оношилгоо]');
    expect(text).toContain('GET eticket.ubtz.mn/robots.txt → 200 | text/plain');
    expect(text).toContain('Төрөл: Vue SPA');
    expect(text).toContain('WAF: хаагаагүй');
    expect(text).toContain('robots.txt: Disallow: /mn/order, Disallow: /api/private');
    expect(text).toContain('base=https://eticket.ubtz.mn/api');
    expect(text).toContain('/api/v1/schedule/stations');
    expect(text).toContain('/api/v1/train/timetable');
    expect(text).not.toMatch(/order\/create|passenger\/list|ticket\/print/);

    expect(text).toContain('[Transdep оношилгоо]');
    expect(text).toContain('GET eticket.transdep.mn/ → 403 | text/html');
    expect(text).toContain('WAF: Cloudflare хаасан (HTTP 403, challenge хуудас)');
    expect(text).toContain('robots.txt: байхгүй (HTTP 404)');
    expect(text.length).toBeLessThanOrEqual(3500);
  });

  it('makes at most 4 polite GETs per site and never touches private paths', async () => {
    w.site[`${BUS}/`] = () => html(`<div id="root"></div>${Array.from({ length: 6 }, (_, i) => `<script src="/static/js/chunk${i}.js"></script>`).join('')}<script src="/static/js/ticket.js"></script><script src="/login.js"></script>`);
    await run(handler, { method: 'POST', body: { adminPin: '221617' } });
    for (const origin of [UBTZ, BUS]) {
      const mine = w.outbound.filter((o) => o.url.startsWith(origin));
      expect(mine.length).toBeLessThanOrEqual(4);
      expect(mine[0].url).toBe(`${origin}/robots.txt`);
    }
    expect(w.outbound.filter((o) => o.url.startsWith(BUS))).toHaveLength(4);
    expect(w.outbound.every((o) => o.method === 'GET')).toBe(true);
    expect(w.outbound.some((o) => /auth|login|order|seat|payment|ticket\.js|passenger/.test(o.url.replace('eticket.', '')))).toBe(false);
  });

  it('stops after robots.txt when the homepage is disallowed', async () => {
    w.site[`${UBTZ}/robots.txt`] = () => new Response('User-agent: *\nDisallow: /\n', { status: 200 });
    const out = await run(handler, { method: 'POST', body: { adminPin: '221617' } });
    expect(w.outbound.filter((o) => o.url.startsWith(UBTZ)).map((o) => o.url)).toEqual([`${UBTZ}/robots.txt`]);
    expect(String(out.body.error)).toContain('robots.txt нүүр хуудсыг хориглосон тул цааш уншаагүй.');
  });
});

describe('probe helpers', () => {
  it('detects common frameworks', () => {
    expect(detectFramework('<script id="__NEXT_DATA__">{}</script>')).toBe('Next.js');
    expect(detectFramework('<script>self.__next_f.push([1,"x"])</script>')).toBe('Next.js (App Router)');
    expect(detectFramework('<script>window.__NUXT__={}</script>')).toBe('Nuxt');
    expect(detectFramework('<app-root ng-version="17"></app-root>')).toBe('Angular');
    expect(detectFramework('<input name="__VIEWSTATE">')).toBe('ASP.NET');
    expect(detectFramework(`<meta name="csrf-token" content="x"><p>${'текст '.repeat(100)}</p>`)).toBe('Laravel');
    expect(detectFramework('<div id="app"></div><script src="/js/app.1a2b3c4d.js"></script>')).toBe('Vue SPA');
    expect(detectFramework('<div id="root"></div><script src="/static/js/main.abc123.js"></script>')).toBe('React SPA');
    expect(detectFramework(`<main>${'текст '.repeat(100)}</main>`)).toBe('SSR HTML');
  });

  it('recognises WAF blocks and summarises robots.txt', () => {
    expect(wafVerdict(200, { server: 'nginx' }, '<html>ok</html>')).toBeNull();
    expect(wafVerdict(403, { server: 'nginx' }, 'Forbidden')).toBe('WAF / сервер хаасан (HTTP 403)');
    expect(wafVerdict(200, { cfRay: 'x' }, '<title>Just a moment...</title>')).toBe('Cloudflare challenge хуудас буцаасан');
    expect(robotsSummary(200, 'User-agent: *\nAllow: /\n')).toBe('Allow: /');
    expect(robotsSummary(200, 'User-agent: Googlebot\nDisallow: /x\n')).toBe('* -д дүрэмгүй (бүгд зөвшөөрөгдсөн)');
    expect(robotsSummary(200, '<html>SPA</html>')).toBe('байхгүй (HTTP 200)');
  });

  it('lists public schedule APIs and base URLs, never private ones', () => {
    const js = 'const c={VUE_APP_API:"https://api.transdep.mn/v2"};f("/api/route/list");f("/api/schedule/search?from=1");f("/api/auth/login");f("/api/seat/lock");f("/api/payment/qpay")';
    const apis = transportApis(js);
    expect(apis[0]).toBe('base=https://api.transdep.mn/v2');
    expect(apis).toEqual(expect.arrayContaining(['/api/route/list', '/api/schedule/search?from=1']));
    expect(apis.join(' ')).not.toMatch(/auth|seat|payment/);
    expect(appScripts('<script src=/js/app.1.js></script><script src="https://cdn.x.com/a.js"></script><script src="/js/vendor.js"></script>', 'https://eticket.ubtz.mn/', 'ubtz.mn')).toEqual(['https://eticket.ubtz.mn/js/app.1.js']);
  });
});
