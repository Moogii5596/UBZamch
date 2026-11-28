// УБТЗ eticket.ubtz.mn-ээс Улаанбаатар өртөөнд ИРЭХ зорчигчийн галт тэрэгний хуваарийг татна.
// Гадаад IP-г хаадаг тул Монгол дахь компьютероос ажиллуулна:  node scripts/scrape-ubtz.mjs [days=14]
// Түүхий хариуг scripts/ubtz-raw/ доор хадгална.
//
// Олдсон endpoint-ууд (Playwright network-оос):
//   GET  /gettostationsWeb/{fromId}      → хүрэх өртөөнүүд (JSON)
//   GET  /getdates/{fromId}/{toId}       → аялал байгаа огноо (JSON)
//   POST /searchtrain  _token,from_st,to_st,vdate(YYYY-MM-DD, гарах өртөөний огноо) → HTML карт
//   GET  /getvoyagestops/{voyageId}      → маршрутын зогсоол, ARR_TIME/DEP_TIME (JSON)
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = 'https://eticket.ubtz.mn';
const UB = 37;
const DAYS = Number(process.argv[2] ?? 14);
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'ubtz-raw');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const cookies = new Map();
function keepCookies(res) {
  for (const c of res.headers.getSetCookie?.() ?? []) {
    const [kv] = c.split(';');
    const i = kv.indexOf('=');
    cookies.set(kv.slice(0, i), kv.slice(i + 1));
  }
}
const cookieHeader = () => [...cookies].map(([k, v]) => `${k}=${v}`).join('; ');

async function req(url, init = {}) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(BASE + url, {
        ...init,
        headers: { 'User-Agent': 'Mozilla/5.0 (schedule research)', Cookie: cookieHeader(), ...(init.headers ?? {}) },
        redirect: 'manual',
      });
      keepCookies(res);
      if (res.status >= 500 && attempt < 3) throw new Error(`HTTP ${res.status}`);
      return res;
    } catch (e) {
      if (attempt >= 3) throw e;
      await sleep(1500 * attempt);
    }
  }
}
const getJson = async (url) => (await req(url, { headers: { 'X-Requested-With': 'XMLHttpRequest' } })).json();

const decode = (s) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#039;/g, "'").replace(/\s+/g, ' ').trim();

function parseCards(html) {
  const cards = [];
  const parts = html.split('<div class="card shadow-lg border-0 mb-4">').slice(1);
  for (const p of parts) {
    const title = p.match(/<h5 class="mb-1">([\s\S]*?)<\/h5>/);
    const kind = p.match(/<small class="text-muted">([\s\S]*?)<\/small>/);
    const times = [...p.matchAll(/fs-5">(\d\d:\d\d)<\/div>\s*<div class="fs-6">([\s\S]*?)<\/div>\s*<small>([\d-]+)<\/small>/g)];
    const vid = p.match(/getMarshrut\((\d+)\)/);
    const dist = p.match(/Аялах зай:\s*<strong>([^<]*)<\/strong>/);
    const dur = p.match(/Аяллын хугацаа:\s*<strong>([^<]*)<\/strong>/);
    if (!title || times.length < 2 || !vid) continue;
    const t = decode(title[1]);
    const m = t.match(/^(\S+)\s+(.*)$/);
    cards.push({
      voyageId: Number(vid[1]),
      trainNo: m ? m[1] : t,
      routeName: m ? m[2] : '',
      kind: kind ? decode(kind[1]) : null,
      dep: { time: times[0][1], station: decode(times[0][2]), date: times[0][3] },
      arr: { time: times[1][1], station: decode(times[1][2]), date: times[1][3] },
      distance: dist ? decode(dist[1]) : null,
      duration: dur ? decode(dur[1]) : null,
    });
  }
  return cards;
}

async function main() {
  await mkdir(path.join(OUT, 'search'), { recursive: true });
  await mkdir(path.join(OUT, 'stops'), { recursive: true });

  const home = await (await req('/')).text();
  const token = home.match(/name="_token" value="([^"]+)"/)?.[1];
  if (!token) throw new Error('CSRF token олдсонгүй — сайт хаасан эсвэл бүтэц өөрчлөгдсөн байж магадгүй');
  const sel = home.match(/id="from_st"[\s\S]*?<\/select>/)[0];
  const stations = [...sel.matchAll(/value="(\d+)"[^>]*>([^<]*)/g)].map(([, id, name]) => ({ id: Number(id), name: decode(name) }));
  await writeFile(path.join(OUT, 'stations.json'), JSON.stringify(stations, null, 2));
  console.log(`${stations.length} өртөө`);

  // 1) Аль өртөөнөөс УБ руу аялал байгааг getdates-ээр шүүнэ.
  const origins = [];
  for (const st of stations) {
    if (st.id === UB) continue;
    const dates = await getJson(`/getdates/${st.id}/${UB}`).catch(() => []);
    if (Array.isArray(dates) && dates.length) origins.push({ ...st, dates: dates.map((d) => d.ORDERBY) });
    await sleep(120);
  }
  await writeFile(path.join(OUT, 'origins.json'), JSON.stringify(origins, null, 2));
  console.log(`УБ руу аялалтай ${origins.length} өртөө: ${origins.map((o) => o.name).join(', ')}`);

  // 2) Өртөө × өдөр бүрээр хайна (гарах өртөөний огноо).
  const today = new Date();
  const days = [...Array(DAYS)].map((_, i) => {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
  const voyages = new Map();
  const searches = [];
  for (const o of origins) {
    for (const day of days) {
      if (!o.dates.includes(day)) { searches.push({ fromId: o.id, from: o.name, date: day, cards: [], note: 'getdates-д байхгүй' }); continue; }
      const body = new URLSearchParams({ _token: token, from_st: String(o.id), to_st: String(UB), vdate: day });
      let res = await req('/searchtrain', { method: 'POST', body, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
      // POST → 302 → GET /search (сесс дээр хадгалсан үр дүн)
      const loc = res.headers.get('location');
      if (res.status === 302 && loc) res = await req(loc.replace(BASE, ''));
      const html = await res.text();
      const cards = parseCards(html);
      searches.push({ fromId: o.id, from: o.name, date: day, status: res.status, cards });
      await writeFile(path.join(OUT, 'search', `${o.id}_${day}.json`), JSON.stringify({ fromId: o.id, from: o.name, date: day, status: res.status, cards }, null, 2));
      for (const c of cards) if (!voyages.has(c.voyageId)) voyages.set(c.voyageId, c);
      process.stdout.write(`${o.name} ${day}: ${cards.length}  \r`);
      await sleep(250);
    }
  }
  console.log(`\n${voyages.size} давтагдашгүй voyage`);

  // 3) Voyage бүрийн бүтэн маршрут.
  const result = [];
  for (const [vid, c] of voyages) {
    const stops = await getJson(`/getvoyagestops/${vid}`).catch(() => null);
    await writeFile(path.join(OUT, 'stops', `${vid}.json`), JSON.stringify(stops, null, 2));
    result.push({ ...c, stops });
    await sleep(150);
  }
  await writeFile(path.join(OUT, 'voyages.json'), JSON.stringify(result, null, 2));
  await writeFile(path.join(OUT, 'meta.json'), JSON.stringify({ scrapedAt: new Date().toISOString(), days, origins: origins.length, searches: searches.length, voyages: result.length }, null, 2));
  console.log('Дууслаа →', OUT);
}

main().catch((e) => { console.error(e); process.exit(1); });
