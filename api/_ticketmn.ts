/**
 * ticket.mn-ийн HTML-ээс эвентийн мэдээлэл задлах цэвэр функцүүд (сүлжээгүй, тест хийхэд хялбар).
 * Хуудасны class нэрд найдахгүй — «Хаана:», «Хэзээ:» гэх мэт монгол шошгоор уншина.
 */
import { UB_CENTER_FALLBACK, matchVenue } from './_venues.js';

export type EventCategory = 'Концерт' | 'Жүжиг' | 'Бөхийн барилдаан' | 'Спорт' | 'Цирк' | 'Бусад';

export interface ParsedEventPage {
  title: string | null;
  venue: string | null;
  rawType: string | null;
  category: EventCategory;
  durationMinutes: number;
  /** Хугацааг хуудаснаас уншсан уу, ангиллын default уу. */
  durationSource: 'page' | 'default';
  /** Улаанбаатарын цагаар, ISO +08:00. */
  startTimes: string[];
  mapCoords: { lat: number; lng: number } | null;
}

export interface SyncEventRow {
  external_id: string;
  title: string;
  venue: string;
  lat: number;
  lng: number;
  crowd_estimate: number | null;
  starts_at: string;
  duration_minutes: number;
  category: EventCategory;
  ticket_url: string;
  needs_review: boolean;
}

const ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'",
};

export function decodeEntities(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z]+|#39);/gi, (m, name: string) => ENTITIES[name.toLowerCase()] ?? m);
}

/** Tag бүрийг мөр таслалт болгож, цэвэр текст гаргана. */
export function htmlToText(html: string): string {
  return decodeEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<[^>]+>/g, '\n'),
  )
    .replace(/[ \t\r\f\v ]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

const LABELS = ['Хаана', 'Хэзээ', 'Үргэлжлэх хугацаа', 'Үзвэрийн төрөл', 'Насны ангилал', 'Зохион байгуулагч', 'Үнэ'];

/** «Шошго: утга» эсвэл «Шошго ↵ утга» хэлбэрээс утгыг авна. */
export function extractLabel(text: string, label: string): string | null {
  const re = new RegExp(`(?:^|\\n|\\s)${label}\\s*[:：]?[ \\n]*([^\\n]+)`, 'i');
  const m = re.exec(text);
  if (!m) return null;
  let value = m[1].trim();
  // Нэг мөрөнд дараагийн шошго залгасан бол тасална.
  for (const other of LABELS) {
    if (other === label) continue;
    const i = value.indexOf(`${other}:`);
    if (i > 0) value = value.slice(0, i).trim();
  }
  value = value.replace(/^[:：\-–\s]+/, '').trim();
  return value || null;
}

/** "8 Цаг", "1 цаг 30 минут", "2ц 30м", "90 минут", "120 мин" → минут. */
export function parseDuration(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const s = raw.toLowerCase().replace(/,/g, '.');
  const h = /(\d+(?:\.\d+)?)\s*(?:цаг|ц(?![а-яөү])|hours?|hrs?|h(?![a-z]))/.exec(s);
  const m = /(\d+)\s*(?:минут|мин|м(?![а-яөү])|minutes?|mins?|m(?![a-z]))/.exec(s);
  if (!h && !m) return null;
  const total = Math.round((h ? parseFloat(h[1]) * 60 : 0) + (m ? Number(m[1]) : 0));
  return total >= 15 && total <= 1440 ? total : null;
}

export function normalizeCategory(rawType: string | null, title: string | null): EventCategory {
  const s = `${rawType ?? ''} ${rawType ? '' : (title ?? '')}`.toLowerCase();
  if (/бөх|барилдаан/.test(s)) return 'Бөхийн барилдаан';
  if (/цирк/.test(s)) return 'Цирк';
  if (/спорт|тэмцээн|сагс|хөл бөмбөг|волейбол|бокс|ммa|mma|лиг/.test(s)) return 'Спорт';
  if (/жүжиг|театр|дуурь|бүжиг|балет|мюзикл|стэнд ?ап|stand ?up|инээдэм/.test(s)) return 'Жүжиг';
  if (/концерт|тоглолт|хөгжим|шоу|наадам|фестивал|live|concert/.test(s)) return 'Концерт';
  return 'Бусад';
}

export const DEFAULT_DURATION: Record<EventCategory, number> = {
  'Бөхийн барилдаан': 240,
  Спорт: 240,
  Концерт: 150,
  Жүжиг: 120,
  Цирк: 120,
  Бусад: 150,
};

const pad = (n: number | string) => String(n).padStart(2, '0');

/** Текст дэх "YYYY.MM.DD HH:mm" бүрийг Улаанбаатарын (+08:00) ISO болгоно. */
export function extractDateTimes(text: string): string[] {
  const out: string[] = [];
  const re = /(20\d{2})[.\-/](\d{1,2})[.\-/](\d{1,2})[\s,|\-–]*(?:[^\d\n]{0,12}\s*)?(\d{1,2})[:.](\d{2})(?!\d)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const [, y, mo, d, hh, mm] = m;
    if (+mo < 1 || +mo > 12 || +d < 1 || +d > 31 || +hh > 23 || +mm > 59) continue;
    const iso = `${y}-${pad(mo)}-${pad(d)}T${pad(hh)}:${pad(mm)}:00+08:00`;
    if (!out.includes(iso)) out.push(iso);
  }
  return out;
}

/** Google Maps-ийн embed / холбоосоос координат авна. */
export function extractMapCoords(html: string): { lat: number; lng: number } | null {
  const urls = html.match(/https?:\/\/(?:www\.|maps\.)?google\.[a-z.]+\/maps[^"'\s<>]*/gi) ?? [];
  for (const raw of urls) {
    const url = decodeEntities(raw);
    const patterns: [RegExp, 'latlng' | 'lnglat'][] = [
      [/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/, 'latlng'],
      [/!2d(-?\d+\.\d+)!3d(-?\d+\.\d+)/, 'lnglat'],
      [/[?&](?:q|ll|center|query|destination)=(-?\d+\.\d+)(?:,|%2C)(-?\d+\.\d+)/i, 'latlng'],
      [/@(-?\d+\.\d+),(-?\d+\.\d+)/, 'latlng'],
    ];
    for (const [re, order] of patterns) {
      const m = re.exec(url);
      if (!m) continue;
      const lat = Number(order === 'latlng' ? m[1] : m[2]);
      const lng = Number(order === 'latlng' ? m[2] : m[1]);
      // Зөвхөн Улаанбаатар орчмын координатыг хүлээн авна.
      if (lat > 47.4 && lat < 48.3 && lng > 106.2 && lng < 107.7) return { lat, lng };
    }
  }
  return null;
}

function metaContent(html: string, property: string): string | null {
  const re = new RegExp(
    `<meta[^>]+(?:property|name)=["']${property}["'][^>]*content=["']([^"']*)["']|<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${property}["']`,
    'i',
  );
  const m = re.exec(html);
  const v = m ? decodeEntities(m[1] ?? m[2] ?? '').trim() : '';
  return v || null;
}

function cleanTitle(t: string | null): string | null {
  if (!t) return null;
  const v = t.replace(/\s*[|\-–]\s*ticket\.mn.*$/i, '').replace(/\s+/g, ' ').trim();
  return v || null;
}

/** Нүүр / жагсаалтын хуудаснаас эвентийн ID-уудыг (давхардалгүй, дарааллаар нь) авна. */
export function extractEventIds(html: string, cap = 40): string[] {
  const ids: string[] = [];
  const re = /\/event\/(\d+)(?!\d)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) && ids.length < cap) {
    if (!ids.includes(m[1])) ids.push(m[1]);
  }
  return ids;
}

/** Эвентийн дэлгэрэнгүй хуудсыг задлана. */
export function parseEventPage(html: string): ParsedEventPage {
  const text = htmlToText(html);
  const h1 = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html);
  const title =
    cleanTitle(h1 ? htmlToText(h1[1]).replace(/\n/g, ' ') : null) ??
    cleanTitle(metaContent(html, 'og:title')) ??
    cleanTitle(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ? decodeEntities(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)![1]) : null);

  const venue = extractLabel(text, 'Хаана');
  const rawType = extractLabel(text, 'Үзвэрийн төрөл');
  const category = normalizeCategory(rawType, title);

  const pageDuration = parseDuration(extractLabel(text, 'Үргэлжлэх хугацаа'));
  const durationMinutes = pageDuration ?? DEFAULT_DURATION[category];

  // Цагууд: «Хэзээ» + «Өдөр, цагаа сонгоно уу» хэсгийн бүх слот.
  const when = extractLabel(text, 'Хэзээ');
  const times = when ? extractDateTimes(when) : [];
  const slotAt = text.search(/Өдөр,?\s*цагаа\s*сонгоно\s*уу/i);
  if (slotAt >= 0) {
    // Слотууд богино мөрүүд ("2026.11.28", "13:00", "Бямба 2026.11.28 13:00") байдаг.
    // Эхний урт өгүүлбэр дээр зогсоно — доорх тайлбар доторх огноог үзвэр гэж андуурахгүй.
    const slotLines: string[] = [];
    for (const line of text.slice(slotAt).split('\n').slice(1, 160)) {
      if (line.length > 32) break;
      slotLines.push(line);
    }
    for (const t of extractDateTimes(slotLines.join('\n'))) {
      if (!times.includes(t)) times.push(t);
    }
  }
  if (times.length === 0) {
    // Шошго олдоогүй бол «Хэзээ»-ийн ойролцоох текстээс хайна.
    const at = text.indexOf('Хэзээ');
    if (at >= 0) times.push(...extractDateTimes(text.slice(at, at + 300)).slice(0, 1));
  }

  return {
    title,
    venue,
    rawType,
    category,
    durationMinutes,
    durationSource: pageDuration ? 'page' : 'default',
    startTimes: times.sort(),
    mapCoords: extractMapCoords(html),
  };
}

/** Задласан хуудаснаас ирээдүйн үзвэр бүрт нэг мөр үүсгэнэ (өнгөрснийг алгасна). */
export function buildEventRows(eventId: string, page: ParsedEventPage, nowMs: number): SyncEventRow[] {
  if (!page.title) return [];
  const known = matchVenue(page.venue);
  const coords = known ?? page.mapCoords ?? UB_CENTER_FALLBACK;
  const rows: SyncEventRow[] = [];
  for (const iso of page.startTimes) {
    const endsMs = new Date(iso).getTime() + page.durationMinutes * 60_000;
    if (!Number.isFinite(endsMs) || endsMs < nowMs) continue;
    rows.push({
      // ...:2026-11-28T13:00+08:00 — олон үзвэртэй эвент тус тусдаа мөр болно.
      external_id: `ticketmn:${eventId}:${iso.slice(0, 16)}+08:00`,
      title: page.title,
      venue: known?.name ?? page.venue ?? 'Тодорхойгүй газар',
      lat: coords.lat,
      lng: coords.lng,
      crowd_estimate: known?.crowd ?? null,
      starts_at: iso,
      duration_minutes: page.durationMinutes,
      category: page.category,
      ticket_url: `https://ticket.mn/event/${eventId}`,
      needs_review: !known && !page.mapCoords,
    });
  }
  return rows;
}
