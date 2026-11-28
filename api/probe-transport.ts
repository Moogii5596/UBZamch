/**
 * /api/probe-transport — УБТЗ (eticket.ubtz.mn) ба АТҮТ (eticket.transdep.mn)-ийн сайтыг ЗӨВХӨН УНШИЖ
 * танилцах нэг удаагийн оношилгоо. Өгөгдлийн санд юу ч бичихгүй, cron-д ороогүй.
 *
 * Сайт бүрд дээд тал нь 4 GET: robots.txt → нүүр хуудас → (шаардлагатай бол) 1–2 үндсэн JS chunk.
 * Нэвтрэлт, захиалга, суудал, төлбөр, тасалбар, зорчигчийн замд хэзээ ч хүрэхгүй.
 * Эрх: cron secret эсвэл админ PIN (api/_sync.ts).
 */
import { UA, guard, type Req, type Res } from './_sync.js';
import { robotsAllows, textOf } from './_cinemaRead.js';
import { PROBE_SITES, appScripts, detectFramework, formatProbe, robotsSummary, transportApis, wafVerdict, type ProbeSite } from './_probe.js';

export const MAX_PER_SITE = 4;
const TOTAL_LIMIT = 3500;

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
      signal: AbortSignal.timeout(8000),
    });
    return { status: r.status, text: (await r.text()).slice(0, 3_000_000), contentType: r.headers.get('content-type') ?? '', server: r.headers.get('server'), cfRay: r.headers.get('cf-ray') };
  } catch (err) {
    return { status: err instanceof Error ? err.name : 'алдаа', text: '', contentType: '', server: null, cfRay: null };
  }
}

async function probeSite(site: ProbeSite, limit: number): Promise<{ text: string; requests: number }> {
  const short = (u: string) => u.replace(/^https?:\/\//, '');
  const requests: string[] = [];
  let count = 0;
  const fetchOne = async (url: string) => {
    count++;
    const g = await get(url);
    requests.push(`GET ${short(url)} → ${g.status}${g.contentType ? ` | ${g.contentType.split(';')[0]}` : ''}${g.text ? ` | ${g.text.length} тэмдэгт` : ''}${g.server ? ` | server: ${g.server}` : ''}`);
    return g;
  };

  const robotsPage = await fetchOne(`${site.base}/robots.txt`);
  const robots = robotsPage.status === 200 && !/<html/i.test(robotsPage.text) ? robotsPage.text : '';
  const report = { label: site.label, requests, framework: 'тодорхойгүй', waf: null as string | null, robots: robotsSummary(robotsPage.status, robotsPage.text), apis: [] as string[], snippet: '(хариу алга)' };

  if (!robotsAllows(robots, '/')) {
    report.snippet = 'robots.txt нүүр хуудсыг хориглосон тул цааш уншаагүй.';
    return { text: formatProbe(report, limit), requests: count };
  }
  const home = await fetchOne(`${site.base}/`);
  report.waf = wafVerdict(home.status, home, home.text);
  if (home.status === 200 && !report.waf) {
    report.framework = detectFramework(home.text);
    const apis = new Set(transportApis(home.text));
    // Нүүр хуудаснаас API олдоогүй бол 1–2 үндсэн JS chunk-аас хайна.
    if (apis.size < 3) {
      for (const src of appScripts(home.text, `${site.base}/`, site.hostSuffix)) {
        if (count >= MAX_PER_SITE) break;
        const u = new URL(src);
        if (!robotsAllows(robots, u.pathname)) continue;
        const js = await fetchOne(src);
        if (js.status === 200) for (const a of transportApis(js.text)) apis.add(a);
      }
    }
    report.apis = [...apis].slice(0, 14);
    const text = textOf(home.text).replace(/\n/g, ' ⏎ ');
    report.snippet = text.length >= 40 ? text.slice(0, 450) : home.text.replace(/\s+/g, ' ').slice(0, 450);
  } else if (home.text) {
    report.snippet = textOf(home.text).replace(/\n/g, ' ⏎ ').slice(0, 300);
  }
  return { text: formatProbe(report, limit), requests: count };
}

export default async function handler(req: Req, res: Res): Promise<void> {
  if (!(await guard(req, res))) return;
  const per = Math.floor((TOTAL_LIMIT - 2) / PROBE_SITES.length);
  const results = await Promise.all(
    PROBE_SITES.map((site) =>
      probeSite(site, per).catch((err) => ({ text: `[${site.label} оношилгоо]\nАлдаа: ${err instanceof Error ? err.message : String(err)}`, requests: 0 })),
    ),
  );
  res.status(200).json({
    ok: true,
    status: 'probe',
    upserted: 0,
    requests: results.reduce((n, r) => n + r.requests, 0),
    summary: 'Шалгалт дууслаа — доорх оношилгоог хуулж илгээнэ үү. Өгөгдлийн санд юу ч бичээгүй.',
    error: results.map((r) => r.text).join('\n\n').slice(0, TOTAL_LIMIT),
  });
}

