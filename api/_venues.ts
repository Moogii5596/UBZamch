/**
 * Улаанбаатарын эвентийн газруудын лавлах: нэрийн хувилбар → координат, багтаамж.
 * Sync (api/sync-ticketmn.ts) болон /admin-ийн маягт хоёулаа ашиглана.
 */
export interface Venue {
  name: string;
  aliases: string[];
  lat: number;
  lng: number;
  crowd: number;
}

export const UB_CENTER_FALLBACK = { lat: 47.9188, lng: 106.9176 };

export const VENUES: Venue[] = [
  { name: 'Монгол бөхийн өргөө', aliases: ['монгол бөхийн өргөө', 'бөхийн өргөө', 'buhiin urguu', 'wrestling palace'], lat: 47.9177, lng: 106.9422, crowd: 2500 },
  { name: 'AIC Steppe Arena', aliases: ['aic steppe arena', 'steppe arena', 'степпе арена', 'стэпп арена', 'мөсөн өргөө'], lat: 47.8617, lng: 106.7989, crowd: 2600 },
  { name: 'UG Arena', aliases: ['ug arena', 'юу жи арена', 'юүжи арена', 'ug арена'], lat: 47.9096, lng: 106.8835, crowd: 3000 },
  { name: 'UB Palace', aliases: ['ub palace', 'юу би палас', 'юби палас', 'ub палас'], lat: 47.9154, lng: 106.8669, crowd: 2000 },
  { name: 'Соёлын төв өргөө', aliases: ['соёлын төв өргөө', 'стө'], lat: 47.9192, lng: 106.9195, crowd: 1300 },
  { name: 'Улсын драмын эрдмийн театр', aliases: ['улсын драмын эрдмийн театр', 'драмын эрдмийн театр', 'драмын театр', 'удэт'], lat: 47.9163, lng: 106.9178, crowd: 600 },
  { name: 'Улсын дуурь бүжгийн эрдмийн театр', aliases: ['улсын дуурь бүжгийн эрдмийн театр', 'дуурь бүжгийн эрдмийн театр', 'дуурийн театр', 'удбэт'], lat: 47.9182, lng: 106.9191, crowd: 550 },
  { name: 'МҮЭСТО', aliases: ['мүэсто', 'мүэ-ийн соёлын төв ордон', 'мүэ ийн соёлын төв ордон', 'үйлдвэрчний эвлэлийн соёлын төв ордон'], lat: 47.9194, lng: 106.9001, crowd: 900 },
  { name: 'Corporate Hotel & Convention Centre', aliases: ['corporate hotel', 'corporate convention', 'корпорэйт конвеншн', 'корпорэйт'], lat: 47.9082, lng: 106.9219, crowd: 1000 },
  { name: 'Crocus Event Hall', aliases: ['crocus event hall', 'crocus', 'крокус'], lat: 47.9016, lng: 106.9035, crowd: 1200 },
  { name: 'Төв цэнгэлдэх хүрээлэн', aliases: ['төв цэнгэлдэх хүрээлэн', 'төв цэнгэлдэх', 'central stadium'], lat: 47.9013, lng: 106.9162, crowd: 10000 },
  { name: 'Улсын цирк', aliases: ['улсын цирк', 'аса цирк', 'asa circus', 'asa arena', 'аса арена', 'цирк'], lat: 47.9125, lng: 106.9114, crowd: 1500 },
  { name: 'Чингис зочид буудал', aliases: ['чингис зочид буудал', 'chinggis hotel', 'chinggis khaan hotel'], lat: 47.9214, lng: 106.9428, crowd: 400 },
  { name: 'Шангри-Ла', aliases: ['шангри-ла', 'шангри ла', 'шангрила', 'shangri-la', 'shangri la', 'shangrila'], lat: 47.9116, lng: 106.9242, crowd: 800 },
  { name: 'МУБИС', aliases: ['мубис'], lat: 47.9212, lng: 106.9261, crowd: 300 },
  { name: 'Улсын филармони', aliases: ['улсын филармони', 'филармони'], lat: 47.9192, lng: 106.9195, crowd: 450 },
  { name: 'Хүүхэлдэйн театр', aliases: ['хүүхэлдэйн театр'], lat: 47.9186, lng: 106.919, crowd: 250 },
  { name: 'Түмэн Эх чуулга', aliases: ['түмэн эх чуулга', 'түмэн эх', 'tumen ekh'], lat: 47.9126, lng: 106.9183, crowd: 250 },
  { name: 'Zaisan Hill', aliases: ['zaisan hill', 'зайсан хилл', 'зайсан хил'], lat: 47.8878, lng: 106.9145, crowd: 600 },
  { name: 'Монголын Уран зургийн галерей', aliases: ['монголын уран зургийн галерей', 'уран зургийн галерей', 'mongolian national art gallery', 'national art gallery'], lat: 47.9192, lng: 106.9204, crowd: 250 },
  { name: 'Ган зам палас', aliases: ['ган зам палас', 'ганзам палас', 'убтз-ын соёлын ордон', 'убтз ын соёлын ордон', 'төмөр замын соёлын ордон', 'gan zam palace'], lat: 47.9144, lng: 106.8858, crowd: 700 },
  { name: 'Тусгаар тогтнолын ордон', aliases: ['тусгаар тогтнолын ордон', 'independence palace'], lat: 47.9219, lng: 106.9163, crowd: 600 },
  { name: 'Цэргийн дуу бүжгийн эрдмийн чуулга', aliases: ['цэргийн дуу бүжгийн эрдмийн чуулга', 'цэргийн дуу бүжгийн чуулга', 'цдбэч'], lat: 47.9162, lng: 106.9686, crowd: 500 },
  { name: 'Үндэсний Урлагийн Их Театр', aliases: ['үндэсний урлагийн их театр', 'үуит'], lat: 47.9163, lng: 106.9178, crowd: 500 },
  { name: 'The Grand Hill', aliases: ['the grand hill', 'grand hill', 'гранд хилл', 'гранд хил'], lat: 47.9149, lng: 106.8902, crowd: 400 },
  { name: 'Тэнгис кино театр', aliases: ['тэнгис кино театр', 'тэнгис кинотеатр', 'tengis cinema', 'tengis'], lat: 47.9244, lng: 106.906, crowd: 400 },
  { name: 'Улаанбаатар театр', aliases: ['улаанбаатар театр', 'улаанбаатар чуулга', 'ulaanbaatar theatre', 'ulaanbaatar theater'], lat: 47.9225, lng: 106.9242, crowd: 500 },
  { name: 'ITC таур / Ballroom ZU', aliases: ['itc таур', 'itc tower', 'ballroom zu', 'zu танхим'], lat: 47.914, lng: 106.922, crowd: 400 },
  { name: 'РЦНК (Русский дом)', aliases: ['рцнк', 'русский дом', 'оросын шинжлэх ухаан соёлын төв', 'оросын соёлын төв'], lat: 47.9242, lng: 106.9498, crowd: 450 },
];

/** Кирилл үсэгтэй адилхан харагддаг Латин үсгүүд (жижиг үсгээр). `Mонголын` гэх мэт холимог бичвэрийг засна. */
const HOMOGLYPHS: Record<string, string> = {
  a: 'а', b: 'в', c: 'с', e: 'е', h: 'н', k: 'к', m: 'м', o: 'о', p: 'р', t: 'т', x: 'х', y: 'у',
};

/**
 * Харьцуулалтын өмнөх хэвшүүлэлт: жижиг үсэг, цэг таслалгүй, Латин ижил төстэй үсгийг Кирилл болгоно.
 * Лавлахын alias-ууд ч мөн адил хэвшүүлэгддэг тул Латин нэрс (`UB Palace`) хоёр талдаа ижил болж таарна.
 */
export function normalizeVenueText(s: string): string {
  return s
    .toLowerCase()
    .replace(/[abcehkmoptxy]/g, (ch) => HOMOGLYPHS[ch])
    .replace(/[«»"'“”‘’`.,()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const NORMALIZED: { venue: Venue; aliases: string[] }[] = VENUES.map((venue) => ({
  venue,
  aliases: venue.aliases.map(normalizeVenueText),
}));

/** Газрын нэрийг лавлахтай тулгана (том/жижиг үсэг, Латин/Кирилл холимог үл харгалзана; хамгийн урт alias ялна). */
export function matchVenue(raw: string | null | undefined): Venue | null {
  if (!raw) return null;
  const text = normalizeVenueText(raw);
  if (!text) return null;
  let best: { venue: Venue; len: number } | null = null;
  for (const { venue, aliases } of NORMALIZED) {
    for (const alias of aliases) {
      if (text.includes(alias) && (!best || alias.length > best.len)) best = { venue, len: alias.length };
    }
  }
  return best?.venue ?? null;
}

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
