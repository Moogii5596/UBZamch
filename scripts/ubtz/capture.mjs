/**
 * eticket.ubtz.mn-ийн хуваарийг ГАРААР татах скрипт (автомат биш, cron-гүй).
 * Сайт гадаад IP-г хаадаг тул Монголд байгаа компьютер дээрээ ажиллуулна.
 *
 * Нэг удаа суулгах:
 *   npm install --no-save playwright
 *   npx playwright install chromium
 *
 * Ажиллуулах:
 *   node scripts/ubtz/capture.mjs            ← браузер нээгдэнэ, та УБ руу ирэх хайлтуудаа хийнэ
 *   node scripts/ubtz/capture.mjs --analyze  ← хамгийн сүүлд хадгалсныг дахин шинжилнэ (браузер нээхгүй)
 *
 * Үр дүн: scripts/ubtz-raw/<огноо-цаг>/ — түүхий JSON, rows.csv, report.md
 */
import { mkdirSync, readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';
import { analyze, extractAll, toCsv, toMarkdown } from './extract.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', 'ubtz-raw');
const SITE = 'https://eticket.ubtz.mn/';

function report(dir) {
  const captures = readdirSync(dir)
    .filter((f) => /^\d+\.json$/.test(f))
    .sort()
    .map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')));
  const rows = extractAll(captures);
  const result = analyze(rows);
  writeFileSync(join(dir, 'rows.csv'), toCsv(rows));
  writeFileSync(join(dir, 'analysis.json'), JSON.stringify(result, null, 2));
  const md = toMarkdown(result, rows.length);
  writeFileSync(join(dir, 'report.md'), md);
  console.log(`\n${captures.length} JSON хариу · ${rows.length} мөр олдсон\n`);
  console.log(md);
  console.log(`Файлууд: ${dir}`);
}

if (process.argv.includes('--analyze')) {
  const dirs = existsSync(ROOT) ? readdirSync(ROOT).sort() : [];
  if (!dirs.length) {
    console.error('Хадгалсан өгөгдөл алга. Эхлээд --analyze-гүйгээр ажиллуулна уу.');
    process.exit(1);
  }
  report(join(ROOT, dirs[dirs.length - 1]));
  process.exit(0);
}

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  console.error('playwright суугаагүй байна. Эхлээд:\n  npm install --no-save playwright\n  npx playwright install chromium');
  process.exit(1);
}

const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const dir = join(ROOT, stamp);
mkdirSync(dir, { recursive: true });

const browser = await chromium.launch({ headless: false });
const page = await browser.newPage();
let n = 0;

page.on('response', async (res) => {
  const type = res.headers()['content-type'] ?? '';
  const req = res.request();
  if (!['xhr', 'fetch', 'document'].includes(req.resourceType())) return;
  let body;
  try {
    const text = await res.text();
    if (!type.includes('json') && !/^\s*[[{]/.test(text)) return;
    body = JSON.parse(text);
  } catch {
    return;
  }
  n += 1;
  const file = join(dir, `${String(n).padStart(4, '0')}.json`);
  writeFileSync(file, JSON.stringify({ url: res.url(), method: req.method(), postData: req.postData(), status: res.status(), body }, null, 2));
  console.log(`  [${n}] ${req.method()} ${res.url().slice(0, 110)}`);
});

await page.goto(SITE, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch((e) => {
  console.error(`Сайт нээгдсэнгүй: ${e.message}`);
});

console.log(`
Браузер нээгдлээ. Одоо:
  1. Янз бүрийн чиглэлээс (Замын-Үүд, Сүхбаатар, Дархан, Эрдэнэт, Сайншанд, Чойр …) → Улаанбаатар руу хайна уу.
  2. Огноогоо солиод ирэх 14 хоногийн өдөр бүрээр давтаж хайна уу (гарагийн ялгааг харахын тулд).
  3. Дуусаад энд Enter дарна уу (эсвэл браузераа хаана уу).
`);

await new Promise((resolve) => {
  const rl = createInterface({ input: process.stdin });
  rl.once('line', () => { rl.close(); resolve(); });
  browser.on('disconnected', () => { rl.close(); resolve(); });
});
await browser.close().catch(() => {});
report(dir);
