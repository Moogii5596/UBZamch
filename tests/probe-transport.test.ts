import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import handler from '../api/probe-transport';
import { ajaxUrls, appScripts, detectFramework, listForms, listSelects, wafVerdict } from '../api/_probe';
import { html, run, stubWorld, unstubWorld, type World } from './helpers';

const BUS = 'https://eticket.transdep.mn';
const HEADER = '<header><nav>Нүүр Чиглэл Тусламж</nav></header>'.repeat(20);
const HOME = `<html><head><meta name="csrf-token" content="x"><script src="/js/jquery.min.js"></script><script src="/js/custom.js"></script><script src="/js/passenger.js"></script><script src="https://cdn.x.com/a.js"></script></head><body>${HEADER}
<form id="searchForm" action="/schedule/search" method="get">
  <select name="from_stop"><option value="">Хаанаас</option><option value="1">Улаанбаатар (Драгон)</option><option value="2">Улаанбаатар (Тэнгэр плаза)</option><option value="15">Дархан</option></select>
  <select name="to_stop"><option value="">Хаашаа</option><option value="15">Дархан<option value="23">Эрдэнэт</select>
  <input type="date" name="date"><input type="hidden" name="_csrf" value="abc"><select name="lang"><option value="mn">MN</option><option value="en">EN</option></select>
</form>
<form action="/auth/login" method="post"><input name="phone"><input name="password" type="password"></form>
<form action="/payment/check" method="post"><input name="invoice"></form>
<script>
  $.get('/api/stops/list', cb); $.ajax({ type: 'POST', url: '/direction/find', data: d });
  fetch("/api/schedule?from=" + a); $.post("/order/create", x); axios.get('/api/seat/map');
  var a = "/api/passenger/add", b = '/css/site.css';
</script></body></html>`;

describe('/api/probe-transport (eticket.transdep.mn only)', () => {
  let w: World;
  beforeEach(() => {
    w = stubWorld([BUS]);
    w.site = {
      '/robots.txt': () => new Response('User-agent: *\nAllow: /\n', { status: 200, headers: { 'content-type': 'text/plain' } }),
      '/': () => html(HOME),
      '/js/custom.js': () => new Response('$.getJSON("/route/timetable/" + id); $.ajax({url:"/api/station/arrivals",method:"GET"}); $.post("/auth/token")', { status: 200, headers: { 'content-type': 'application/javascript' } }),
    };
  });
  afterEach(unstubWorld);

  it('requires the admin PIN (or cron secret) and makes no request without it', async () => {
    expect((await run(handler, { method: 'GET' })).status).toBe(401);
    expect((await run(handler, { method: 'POST', body: { adminPin: '000000' } })).status).toBe(401);
    expect(w.outbound).toHaveLength(0);
  });

  it('lists forms, dropdown options and public AJAX URLs — read-only, no UBTZ, no database writes', async () => {
    const out = await run(handler, { method: 'POST', body: { adminPin: '221617' } });
    const text = String(out.body.error);
    expect(out.body).toMatchObject({ ok: true, status: 'probe', upserted: 0, requests: 3 });
    expect(w.rpcCalls.map((c) => c.fn)).toEqual(['ubzamch_admin_ping']);
    expect(w.outbound.map((o) => o.url)).toEqual([`${BUS}/robots.txt`, `${BUS}/`, `${BUS}/js/custom.js`]);
    expect(w.outbound.every((o) => o.method === 'GET')).toBe(true);
    expect(text).not.toMatch(/ubtz/i);

    expect(text).toContain('[Transdep оношилгоо]');
    expect(text).toContain('Төрөл: Laravel | WAF: хаагаагүй');
    expect(text).toContain('Form (1, хувийн 2-г алгассан):');
    expect(text).toContain('- GET /schedule/search #searchForm [from_stop▾, to_stop▾, date, _csrf(hidden), lang▾]');
    expect(text).toContain('- from_stop (4): =Хаанаас | 1=Улаанбаатар (Драгон) | 2=Улаанбаатар (Тэнгэр плаза) | 15=Дархан');
    expect(text).toContain('- to_stop (3): =Хаашаа | 15=Дархан | 23=Эрдэнэт');
    for (const u of ['$.get /api/stops/list', '$.ajax /direction/find', 'fetch /api/schedule?from=', '$.getJSON /route/timetable/', '$.ajax /api/station/arrivals']) expect(text).toContain(`- ${u}`);
    expect(text).not.toMatch(/order\/create|seat\/map|passenger|auth\/|payment|password|site\.css/);
    expect(text.length).toBeLessThanOrEqual(3000);
  });

  it('never fetches more than 4 pages, a private script, or any discovered AJAX URL', async () => {
    w.site['/'] = () => html(HOME.replace('<script src="/js/custom.js"></script>', Array.from({ length: 6 }, (_, i) => `<script src="/js/page${i}.js"></script>`).join('')));
    await run(handler, { method: 'POST', body: { adminPin: '221617' } });
    expect(w.outbound).toHaveLength(4);
    expect(w.outbound.some((o) => /passenger|jquery|api\/|schedule|auth|login|order|seat|payment/.test(o.url.replace(BUS, '')))).toBe(false);
  });

  it('reports a WAF block or a robots.txt ban instead of reading further', async () => {
    w.site['/'] = () => new Response('<title>Just a moment...</title>', { status: 403, headers: { 'content-type': 'text/html', server: 'cloudflare' } });
    expect(String((await run(handler, { method: 'POST', body: { adminPin: '221617' } })).body.error)).toContain('WAF: Cloudflare хаасан (HTTP 403, challenge хуудас)');
    w.outbound.length = 0;
    w.site['/robots.txt'] = () => new Response('User-agent: *\nDisallow: /\n', { status: 200 });
    const out = await run(handler, { method: 'POST', body: { adminPin: '221617' } });
    expect(w.outbound.map((o) => o.url)).toEqual([`${BUS}/robots.txt`]);
    expect(String(out.body.error)).toContain('robots.txt нүүр хуудсыг хориглосон тул цааш уншаагүй.');
  });
});

describe('probe helpers', () => {
  it('detects common frameworks and WAF blocks', () => {
    expect(detectFramework('<script id="__NEXT_DATA__">{}</script>')).toBe('Next.js');
    expect(detectFramework('<script>window.__NUXT__={}</script>')).toBe('Nuxt');
    expect(detectFramework('<input name="__VIEWSTATE">')).toBe('ASP.NET');
    expect(detectFramework('<div id="app"></div><script src="/js/app.1a2b3c4d.js"></script>')).toBe('Vue SPA');
    expect(detectFramework('<div id="root"></div><script src="/static/js/main.abc123.js"></script>')).toBe('React SPA');
    expect(detectFramework(`<main>${'текст '.repeat(100)}</main>`)).toBe('SSR HTML');
    expect(wafVerdict(200, { server: 'nginx' }, '<html>ok</html>')).toBeNull();
    expect(wafVerdict(403, { server: 'nginx' }, 'Forbidden')).toBe('WAF / сервер хаасан (HTTP 403)');
  });

  it('caps dropdown samples at 15 options and puts origin / destination selects first', () => {
    const many = `<select name="lang"><option value="mn">MN<option value="en">EN</select><select id="aimag_to">${Array.from({ length: 30 }, (_, i) => `<option value="${i}">Газар ${i}</option>`).join('')}</select>`;
    const [first, second] = listSelects(many);
    expect(first.startsWith('aimag_to (30): 0=Газар 0 | 1=Газар 1')).toBe(true);
    expect(first.split(' | ')).toHaveLength(15);
    expect(second).toBe('lang (2): mn=MN | en=EN');
    expect(listForms('<form><input name="q"></form>')).toEqual({ forms: ['GET (action байхгүй) [q]'], skipped: 0 });
  });

  it('extracts AJAX URLs and same-host app scripts, never private ones', () => {
    expect(ajaxUrls('axios.post("/api/route/search", q); const s = "/schedule/list"; $.get("/login")')).toEqual(['axios.post /api/route/search', 'зам /schedule/list']);
    expect(appScripts('<script src=/js/app.1.js></script><script src="https://cdn.x.com/a.js"></script><script src="/js/vendor.js"></script><script src="/js/seat-map.js"></script>', `${BUS}/`, 'transdep.mn')).toEqual([`${BUS}/js/app.1.js`]);
  });
});
