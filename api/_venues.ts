/**
 * Синкийн талын газрын туслахууд. Лавлах өөрөө `shared/venues.ts`-д (frontend-тэй хуваалцана);
 * энд зөвхөн Улаанбаатараас гадуурх / гадаадын эвентийг ялгах логик байна.
 */
import { normalizeVenueText } from '../shared/venues.js';

export { UB_CENTER_FALLBACK, VENUES, distanceMeters, matchVenue, normalizeVenueText, type Venue } from '../shared/venues.js';

// ---------------------------------------------------------------------------
// Улаанбаатараас гадуурх эвентийг ялгах
// ---------------------------------------------------------------------------

/** Улаанбаатарын хүрээ (жолооч очих боломжтой бүс). */
export const UB_BOUNDS = { minLat: 47.7, maxLat: 48.1, minLng: 106.5, maxLng: 107.3 };

export function inUbBounds(lat: number, lng: number): boolean {
  return lat >= UB_BOUNDS.minLat && lat <= UB_BOUNDS.maxLat && lng >= UB_BOUNDS.minLng && lng <= UB_BOUNDS.maxLng;
}

/**
 * Газрын нэрэнд (palace / hall) гарвал орон нутаг гэж үзэх аймаг, хотын нэрс.
 * Санаатайгаар ОРООГҮЙ: «сүхбаатар» (УБ-ын Сүхбаатар дүүрэг, Сүхбаатарын талбай).
 */
const PROVINCE_WORDS = [
  'дархан', 'darkhan', 'эрдэнэт', 'erdenet', 'орхон', 'чойбалсан', 'дорнод', 'ховд', 'өмнөговь', 'даланзадгад',
  'мөрөн', 'хөвсгөл', 'архангай', 'өвөрхангай', 'баянхонгор', 'дорноговь', 'сайншанд', 'сэлэнгэ', 'завхан',
  'увс', 'баян-өлгий', 'баян өлгий', 'говь-алтай', 'говь алтай', 'булган',
];

/**
 * Гарчигт зөвхөн хоёрдмол утгагүй хэлбэрүүд: «Дархан аварга» (бөхийн цол), «Булган» (хүний нэр),
 * «Туул мөрөн» зэрэг нь УБ-ын эвентэд элбэг тул гарчгаас дан нэрээр шүүхгүй.
 */
const TITLE_PATTERNS = ['дарханд', 'дархан хот', 'дархан-уул', 'дархан уул', 'darkhan', 'эрдэнэтэд', 'эрдэнэт хот', 'erdenet', 'чойбалсан хот', 'чойбалсанд'];

const LETTER = 'a-zа-яёөү';
const boundaryRe = (terms: string[]) =>
  new RegExp(`(?<![${LETTER}])(?:${terms.map((t) => normalizeVenueText(t).replace(/[-\s]+/g, '[-\\s]*')).join('|')})`);
const PROVINCE_RE = boundaryRe(PROVINCE_WORDS);
const TITLE_RE = boundaryRe(TITLE_PATTERNS);

/** Газрын нэр (palace, hall …) Улаанбаатараас гадуурхыг заасан эсэх. Таарсан үгийг буцаана. */
export function provinceInVenue(...fields: (string | null | undefined)[]): string | null {
  for (const f of fields) {
    if (!f) continue;
    const m = PROVINCE_RE.exec(normalizeVenueText(f));
    if (m) return m[0];
  }
  return null;
}

/**
 * Гадаад улс / хотын нэрс. ЗӨВХӨН газрын нэрэнд (palace, hall) хэрэглэнэ — гарчигт хэзээ ч биш,
 * эс бөгөөс «Япон соёлын өдөрлөг», «Солонгос хамтлагийн тоглолт» зэрэг УБ-ын эвент хасагдана.
 */
const OVERSEAS_WORDS = [
  'singapore', 'сингапур', 'tokyo', 'токио', 'japan', 'япон', 'hongkong', 'hong kong', 'hong-kong', 'хонконг', 'macao', 'macau', 'макао',
  'seoul', 'сөүл', 'korea', 'солонгос', 'beijing', 'бээжин', 'shanghai', 'шанхай', 'moscow', 'москва', 'chicago', 'washington',
  'los angeles', 'new york', 'london', 'лондон', 'sydney', 'сидней', 'berlin', 'берлин', 'paris', 'парис', 'istanbul', 'истанбул',
  'bangkok', 'бангкок', 'dubai', 'дубай', 'australia', 'австрали', 'europe', 'европ',
];
const OVERSEAS_RE = boundaryRe(OVERSEAS_WORDS);
/** Богино товчлол: хоёр талаасаа үгийн заагтай байх ёстой (`usage` гэх мэтэд таарахгүй). */
const OVERSEAS_EXACT_RE = new RegExp(`(?<![${LETTER}])(?:${['usa', 'сша', 'ану'].map(normalizeVenueText).join('|')})(?![${LETTER}])`);
/**
 * УБ-д гадаад хотын нэртэй газар элбэг: «Сөүлийн гудамж», «Tokyo ресторан», «Берлин бургер».
 * Ийм бизнес / гудамжийн үг дагалдсан бол гадаад гэж үзэхгүй.
 */
const LOCAL_BUSINESS_RE = boundaryRe([
  'гудамж', 'street', 'ресторан', 'restaurant', 'паб', 'pub', 'клуб', 'club', 'караоке', 'karaoke', 'lounge', 'лоунж', 'bar', 'баар', 'кафе', 'cafe', 'бургер', 'burger',
]);

/** Газрын нэр (palace, palace_en, hall …) гадаад улс / хотыг заасан эсэх. Таарсан үгийг буцаана. */
export function overseasInVenue(...fields: (string | null | undefined)[]): string | null {
  for (const f of fields) {
    if (!f) continue;
    const text = normalizeVenueText(f);
    const m = OVERSEAS_RE.exec(text) ?? OVERSEAS_EXACT_RE.exec(text);
    if (m && !LOCAL_BUSINESS_RE.test(text)) return m[0];
  }
  return null;
}

/** Эвентийн гарчиг орон нутгийн хотыг тодорхой заасан эсэх. */
export function provinceInTitle(title: string | null | undefined): string | null {
  if (!title) return null;
  const m = TITLE_RE.exec(normalizeVenueText(title));
  return m ? m[0] : null;
}
