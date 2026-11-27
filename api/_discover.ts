/**
 * SPA API-discovery: нүүр хуудас хоосон JS shell байвал bundle-аас API-ийн хаяг,
 * эвенттэй холбоотой endpoint-уудыг хайж, хүн уншихаар товч тайлан гаргана.
 * Цэвэр функцүүд — сүлжээний дуудлага sync-ticketmn.ts дотор хийгдэнэ.
 */

export interface BundleScan {
  apiUrls: string[];
  config: string[];
  endpoints: string[];
  hints: string[];
}

export interface DiscoveryInput {
  scripts: string[];
  sitemap: { status: number | string; urls: string[] };
  bundles: { url: string; status: number | string; bytes: number; truncated: boolean; scan: BundleScan | null }[];
}

const uniq = <T>(list: T[]) => [...new Set(list)];

/** HTML доторх <script src> болон modulepreload холбоосуудыг бүтэн URL болгоно. */
export function extractScriptUrls(html: string, base: string): string[] {
  const out: string[] = [];
  const re = /<script\b[^>]*\bsrc=["']([^"']+)["']|<link\b[^>]*\brel=["']modulepreload["'][^>]*\bhref=["']([^"']+)["']|<link\b[^>]*\bhref=["']([^"']+\.m?js[^"']*)["'][^>]*\brel=["']modulepreload["']/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const raw = m[1] ?? m[2] ?? m[3];
    try {
      out.push(new URL(raw, base).toString());
    } catch {
      /* буруу URL — алгасна */
    }
  }
  return uniq(out);
}

/** Аль script нь үндсэн апп bundle байх магадлалтайг эрэмбэлнэ (их оноо = түрүүнд). */
export function rankScripts(urls: string[], origin: string): string[] {
  const score = (u: string) => {
    let s = 0;
    if (u.startsWith(origin)) s += 4;
    if (/(?:^|[/_.-])(?:index|main|app|bundle|entry)[-_.]/i.test(u)) s += 3;
    if (/\/(?:assets|static|_next|_nuxt|js|build)\//i.test(u)) s += 1;
    if (/gtag|googletagmanager|analytics|facebook|fbevents|hotjar|clarity|recaptcha|polyfill|chat|pixel/i.test(u)) s -= 6;
    return s;
  };
  return [...urls].sort((a, b) => score(b) - score(a));
}

/** sitemap.xml-ээс <loc> URL-уудыг авна. */
export function extractSitemapUrls(xml: string, cap = 8): string[] {
  const out: string[] = [];
  const re = /<loc>\s*([^<\s]+)\s*<\/loc>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml)) && out.length < cap) out.push(m[1]);
  return out;
}

const NOISE = /w3\.org|schema\.org|reactjs\.org|react\.dev|github\.com|mozilla\.org|googleapis\.com\/css|fonts\.g|vuejs\.org|nextjs\.org|svelte\.dev|angular\.io|jquery|momentjs|localhost|example\.com|sentry\.io\/api\/\d/i;

/** JS bundle-ийн текстээс API-ийн суурь хаяг, тохиргоо, эвентийн endpoint-уудыг хайна. */
export function scanBundle(js: string): BundleScan {
  const clean = (s: string) => s.replace(/\\u002F/gi, '/').replace(/\\\//g, '/').replace(/[),;]+$/, '');

  const apiUrls = uniq(
    [
      ...(js.match(/https?:\/\/[a-z0-9.-]*ticket\.mn[^"'`\s\\<>]{0,120}/gi) ?? []),
      ...(js.match(/https?:\/\/[a-z0-9.-]+\.[a-z]{2,}[^"'`\s\\<>]{0,100}/gi) ?? []).filter((u) =>
        /api|graphql|backend|gateway|\/v\d\b|supabase|firebase|strapi|directus|hasura|wp-json/i.test(u),
      ),
    ]
      .map(clean)
      .filter((u) => !NOISE.test(u)),
  ).slice(0, 14);

  const config: string[] = [];
  const cfgRe = /\b(apiBase(?:Url|URL)?|baseURL|baseUrl|API_(?:URL|BASE|HOST|ENDPOINT)[A-Z_]*|(?:VITE|NEXT_PUBLIC|REACT_APP|NUXT_PUBLIC|VUE_APP)_[A-Z0-9_]+)["']?\s*[:=]\s*["'`]([^"'`]{1,110})["'`]/g;
  let m: RegExpExecArray | null;
  while ((m = cfgRe.exec(js)) && config.length < 12) {
    const entry = `${m[1]}=${clean(m[2])}`;
    if (!config.includes(entry)) config.push(entry);
  }

  const endpoints: string[] = [];
  const epRe = /["'`]((?:\/|api\/|v\d\/)[A-Za-z0-9_\-/.:{}$?=&[\]]{2,90})["'`]/g;
  while ((m = epRe.exec(js)) && endpoints.length < 400) {
    const p = m[1];
    if (!/event|show|performance|schedule|concert|ticket|session|venue|\/api\/|^api\/|graphql/i.test(p)) continue;
    if (/\.(?:js|css|png|jpe?g|svg|webp|gif|ico|woff2?|ttf|map|json|html?)(?:\?|$)/i.test(p)) continue;
    if (!endpoints.includes(p)) endpoints.push(p);
  }
  // Эвенттэй шууд холбоотойг түрүүнд.
  endpoints.sort((a, b) => Number(/event|show|performance|schedule/i.test(b)) - Number(/event|show|performance|schedule/i.test(a)));

  const hints: string[] = [];
  if (/graphql|gql`|apollo/i.test(js)) hints.push('GraphQL');
  if (/supabase\.co/i.test(js)) hints.push('Supabase');
  if (/firebaseio|firestore|firebaseapp/i.test(js)) hints.push('Firebase');
  if (/axios/i.test(js)) hints.push('axios');
  if (/__NEXT_DATA__|next\/router/i.test(js)) hints.push('Next.js');
  if (/__NUXT__|nuxt/i.test(js)) hints.push('Nuxt');
  if (/import\(["'`]\.\/[^"'`]+\.js["'`]\)|__vite__mapDeps|webpackChunk/i.test(js)) hints.push('lazy chunks (endpoint-ууд өөр файлд байж болно)');

  return { apiUrls, config, endpoints: endpoints.slice(0, 30), hints };
}

const short = (u: string) => u.replace(/^https?:\/\/(?:www\.)?ticket\.mn/i, '');

/** Тайланг ~1500 тэмдэгтэд багтаан, мөр мөрөөр форматлана. */
export function formatDiscovery(d: DiscoveryInput, limit = 1500): string {
  const lines: string[] = ['[SPA оношилгоо]'];
  lines.push(`sitemap.xml: ${d.sitemap.status}${d.sitemap.urls.length ? ` → ${d.sitemap.urls.slice(0, 5).map(short).join(', ')}` : ''}`);
  lines.push(`scripts(${d.scripts.length}): ${d.scripts.slice(0, 6).map(short).join(', ') || 'олдсонгүй'}`);
  for (const b of d.bundles) {
    lines.push(`bundle ${short(b.url)}: HTTP ${b.status}, ${Math.round(b.bytes / 1024)}KB${b.truncated ? ' (таслагдсан)' : ''}`);
    if (!b.scan) continue;
    if (b.scan.hints.length) lines.push(`  hints: ${b.scan.hints.join(', ')}`);
    if (b.scan.config.length) lines.push(`  config: ${b.scan.config.join(' ; ')}`);
    if (b.scan.apiUrls.length) lines.push(`  api urls: ${b.scan.apiUrls.join(' ; ')}`);
    lines.push(`  endpoints: ${b.scan.endpoints.join(' ; ') || 'олдсонгүй'}`);
  }
  const text = lines.join('\n');
  return text.length > limit ? `${text.slice(0, limit - 1)}…` : text;
}
