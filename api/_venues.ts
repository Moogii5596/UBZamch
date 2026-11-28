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
  { name: 'Улсын цирк', aliases: ['улсын цирк', 'аса цирк', 'asa circus', 'цирк'], lat: 47.9125, lng: 106.9114, crowd: 1500 },
  { name: 'Чингис зочид буудал', aliases: ['чингис зочид буудал', 'chinggis hotel', 'chinggis khaan hotel'], lat: 47.9214, lng: 106.9428, crowd: 400 },
  { name: 'Шангри-Ла', aliases: ['шангри-ла', 'шангри ла', 'шангрила', 'shangri-la', 'shangri la', 'shangrila'], lat: 47.9116, lng: 106.9242, crowd: 800 },
  { name: 'МУБИС', aliases: ['мубис'], lat: 47.9212, lng: 106.9261, crowd: 300 },
  { name: 'Улсын филармони', aliases: ['улсын филармони', 'филармони'], lat: 47.9192, lng: 106.9195, crowd: 450 },
  { name: 'Хүүхэлдэйн театр', aliases: ['хүүхэлдэйн театр'], lat: 47.9186, lng: 106.919, crowd: 250 },
  { name: 'Түмэн Эх чуулга', aliases: ['түмэн эх чуулга', 'түмэн эх', 'tumen ekh'], lat: 47.9126, lng: 106.9183, crowd: 250 },
  { name: 'Zaisan Hill', aliases: ['zaisan hill', 'зайсан хилл', 'зайсан хил'], lat: 47.8878, lng: 106.9145, crowd: 600 },
];

function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/[«»"'“”.,()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Газрын нэрийг лавлахтай тулгана (том/жижиг үсэг үл харгалзана, хамгийн урт таарсан нь ялна).
 * `minAliasLength`: чөлөөт текст (тайлбар гэх мэт) дотроос хайхад богино, ерөнхий
 * alias-ууд («цирк», «стө») санамсаргүй таарахаас сэргийлж урт alias-аар хязгаарлана.
 */
export function matchVenue(raw: string | null | undefined, minAliasLength = 0): Venue | null {
  if (!raw) return null;
  const text = normalize(raw);
  if (!text) return null;
  let best: { venue: Venue; len: number } | null = null;
  for (const venue of VENUES) {
    for (const alias of venue.aliases) {
      if (alias.length >= minAliasLength && text.includes(alias) && (!best || alias.length > best.len)) {
        best = { venue, len: alias.length };
      }
    }
  }
  return best?.venue ?? null;
}
