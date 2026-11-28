/**
 * Тээврийн сайтуудыг (УБТЗ, АТҮТ) зөвхөн УНШИЖ танилцах оношилгооны цэвэр функцүүд.
 * Өгөгдлийн санд юу ч бичихгүй; сүлжээний дуудлага энд байхгүй.
 */
import { decode, textOf } from './_cinemaRead.js';
import { apiHints } from './_cinemaSite.js';

/** Нэвтрэлт, захиалга, суудал, төлбөр, тасалбар, зорчигчийн замд огт хүрэхгүй. */
export const TRANSPORT_PRIVATE = /login|logout|auth|token|otp|password|register|signup|user|profile|account|order|payment|pay|cart|checkout|invoice|qpay|bank|wallet|seat|booking|book|purchase|refund|admin|upload|verify|ticket|passenger/i;
const TRANSPORT_HINT = /schedule|timetable|station|route|trip|direction|train|bus|depart|arriv|stop|city|aimag|чиглэл|хуваарь|буудал|өртөө/i;

export interface ProbeSite {
  label: string;
  base: string;
  hostSuffix: string;
}

export const PROBE_SITES: ProbeSite[] = [
  { label: 'UBTZ', base: 'https://eticket.ubtz.mn', hostSuffix: 'ubtz.mn' },
  { label: 'Transdep', base: 'https://eticket.transdep.mn', hostSuffix: 'transdep.mn' },
];

export function detectFramework(html: string): string {
  if (/self\.__next_f\.push/.test(html) && !/__NEXT_DATA__/.test(html)) return 'Next.js (App Router)';
  if (/__NEXT_DATA__|\/_next\//.test(html)) return 'Next.js';
  if (/__NUXT__|\/_nuxt\//.test(html)) return 'Nuxt';
  if (/ng-version|ng-app|<app-root/.test(html)) return 'Angular';
  if (/__VIEWSTATE|\.aspx|__RequestVerificationToken/.test(html)) return 'ASP.NET';
  if (/wp-content|wp-includes|wp-json/.test(html)) return 'WordPress';
  if (/name=["']csrf-token["']|laravel_session|wire:id|livewire/.test(html)) return 'Laravel';
  const thin = textOf(html).length < 400;
  if (/data-v-[0-9a-f]{6,}|<div[^>]+id=["']app["']|chunk-vendors|\/js\/app\.[0-9a-f]+\.js/.test(html)) return thin ? 'Vue SPA' : 'Vue';
  if (/<div[^>]+id=["']root["']|\/static\/js\/main\.[0-9a-f]+/.test(html)) return thin ? 'React SPA' : 'React';
  return thin ? 'SPA (агуулга JS-ээр ачаалагддаг)' : 'SSR HTML';
}

/** Cloudflare / WAF серверийн хүсэлтийг хаасан эсэх. Хаагаагүй бол null. */
export function wafVerdict(status: number | string, headers: { server?: string | null; cfRay?: string | null }, body: string): string | null {
  const cf = /cloudflare/i.test(headers.server ?? '') || !!headers.cfRay;
  const challenge = /Just a moment|Attention Required|cf-browser-verification|challenge-platform|cf-chl|Access denied|Request blocked|captcha/i.test(body.slice(0, 6000));
  if (typeof status === 'number' && [403, 429, 503].includes(status)) return `${cf ? 'Cloudflare' : 'WAF / сервер'} хаасан (HTTP ${status}${challenge ? ', challenge хуудас' : ''})`;
  if (challenge && textOf(body).length < 1500) return `${cf ? 'Cloudflare' : 'WAF'} challenge хуудас буцаасан`;
  return null;
}

/** robots.txt-ийн `User-agent: *` хэсгийн товч: Disallow / Allow дүрмүүд. */
export function robotsSummary(status: number | string, robots: string): string {
  if (status !== 200 || /<html/i.test(robots)) return `байхгүй (HTTP ${status})`;
  let applies = false;
  const rules: string[] = [];
  for (const raw of robots.split('\n')) {
    const line = raw.split('#')[0].trim();
    const i = line.indexOf(':');
    if (i < 0) continue;
    const key = line.slice(0, i).trim().toLowerCase();
    const value = line.slice(i + 1).trim();
    if (key === 'user-agent') applies = value === '*';
    else if (applies && (key === 'disallow' || key === 'allow')) rules.push(`${key === 'allow' ? 'Allow' : 'Disallow'}: ${value || '(хоосон)'}`);
  }
  return rules.length ? rules.slice(0, 6).join(', ') + (rules.length > 6 ? ` … (+${rules.length - 6})` : '') : '* -д дүрэмгүй (бүгд зөвшөөрөгдсөн)';
}

/** Шалгах 1–2 үндсэн JS chunk (тухайн сайтын хостоос; vendor / polyfill биш). */
export function appScripts(html: string, base: string, hostSuffix: string, cap = 2): string[] {
  const urls: string[] = [];
  for (const m of html.matchAll(/<script\b[^>]*\bsrc=["']?([^"'\s>]+\.m?js(?:\?[^"'\s>]*)?)/gi)) {
    try {
      const u = new URL(decode(m[1]), base);
      if (!(u.hostname === hostSuffix || u.hostname.endsWith(`.${hostSuffix}`))) continue;
      if (TRANSPORT_PRIVATE.test(u.pathname) || /polyfill|webpack|framework|vendor|runtime|gtm|analytics|jquery|bootstrap/i.test(u.pathname)) continue;
      if (!urls.includes(u.toString())) urls.push(u.toString());
    } catch {
      /* буруу URL */
    }
  }
  const rank = (u: string) => (/\/(?:main|app|index|_app|page|layout)[.-]|pages\/_app|app\/page|app\/layout/i.test(u) ? 0 : 1);
  return urls.sort((a, b) => rank(a) - rank(b)).slice(0, cap);
}

/** Нийтийн хуваарь / өртөө / чиглэлийн API зам ба суурь URL-ууд (зөвхөн жагсаана, дуудахгүй). */
export function transportApis(text: string, cap = 12): string[] {
  const out = new Set(apiHints(text, cap, TRANSPORT_PRIVATE, TRANSPORT_HINT));
  for (const m of text.matchAll(/(?:baseURL|baseUrl|BASE_URL|API_URL|apiUrl|API_BASE|VUE_APP_\w+|NEXT_PUBLIC_\w+|REACT_APP_\w+)["']?\s*[:=]\s*["'`](https?:\/\/[^"'`\s]{4,100}|\/[^"'`\s]{1,60})["'`]/g)) {
    if (!TRANSPORT_PRIVATE.test(m[1].replace(/^https?:\/\/[^/]+/, ''))) out.add(`base=${m[1]}`);
  }
  return [...out].sort((a, b) => Number(b.startsWith('base=')) - Number(a.startsWith('base=')) || Number(TRANSPORT_HINT.test(b)) - Number(TRANSPORT_HINT.test(a))).slice(0, cap);
}

export interface ProbeReport {
  label: string;
  requests: string[];
  framework: string;
  waf: string | null;
  robots: string;
  apis: string[];
  snippet: string;
}

export function formatProbe(r: ProbeReport, limit: number): string {
  return [
    `[${r.label} оношилгоо]`,
    ...r.requests,
    `Төрөл: ${r.framework}`,
    `WAF: ${r.waf ?? 'хаагаагүй'}`,
    `robots.txt: ${r.robots}`,
    `Нийтийн API / суурь URL: ${r.apis.join(' ; ') || 'олдсонгүй'}`,
    'Хэсэг:',
    r.snippet,
  ]
    .join('\n')
    .slice(0, limit);
}
