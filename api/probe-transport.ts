/**
 * /api/probe-transport — АТҮТ-ийн тасалбарын сайтыг (eticket.transdep.mn) ЗӨВХӨН УНШИЖ танилцах нэг удаагийн
 * оношилгоо: form-ууд, гарах / очих газрын dropdown, нийтийн чиглэл / хуваарийн AJAX URL-ууд.
 * Өгөгдлийн санд юу ч бичихгүй, cron-д ороогүй.
 *
 * Дээд тал нь 4 GET: robots.txt → нүүр хуудас → 1–2 ижил хостын JS файл. Олдсон AJAX URL-уудыг ДУУДАХГҮЙ;
 * нэвтрэлт, төлбөр, захиалга, суудал, зорчигчийн замд хэзээ ч хүрэхгүй.
 * Эрх: cron secret эсвэл админ PIN (api/_sync.ts).
 */
import { UA, guard, type Req, type Res } from './_sync.js';
import { robotsAllows } from './_cinemaRead.js';
import { TRANSDEP, ajaxUrls, appScripts, detectFramework, formatTransport, inlineScripts, listForms, listSelects, wafVerdict, type TransportReport } from './_probe.js';

export const MAX_REQUESTS = 4;

interface Got {
  status: number | string;
  text: string;
  contentType: string;
  server: string | null;
  cfRay: string | null;
}

async function get(url: string): Promise<Got> {
  try {
    const r = await fetch(url, {
      headers: { 'User-Agent': UA, Accept: 'text/html,application/json;q=0.9,*/*;q=0.8', 'Accept-Language': 'mn-MN,mn;q=0.9,en;q=0.6' },
      redirect: 'follow',
      signal: AbortSignal.timeout(12_000),
    });
    return { status: r.status, text: (await r.text()).slice(0, 3_000_000), contentType: r.headers.get('content-type') ?? '', server: r.headers.get('server'), cfRay: r.headers.get('cf-ray') };
  } catch (err) {
    return { status: err instanceof Error ? err.name : 'алдаа', text: '', contentType: '', server: null, cfRay: null };
  }
}

export default async function handler(req: Req, res: Res): Promise<void> {
  if (!(await guard(req, res))) return;
  const site = TRANSDEP;
  const short = (u: string) => u.replace(/^https?:\/\//, '');
  const report: TransportReport = { label: site.label, requests: [], framework: 'тодорхойгүй', waf: null, forms: [], skippedForms: 0, selects: [], ajax: [] };
  let count = 0;
  const fetchOne = async (url: string) => {
    count++;
    const g = await get(url);
    report.requests.push(`GET ${short(url)} → ${g.status}${g.contentType ? ` | ${g.contentType.split(';')[0]}` : ''}${g.text ? ` | ${g.text.length} тэмдэгт` : ''}`);
    return g;
  };

  try {
    const robotsPage = await fetchOne(`${site.base}/robots.txt`);
    const robots = robotsPage.status === 200 && !/<html/i.test(robotsPage.text) ? robotsPage.text : '';
    if (!robotsAllows(robots, '/')) {
      report.note = 'robots.txt нүүр хуудсыг хориглосон тул цааш уншаагүй.';
    } else {
      const home = await fetchOne(`${site.base}/`);
      report.waf = wafVerdict(home.status, home, home.text);
      if (home.status === 200 && !report.waf) {
        report.framework = detectFramework(home.text);
        const { forms, skipped } = listForms(home.text);
        report.forms = forms;
        report.skippedForms = skipped;
        report.selects = listSelects(home.text);
        const ajax = new Set(ajaxUrls(inlineScripts(home.text)));
        for (const src of appScripts(home.text, `${site.base}/`, site.hostSuffix)) {
          if (count >= MAX_REQUESTS) break;
          if (!robotsAllows(robots, new URL(src).pathname)) continue;
          const js = await fetchOne(src);
          if (js.status === 200) for (const a of ajaxUrls(js.text)) ajax.add(a);
        }
        report.ajax = [...ajax].slice(0, 18);
      }
    }
  } catch (err) {
    report.note = `Алдаа: ${err instanceof Error ? err.message : String(err)}`;
  }

  res.status(200).json({
    ok: true,
    status: 'probe',
    upserted: 0,
    requests: count,
    summary: 'Шалгалт дууслаа — доорх оношилгоог хуулж илгээнэ үү. Өгөгдлийн санд юу ч бичээгүй.',
    error: formatTransport(report),
  });
}
