/**
 * Улаанбаатарын эвентийн газруудын нэгдсэн лавлах.
 * Сервер (ticket.mn синк: нэр → координат) болон Радарын газрын зураг (байнгын цэгүүд) хоёулаа үүнийг ашиглана.
 */
export type VenueCategory = 'arena' | 'theatre' | 'hall' | 'hotel' | 'stadium' | 'cinema' | 'other';

export const VENUE_CATEGORY_LABEL: Record<VenueCategory, string> = {
  arena: 'Арена',
  theatre: 'Театр',
  hall: 'Танхим / ордон',
  hotel: 'Зочид буудал',
  stadium: 'Цэнгэлдэх',
  cinema: 'Кино театр',
  other: 'Бусад',
};

export interface Venue {
  name: string;
  /** Газрын зургийн цэг, жижиг badge-д багтах богино нэр. */
  shortName: string;
  category: VenueCategory;
  aliases: string[];
  lat: number;
  lng: number;
  /** Тооцоолсон багтаамж (үзэгчийн тоо). */
  crowd: number;
}

export const UB_CENTER_FALLBACK = { lat: 47.9188, lng: 106.9176 };

export const VENUES: Venue[] = [
  { name: 'Монгол бөхийн өргөө', shortName: 'Бөхийн өргөө', category: 'arena', aliases: ['монгол бөхийн өргөө', 'бөхийн өргөө', 'buhiin urguu', 'wrestling palace'], lat: 47.9177, lng: 106.9422, crowd: 2500 },
  { name: 'AIC Steppe Arena', shortName: 'Steppe Arena', category: 'arena', aliases: ['aic steppe arena', 'steppe arena', 'степпе арена', 'стэпп арена', 'мөсөн өргөө'], lat: 47.8617, lng: 106.7989, crowd: 2600 },
  { name: 'Спортын төв ордон', shortName: 'Спорт ордон', category: 'arena', aliases: ['спортын төв ордон', 'спортын ордон', 'central sports palace', 'sports central palace'], lat: 47.9206, lng: 106.9204, crowd: 2500 },
  { name: 'UG Arena', shortName: 'UG Arena', category: 'arena', aliases: ['ug arena', 'юу жи арена', 'юүжи арена', 'ug арена'], lat: 47.9096, lng: 106.8835, crowd: 3000 },
  { name: 'UB Palace', shortName: 'UB Palace', category: 'hall', aliases: ['ub palace', 'юу би палас', 'юби палас', 'ub палас'], lat: 47.9154, lng: 106.8669, crowd: 2000 },
  { name: 'Соёлын төв өргөө', shortName: 'СТӨ', category: 'hall', aliases: ['соёлын төв өргөө', 'стө'], lat: 47.9192, lng: 106.9195, crowd: 1300 },
  { name: 'Улсын драмын эрдмийн театр', shortName: 'УДЭТ', category: 'theatre', aliases: ['улсын драмын эрдмийн театр', 'драмын эрдмийн театр', 'драмын театр', 'удэт'], lat: 47.9163, lng: 106.9178, crowd: 600 },
  { name: 'Улсын дуурь бүжгийн эрдмийн театр', shortName: 'УДБЭТ', category: 'theatre', aliases: ['улсын дуурь бүжгийн эрдмийн театр', 'дуурь бүжгийн эрдмийн театр', 'дуурийн театр', 'удбэт'], lat: 47.9182, lng: 106.9191, crowd: 550 },
  { name: 'МҮЭСТО', shortName: 'МҮЭСТО', category: 'hall', aliases: ['мүэсто', 'мүэ-ийн соёлын төв ордон', 'мүэ ийн соёлын төв ордон', 'үйлдвэрчний эвлэлийн соёлын төв ордон'], lat: 47.9194, lng: 106.9001, crowd: 900 },
  { name: 'Corporate Hotel & Convention Centre', shortName: 'Corporate', category: 'hotel', aliases: ['corporate hotel', 'corporate convention', 'корпорэйт конвеншн', 'корпорэйт'], lat: 47.9082, lng: 106.9219, crowd: 1000 },
  { name: 'Crocus Event Hall', shortName: 'Crocus', category: 'hall', aliases: ['crocus event hall', 'crocus', 'крокус'], lat: 47.9016, lng: 106.9035, crowd: 1200 },
  { name: 'Төв цэнгэлдэх хүрээлэн', shortName: 'Цэнгэлдэх', category: 'stadium', aliases: ['төв цэнгэлдэх хүрээлэн', 'төв цэнгэлдэх', 'central stadium'], lat: 47.9013, lng: 106.9162, crowd: 10000 },
  { name: 'Улсын цирк', shortName: 'Цирк', category: 'arena', aliases: ['улсын цирк', 'аса цирк', 'asa circus', 'asa arena', 'аса арена', 'цирк'], lat: 47.9125, lng: 106.9114, crowd: 1500 },
  { name: 'Чингис зочид буудал', shortName: 'Чингис', category: 'hotel', aliases: ['чингис зочид буудал', 'chinggis hotel', 'chinggis khaan hotel'], lat: 47.9214, lng: 106.9428, crowd: 400 },
  { name: 'Шангри-Ла', shortName: 'Шангри-Ла', category: 'hotel', aliases: ['шангри-ла', 'шангри ла', 'шангрила', 'shangri-la', 'shangri la', 'shangrila'], lat: 47.9116, lng: 106.9242, crowd: 800 },
  { name: 'МУБИС', shortName: 'МУБИС', category: 'other', aliases: ['мубис'], lat: 47.9212, lng: 106.9261, crowd: 300 },
  { name: 'Улсын филармони', shortName: 'Филармони', category: 'hall', aliases: ['улсын филармони', 'филармони'], lat: 47.9192, lng: 106.9195, crowd: 450 },
  { name: 'Хүүхэлдэйн театр', shortName: 'Хүүхэлдэй', category: 'theatre', aliases: ['хүүхэлдэйн театр'], lat: 47.9186, lng: 106.919, crowd: 250 },
  { name: 'Түмэн Эх чуулга', shortName: 'Түмэн Эх', category: 'theatre', aliases: ['түмэн эх чуулга', 'түмэн эх', 'tumen ekh'], lat: 47.9126, lng: 106.9183, crowd: 250 },
  { name: 'Zaisan Hill', shortName: 'Zaisan Hill', category: 'other', aliases: ['zaisan hill', 'зайсан хилл', 'зайсан хил'], lat: 47.8878, lng: 106.9145, crowd: 600 },
  { name: 'Монголын Уран зургийн галерей', shortName: 'Галерей', category: 'other', aliases: ['монголын уран зургийн галерей', 'уран зургийн галерей', 'mongolian national art gallery', 'national art gallery'], lat: 47.9192, lng: 106.9204, crowd: 250 },
  { name: 'Ган зам палас', shortName: 'Ган зам', category: 'hall', aliases: ['ган зам палас', 'ганзам палас', 'убтз-ын соёлын ордон', 'убтз ын соёлын ордон', 'төмөр замын соёлын ордон', 'gan zam palace'], lat: 47.9144, lng: 106.8858, crowd: 700 },
  { name: 'Тусгаар тогтнолын ордон', shortName: 'Тусгаар тогтнол', category: 'hall', aliases: ['тусгаар тогтнолын ордон', 'independence palace'], lat: 47.9219, lng: 106.9163, crowd: 600 },
  { name: 'Цэргийн дуу бүжгийн эрдмийн чуулга', shortName: 'ЦДБЭЧ', category: 'theatre', aliases: ['цэргийн дуу бүжгийн эрдмийн чуулга', 'цэргийн дуу бүжгийн чуулга', 'цдбэч'], lat: 47.9162, lng: 106.9686, crowd: 500 },
  { name: 'Үндэсний Урлагийн Их Театр', shortName: 'ҮУИТ', category: 'theatre', aliases: ['үндэсний урлагийн их театр', 'үуит'], lat: 47.9163, lng: 106.9178, crowd: 500 },
  { name: 'The Grand Hill', shortName: 'Grand Hill', category: 'hall', aliases: ['the grand hill', 'grand hill', 'гранд хилл', 'гранд хил'], lat: 47.9149, lng: 106.8902, crowd: 400 },
  { name: 'Тэнгис кино театр', shortName: 'Тэнгис', category: 'cinema', aliases: ['тэнгис кино театр', 'тэнгис кинотеатр', 'тэнгис 1', 'tengis 1', 'tengis cinema', 'tengis'], lat: 47.9228, lng: 106.9048, crowd: 400 },
  { name: 'Тэнгис Гэгээнтэн', shortName: 'Гэгээнтэн', category: 'cinema', aliases: ['тэнгис гэгээнтэн', 'гэгээнтэн кино театр', 'gegeenten', 'tengis gegeenten'], lat: 47.8977, lng: 106.9089, crowd: 300 },
  { name: 'Өргөө 1,5 IMAX Хороолол', shortName: 'Өргөө IMAX', category: 'cinema', aliases: ['өргөө 1', 'өргөө 1,5', 'өргөө хороолол', 'өргөө imax', 'urgoo 1', 'urgoo imax'], lat: 47.9233, lng: 106.8748, crowd: 400 },
  { name: 'Өргөө 7 Парк-Од', shortName: 'Өргөө 7', category: 'cinema', aliases: ['өргөө 7', 'парк-од', 'парк од', 'park od', 'park-od', 'urgoo 7'], lat: 47.9025, lng: 106.9425, crowd: 400 },
  { name: 'Prime Cineplex Зайсан', shortName: 'Prime Зайсан', category: 'cinema', aliases: ['prime cineplex зайсан', 'zaisan - зайсан', 'prime zaisan', 'прайм зайсан'], lat: 47.8879, lng: 106.9114, crowd: 350 },
  { name: 'Prime Cineplex Энканто', shortName: 'Prime Энканто', category: 'cinema', aliases: ['prime cineplex энканто', 'encanto - энканто', 'prime encanto', 'прайм энканто'], lat: 47.9061, lng: 106.9317, crowd: 350 },
  { name: 'Prime Cineplex Ботаник', shortName: 'Prime Ботаник', category: 'cinema', aliases: ['prime cineplex ботаник', 'botanic - ботаник', 'prime botanic', 'прайм ботаник'], lat: 47.9172, lng: 106.9965, crowd: 300 },
  { name: 'Prime Cineplex Драгон', shortName: 'Prime Драгон', category: 'cinema', aliases: ['prime cineplex драгон', 'dragon - драгон', 'prime dragon', 'прайм драгон'], lat: 47.9116, lng: 106.829, crowd: 350 },
  { name: 'Улаанбаатар театр', shortName: 'УБ театр', category: 'theatre', aliases: ['улаанбаатар театр', 'улаанбаатар чуулга', 'ulaanbaatar theatre', 'ulaanbaatar theater'], lat: 47.9225, lng: 106.9242, crowd: 500 },
  { name: 'ITC таур / Ballroom ZU', shortName: 'ITC / ZU', category: 'hall', aliases: ['itc таур', 'itc tower', 'ballroom zu', 'zu танхим'], lat: 47.914, lng: 106.922, crowd: 400 },
  { name: 'РЦНК (Русский дом)', shortName: 'РЦНК', category: 'hall', aliases: ['рцнк', 'русский дом', 'оросын шинжлэх ухаан соёлын төв', 'оросын соёлын төв'], lat: 47.9242, lng: 106.9498, crowd: 450 },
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
// Газрын зургийн байнгын цэгүүд (нэг барилга = нэг цэг)
// ---------------------------------------------------------------------------

export interface Landmark {
  /** Тогтвортой түлхүүр (баталгаажуулалт, сонголтод). */
  id: string;
  name: string;
  shortName: string;
  category: VenueCategory;
  lat: number;
  lng: number;
  /** Нэг барилгад хэд хэдэн байгууллага байвал хамгийн их багтаамж. */
  crowd: number;
  /** Энэ цэгт багтсан лавлахын бүх нэр (УДЭТ + ҮУИТ гэх мэт). */
  members: string[];
}

/** Хоёр цэгийн хоорондох зай, метрээр (хотын хэмжээнд хангалттай нарийвчлалтай). */
export function distanceMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const dLat = (a.lat - b.lat) * 111_320;
  const dLng = (a.lng - b.lng) * 111_320 * Math.cos(((a.lat + b.lat) / 2) * (Math.PI / 180));
  return Math.hypot(dLat, dLng);
}

/** Ижил барилга гэж үзэх зай. Ойролцоо ч өөр барилгуудыг (УДБЭТ, Хүүхэлдэйн театр) нийлүүлэхгүй. */
const SAME_BUILDING_M = 30;

function buildLandmarks(): Landmark[] {
  const out: Landmark[] = [];
  for (const v of VENUES) {
    const existing = out.find((l) => distanceMeters(l, v) <= SAME_BUILDING_M);
    if (existing) {
      existing.members.push(v.name);
      existing.crowd = Math.max(existing.crowd, v.crowd);
    } else {
      out.push({ id: `lm:${out.length + 1}:${v.lat.toFixed(4)},${v.lng.toFixed(4)}`, name: v.name, shortName: v.shortName, category: v.category, lat: v.lat, lng: v.lng, crowd: v.crowd, members: [v.name] });
    }
  }
  return out;
}

/** Давхардалгүй байнгын цэгүүд — физик газар бүр нэг удаа. */
export const LANDMARKS: Landmark[] = buildLandmarks();

/** Лавлахын нэрээр тухайн газрын цэгийг олно. */
export function landmarkOfVenue(name: string): Landmark | null {
  return LANDMARKS.find((l) => l.members.includes(name)) ?? null;
}
