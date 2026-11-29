// scripts/ubtz-raw/voyages.json-оос УБ-т ирэх галт тэрэг тус бүрийн гарагийн хүснэгт гаргана.
//   node scripts/analyze-ubtz.mjs   → scripts/ubtz-raw/analysis.json + консолд хүснэгт
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAW = path.join(path.dirname(fileURLToPath(import.meta.url)), 'ubtz-raw');
const voyages = JSON.parse(await readFile(path.join(RAW, 'voyages.json'), 'utf8'));
const meta = JSON.parse(await readFile(path.join(RAW, 'meta.json'), 'utf8'));

const WD = ['Ня', 'Да', 'Мя', 'Лх', 'Пү', 'Ба', 'Бя']; // getDay() дараалал
const isoDay = (d) => { const w = new Date(d + 'T00:00:00').getDay(); return w === 0 ? 7 : w; }; // 1=Да … 7=Ня

const trains = new Map();
for (const v of voyages) {
  const stops = Array.isArray(v.stops) ? v.stops : [];
  const ubStop = stops.find((s) => s.STOP_NAME === 'УЛААНБААТАР');
  const origin = stops[0]?.STOP_NAME ?? v.dep.station;
  const key = `${v.trainNo}|${origin}`;
  const t = trains.get(key) ?? { trainNo: v.trainNo, routeName: v.routeName, kind: v.kind, origin, originDep: stops[0]?.DEP_TIME, ubArr: new Set(), arrivals: [] };
  t.ubArr.add(ubStop?.ARR_TIME ?? v.arr.time);
  t.arrivals.push({ voyageId: v.voyageId, ubDate: v.arr.date, ubTime: ubStop?.ARR_TIME ?? v.arr.time });
  trains.set(key, t);
}

// Хайсан цонх: эхний гарах огнооноос +1 өдөр хүртэл ирэлт гарч болно; бүрэн хамрагдсан УБ-ийн огноонуудыг л тоолно.
const days = meta.days;
const fullDates = days.slice(1); // эхний өдөр өмнөх өдөр гарсан шөнийн галт тэрэг хайгдаагүй байж болно

const out = [];
for (const t of [...trains.values()].sort((a, b) => [...a.ubArr][0].localeCompare([...b.ubArr][0]))) {
  const dates = [...new Set(t.arrivals.map((a) => a.ubDate))].sort();
  const inWindow = dates.filter((d) => fullDates.includes(d));
  const byWd = Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((w) => [w, { possible: fullDates.filter((d) => isoDay(d) === w).length, runs: inWindow.filter((d) => isoDay(d) === w).length }]));
  const runWds = [1, 2, 3, 4, 5, 6, 7].filter((w) => byWd[w].runs > 0);
  const daily = inWindow.length === fullDates.length;
  const parity = !daily && inWindow.length && inWindow.every((d) => Number(d.slice(8)) % 2 === Number(inWindow[0].slice(8)) % 2)
    ? (Number(inWindow[0].slice(8)) % 2 === 0 ? 'тэгш' : 'сондгой') : null;
  out.push({ trainNo: t.trainNo, routeName: t.routeName, kind: t.kind, origin: t.origin, originDep: t.originDep, ubArrTimes: [...t.ubArr], ubDates: dates, daily, parity, weekdays: runWds, byWeekday: byWd });
}
await writeFile(path.join(RAW, 'analysis.json'), JSON.stringify({ window: fullDates, trains: out }, null, 2));

console.log(`УБ-т ирэх огнооны цонх: ${fullDates[0]} … ${fullDates.at(-1)} (${fullDates.length} өдөр)\n`);
console.log(['№', 'Гарах өртөө', 'Хөдлөх', 'УБ ирэх', 'Да', 'Мя', 'Лх', 'Пү', 'Ба', 'Бя', 'Ня', 'Дүгнэлт'].join('\t'));
for (const t of out) {
  const cells = [1, 2, 3, 4, 5, 6, 7].map((w) => `${t.byWeekday[w].runs}/${t.byWeekday[w].possible}`);
  const verdict = t.daily ? 'өдөр бүр' : t.parity ? `${t.parity} өдөр` : t.weekdays.length ? t.weekdays.map((w) => WD[w % 7]).join(',') : 'цонхонд байхгүй';
  console.log([t.trainNo, t.origin, t.originDep, t.ubArrTimes.join('/'), ...cells, verdict].join('\t'));
}
