/**
 * АТҮТ-ийн тасалбарын сайтыг (eticket.transdep.mn) зөвхөн УНШИЖ танилцах оношилгооны цэвэр функцүүд:
 * хуудасны form-ууд, чиглэл / буудлын dropdown-ы утгууд, нийтийн AJAX URL-ууд.
 * Өгөгдлийн санд юу ч бичихгүй; сүлжээний дуудлага энд байхгүй.
 */
import { decode, textOf } from './_cinemaRead.js';

/** Нэвтрэлт, төлбөр, захиалга, суудал, зорчигчийн замыг жагсаахгүй, хэзээ ч дуудахгүй. */
export const TRANSPORT_PRIVATE = /login|logout|auth|token|otp|password|register|signup|profile|account|order|payment|pay|cart|checkout|invoice|qpay|bank|wallet|seat|booking|purchase|refund|admin|upload|verify|passenger/i;
const TRANSPORT_HINT = /\/api\/|schedule|route|direction|station|stop|timetable|trip|aimag|city|чиглэл|хуваарь|буудал/i;

export const TRANSDEP = { label: 'Transdep', base: 'https://eticket.transdep.mn', hostSuffix: 'transdep.mn' };

export function detectFramework(html: string): string {
  if (/self\.__next_f\.push/.test(html) && !/__NEXT_DATA__/.test(html)) return 'Next.js (App Router)';
  if (/__NEXT_DATA__|\/_next\//.test(html)) return 'Next.js';
  if (/__NUXT__|\/_nuxt\//.test(html)) return 'Nuxt';
  if (/ng-version|ng-app|<app-root/.test(html)) return 'Angular';
  if (/__VIEWSTATE|\.aspx|__RequestVerificationToken/.test(html)) return 'ASP.NET';
  if (/wp-content|wp-includes|wp-json/.test(html)) return 'WordPress';
  if (/name=["']csrf-token["']|name=["']_token["']|laravel_session|wire:id|livewire/.test(html)) return 'Laravel';
  const thin = textOf(html).length < 400;
  if (/data-v-[0-9a-f]{6,}|<div[^>]+id=["']app["']|chunk-vendors|\/js\/app\.[0-9a-f]+\.js/.test(html)) return thin ? 'Vue SPA' : 'Vue';
  if (/<div[^>]+id=["']root["']|\/static\/js\/main\.[0-9a-f]+/.test(html)) return thin ? 'React SPA' : 'React';
  return thin ? 'SPA (агуулга JS-ээр ачаалагддаг)' : 'SSR HTML';
}

/** Cloudflare / WAF серверийн хүсэлтийг хаасан эсэх. Хаагаагүй бол null. */
export function wafVerdict(status: number | string, headers: { server?: string | null; cfRay?: string | null }, body: string): string | null {
  const cf = /cloudflare/i.test(headers.server ?? '') || !!headers.cfRay;
  const challenge = /Just a moment|Attention Required|cf-browser-verification|challenge-platform|cf-chl|Access denied|Request blocked/i.test(body.slice(0, 6000));
  if (typeof status === 'number' && [403, 429, 503].includes(status)) return `${cf ? 'Cloudflare' : 'WAF / сервер'} хаасан (HTTP ${status}${challenge ? ', challenge хуудас' : ''})`;
  if (challenge && textOf(body).length < 1500) return `${cf ? 'Cloudflare' : 'WAF'} challenge хуудас буцаасан`;
  return null;
}

const attr = (tag: string, name: string): string | null => {
  const m = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag);
  return m ? decode(m[1] ?? m[2] ?? m[3] ?? '').trim() : null;
};

/** Хуудасны form бүр: `METHOD action [талбарын нэрс]`. Хувийн (нэвтрэлт, төлбөр …) form-ыг алгасаж тоолно. */
export function listForms(html: string): { forms: string[]; skipped: number } {
  const forms: string[] = [];
  let skipped = 0;
  for (const m of html.matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/gi)) {
    const action = attr(m[1], 'action') ?? '(action байхгүй)';
    const id = attr(m[1], 'id');
    if (TRANSPORT_PRIVATE.test(`${action} ${id ?? ''}`)) {
      skipped++;
      continue;
    }
    const names = new Set<string>();
    for (const f of m[2].matchAll(/<(input|select|textarea)\b([^>]*)>/gi)) {
      const name = attr(f[2], 'name') ?? attr(f[2], 'id');
      const type = attr(f[2], 'type');
      if (name && !TRANSPORT_PRIVATE.test(name)) names.add(f[1].toLowerCase() === 'select' ? `${name}▾` : type === 'hidden' ? `${name}(hidden)` : name);
    }
    forms.push(`${(attr(m[1], 'method') ?? 'GET').toUpperCase()} ${action}${id ? ` #${id}` : ''} [${[...names].slice(0, 14).join(', ')}]`);
  }
  return { forms: forms.slice(0, 8), skipped };
}

/**
 * Dropdown бүрийн эхний ~15 сонголт (`утга=шошго`). Гарах / очих газар, чиглэл, буудлын нэртэйг эхэнд —
 * Улаанбаатарын буудлууд (Драгон, Тэнгэр плаза) хэрхэн илэрхийлэгддэгийг харахын тулд.
 */
export function listSelects(html: string, perSelect = 15, cap = 4): string[] {
  const out: { score: number; text: string }[] = [];
  for (const m of html.matchAll(/<select\b([^>]*)>([\s\S]*?)<\/select>/gi)) {
    const name = attr(m[1], 'name') ?? attr(m[1], 'id') ?? '(нэргүй)';
    if (TRANSPORT_PRIVATE.test(name)) continue;
    const options = [...m[2].matchAll(/<option\b([^>]*)>([\s\S]*?)(?=<\/option>|<option\b|$)/gi)].map((o) => ({ value: attr(o[1], 'value') ?? '', label: textOf(o[2]).replace(/\n/g, ' ').trim() }));
    if (options.length < 2) continue;
    const shown = options.slice(0, perSelect).map((o) => `${o.value}=${o.label}`).join(' | ');
    const score = Number(/from|to|start|end|origin|dest|depart|arriv|direction|station|stop|aimag|city|route/i.test(name)) * 2 + Number(/улаанбаатар|драгон|тэнгэр|дархан|эрдэнэт/i.test(m[2]));
    out.push({ score, text: `${name} (${options.length}): ${shown}` });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, cap).map((o) => o.text);
}

/**
 * Inline script / JS файлаас нийтийн чиглэл, буудал, хуваарийн AJAX URL-ууд: fetch, axios, $.ajax, $.get,
 * $.post, `url:` болон `/api/`, schedule, route, direction, station, stop орсон замууд. Зөвхөн жагсаана.
 */
export function ajaxUrls(text: string, cap = 16): string[] {
  const out = new Set<string>();
  const add = (kind: string, raw: string) => {
    const url = raw.trim();
    if (url.length < 2 || url.length > 140 || /^(?:#|javascript:|data:|mailto:)/i.test(url) || /\.(?:css|png|jpe?g|svg|gif|ico|woff2?|ttf)(?:\?|$)/i.test(url)) return;
    if (TRANSPORT_PRIVATE.test(url.replace(/^https?:\/\/[^/]+/, ''))) return;
    out.add(`${kind} ${url}`);
  };
  for (const m of text.matchAll(/(fetch|axios(?:\.(?:get|post|request))?|\$\.(?:ajax|get|post|getJSON))\s*\(\s*(?:\{[^{}]{0,200}?\burl\s*:\s*)?["'`]([^"'`]+)["'`]/g)) add(m[1], m[2]);
  for (const m of text.matchAll(/\burl\s*:\s*["'`]([^"'`]+)["'`]/g)) add('url:', m[1]);
  for (const m of text.matchAll(/["'`]((?:https?:\/\/[^"'`\s]+)?\/[^"'`\s<>]{2,120})["'`]/g)) if (TRANSPORT_HINT.test(m[1]) && !/\.m?js(?:\?|$)/.test(m[1])) add('зам', m[1]);
  // Нэг URL хэд хэдэн хэлбэрээр олдвол дуудлагын нэртэйг нь үлдээнэ.
  const byUrl = new Map<string, string>();
  for (const entry of out) {
    const url = entry.slice(entry.indexOf(' ') + 1);
    if (!byUrl.has(url) || byUrl.get(url)!.startsWith('зам')) byUrl.set(url, entry);
  }
  return [...byUrl.values()].sort((a, b) => Number(TRANSPORT_HINT.test(b)) - Number(TRANSPORT_HINT.test(a))).slice(0, cap);
}

export const inlineScripts = (html: string): string => [...html.matchAll(/<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]).join('\n');

/** Шалгах 1–2 ижил хостын JS файл (vendor / сан биш; хувийн нэртэй биш). */
export function appScripts(html: string, base: string, hostSuffix: string, cap = 2): string[] {
  const urls: string[] = [];
  for (const m of html.matchAll(/<script\b[^>]*\bsrc=["']?([^"'\s>]+\.m?js(?:\?[^"'\s>]*)?)/gi)) {
    try {
      const u = new URL(decode(m[1]), base);
      if (!(u.hostname === hostSuffix || u.hostname.endsWith(`.${hostSuffix}`))) continue;
      if (TRANSPORT_PRIVATE.test(u.pathname) || /polyfill|webpack|framework|vendor|runtime|gtm|analytics|jquery|bootstrap|popper|select2|moment|datepicker|swiper|slick|owl|lodash|\.min\.js/i.test(u.pathname)) continue;
      if (!urls.includes(u.toString())) urls.push(u.toString());
    } catch {
      /* буруу URL */
    }
  }
  const rank = (u: string) => (/\/(?:main|app|index|custom|script|site|search|schedule|route)[.\-_/]|pages\/_app/i.test(u) ? 0 : 1);
  return urls.sort((a, b) => rank(a) - rank(b)).slice(0, cap);
}

export interface TransportReport {
  label: string;
  requests: string[];
  framework: string;
  waf: string | null;
  forms: string[];
  skippedForms: number;
  selects: string[];
  ajax: string[];
  note?: string;
}

export function formatTransport(r: TransportReport, limit = 3000): string {
  return [
    `[${r.label} оношилгоо]`,
    ...r.requests,
    `Төрөл: ${r.framework} | WAF: ${r.waf ?? 'хаагаагүй'}`,
    ...(r.note ? [r.note] : []),
    `Form (${r.forms.length}${r.skippedForms ? `, хувийн ${r.skippedForms}-г алгассан` : ''}):`,
    ...(r.forms.length ? r.forms.map((f) => `- ${f}`.slice(0, 330)) : ['- олдсонгүй']),
    'Dropdown:',
    ...(r.selects.length ? r.selects.map((s) => `- ${s}`.slice(0, 520)) : ['- олдсонгүй']),
    'AJAX / нийтийн URL:',
    ...(r.ajax.length ? r.ajax.map((a) => `- ${a}`) : ['- олдсонгүй']),
  ]
    .join('\n')
    .slice(0, limit);
}
