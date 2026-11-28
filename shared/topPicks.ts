/**
 * «Одоо очих шилдэг 3» — одоо очиход хамгийн ашигтай газруудыг эрэмбэлэх ЦЭВЭР функц.
 * Бүх жин `PICK_WEIGHTS`-д (нэг газар тохируулна); UI, сүлжээ, цагийн бүсээс үл хамаарна.
 *
 * Оноо (0..1 орчим):
 *   crowd    — хүлээгдэж буй хүний тоо: crowd / (crowd + 1,000) — 1,000 хүн = 0.5, 3,000 = 0.75
 *   × kind   — эх сурвалжийн найдвартай байдал: хуваарьт эвент / нислэг 1, буудал 0.9, амьд дохио 0.8,
 *              цаг-гарагийн загвараар тооцсон эрэлтийн бүс 0.7
 *   timing   — хүмүүс гарах хүртэлх минут: 0–20 мин (ба яг одоо) = 1, 20–60 мин шугаман буурна, 60+ = орохгүй
 *   distance — жолоочийн GPS-ээс зай: 0 км = 1, 5 км = 0.5 … (GPS-гүй бол энэ хэсэг хасагдаж, бусад жин дахин хуваарилагдана)
 *   − drivers — тийшээ явж буй жолоочийн тоо, хүлээгдэж буй такси хэрэглэгчтэй харьцуулсан торгууль (Үе шат 3)
 *   × noReports — сүүлийн 30 минутад ≥ 2 «Хүн байхгүй» мэдээлэл → оноог бууруулна (Үе шат 4)
 */
import { fmtKm, haversineKm, type LatLng } from './topBanner.js';

export type PickKind = 'venue' | 'flight' | 'hub' | 'zone' | 'signal';

export interface PickCandidate extends LatLng {
  id: string;
  kind: PickKind;
  name: string;
  crowd: number | null;
  /** Хүмүүс гарч эхлэх хүртэлх минут. ≤ 0 = яг одоо гарч байна. */
  minutesToExit: number;
  /** Тийшээ явж буй жолооч (Үе шат 3); мэдэгдэхгүй бол 0. */
  driversHeading?: number;
  /** Сүүлийн 30 минутын «Хүн байхгүй» мэдээлэл (Үе шат 4). */
  noReports?: number;
  /** Жолооч нар «Үнэн байна» гэж баталсан (сүүлийн 30 мин) — шалтгааны бичвэрт. */
  confirmed?: boolean;
  /** Нислэг: дугаар (Үе шат 4-ийн «Нислэг саатсан»-д). */
  flightNo?: string | null;
}

export const PICK_WEIGHTS = {
  crowd: 0.35,
  timing: 0.35,
  distance: 0.3,
  /** Жолоочийн өрсөлдөөний торгуулийн дээд хэмжээ (бүх хүлээгдэж буй хэрэглэгчийг жолооч нар «авсан» үед). */
  drivers: 0.5,
  /** Энэ хүний тоонд crowd оноо 0.5. */
  crowdHalf: 1_000,
  /** Төрлийн найдвартай байдал (хуваарьт > загварын таамаг). */
  kindVenue: 1,
  kindFlight: 1,
  kindHub: 0.9,
  kindSignal: 0.8,
  kindZone: 0.7,
  /** Мэдэгдэхгүй хүний тооны (амьд дохио) оноо. */
  unknownCrowd: 0.25,
  /** Энэ хүртэлх минут — хамгийн сайн. */
  bestWindowMin: 20,
  /** Энэ минутаас хол бол жагсаалтад орохгүй. */
  maxLeadMin: 60,
  /** 60 минутын захын timing оноо. */
  timingFloor: 0.1,
  /** Энэ зайд distance оноо 0.5. */
  distanceHalfKm: 5,
  /** Хүмүүсийн хэдэн хувь такси барина (жолоочийн торгуульд). */
  taxiShare: 0.05,
  /** ≥ noReportsMin «Хүн байхгүй» бол оноог энэ коэффициентоор үржүүлнэ. */
  noReportsMin: 2,
  noReportsFactor: 0.3,
  /** Шилдэг жагсаалтын хоорондох хамгийн бага зай (ижил газар хоёр мөр эзлэхгүй). */
  minSeparationKm: 0.2,
} as const;

export type PickWeights = { -readonly [K in keyof typeof PICK_WEIGHTS]: number };

export interface PickScore {
  crowd: number;
  timing: number;
  /** GPS-гүй бол null. */
  distance: number | null;
  driverPenalty: number;
  noReportsApplied: boolean;
  total: number;
}

export interface TopPick {
  candidate: PickCandidate;
  distanceKm: number | null;
  score: PickScore;
}

export function crowdPart(crowd: number | null, w: PickWeights = PICK_WEIGHTS): number {
  if (crowd === null || crowd <= 0) return w.unknownCrowd;
  return crowd / (crowd + w.crowdHalf);
}

export function kindFactor(kind: PickKind, w: PickWeights = PICK_WEIGHTS): number {
  return { venue: w.kindVenue, flight: w.kindFlight, hub: w.kindHub, signal: w.kindSignal, zone: w.kindZone }[kind];
}

/** 0–20 мин (ба яг одоо) = 1 · 20→60 мин: 1→0.1 · 60+ = 0 (жагсаалтаас хасагдана). */
export function timingPart(minutesToExit: number, w: PickWeights = PICK_WEIGHTS): number {
  if (minutesToExit <= w.bestWindowMin) return 1;
  if (minutesToExit > w.maxLeadMin) return 0;
  const t = (minutesToExit - w.bestWindowMin) / (w.maxLeadMin - w.bestWindowMin);
  return 1 - t * (1 - w.timingFloor);
}

export function distancePart(km: number, w: PickWeights = PICK_WEIGHTS): number {
  return 1 / (1 + Math.max(0, km) / w.distanceHalfKm);
}

/** Явж буй жолооч ÷ хүлээгдэж буй такси хэрэглэгч (≥ 1) — 1-ээр хязгаарлаж, жингээр үржүүлнэ. */
export function driverPenalty(drivers: number, crowd: number | null, w: PickWeights = PICK_WEIGHTS): number {
  if (drivers <= 0) return 0;
  const riders = Math.max(1, (crowd ?? 0) * w.taxiShare);
  return w.drivers * Math.min(1, drivers / riders);
}

export function scoreCandidate(c: PickCandidate, distanceKm: number | null, w: PickWeights = PICK_WEIGHTS): PickScore {
  const crowd = crowdPart(c.crowd, w);
  const timing = timingPart(c.minutesToExit, w);
  const distance = distanceKm === null ? null : distancePart(distanceKm, w);
  const base =
    distance === null
      ? (w.crowd * crowd + w.timing * timing) / (w.crowd + w.timing)
      : (w.crowd * crowd + w.timing * timing + w.distance * distance) / (w.crowd + w.timing + w.distance);
  const penalty = driverPenalty(c.driversHeading ?? 0, c.crowd, w);
  const noReportsApplied = (c.noReports ?? 0) >= w.noReportsMin;
  const total = timing === 0 ? 0 : Math.max(0, base * kindFactor(c.kind, w) - penalty) * (noReportsApplied ? w.noReportsFactor : 1);
  return { crowd, timing, distance, driverPenalty: penalty, noReportsApplied, total };
}

/**
 * Шилдэг `n` газар. 60 минутаас хол / оноо 0 газар орохгүй. Өмнө сонгогдсоноос 200 м дотор байгааг алгасна
 * (нэг газрын нислэг ба буудал, бүс ба газар давхардахгүй). Тэнцвэл id-аар — гаралт тогтвортой.
 */
export function pickTop(candidates: PickCandidate[], gps: LatLng | null, n = 3, w: PickWeights = PICK_WEIGHTS): TopPick[] {
  const scored = candidates
    .map((candidate) => {
      const distanceKm = gps ? haversineKm(gps, candidate) : null;
      return { candidate, distanceKm, score: scoreCandidate(candidate, distanceKm, w) };
    })
    .filter((p) => p.score.total > 0)
    .sort((a, b) => b.score.total - a.score.total || (a.candidate.id < b.candidate.id ? -1 : a.candidate.id > b.candidate.id ? 1 : 0));
  const out: TopPick[] = [];
  for (const p of scored) {
    if (out.some((q) => haversineKm(q.candidate, p.candidate) < w.minSeparationKm)) continue;
    out.push(p);
    if (out.length >= n) break;
  }
  return out;
}

/** Төлөвийн богино бичвэр: «15 минутын дараа тарна», «Яг одоо тарж байна», «Жолооч нар баталлаа». */
export function pickWhen(c: Pick<PickCandidate, 'kind' | 'minutesToExit' | 'confirmed'>): string {
  if (c.confirmed) return 'Жолооч нар баталлаа';
  const m = Math.ceil(c.minutesToExit);
  const now = m <= 0;
  return {
    venue: now ? 'Яг одоо тарж байна' : `${m} минутын дараа тарна`,
    flight: now ? 'Зорчигчид гарч байна' : `${m} минутын дараа зорчигч гарна`,
    hub: now ? 'Зорчигчид бууж байна' : `${m} минутын дараа ирнэ`,
    zone: now ? 'Оргил цаг' : `${m} минутын дараа оргил`,
    signal: 'Жолооч нар: хүн их байна',
  }[c.kind];
}

export function crowdText(crowd: number | null): string | null {
  return crowd && crowd > 0 ? `~${Math.round(crowd).toLocaleString('en-US')} хүн` : null;
}

/** «15 минутын дараа тарна · ~3,000 хүн» */
export function pickReason(c: Pick<PickCandidate, 'kind' | 'minutesToExit' | 'crowd' | 'confirmed'>): string {
  const crowd = crowdText(c.crowd);
  return crowd ? `${pickWhen(c)} · ${crowd}` : pickWhen(c);
}

export interface DockParts {
  title: string;
  status: string;
  /** Зай (GPS-тэй бол), хүний тоо, явж буй жолооч — энэ дарааллаар. */
  details: string[];
}

/** Доод самбар: шилдэг 3-ын №1-ийг нэг мөрөнд — «UG Arena» + «20 минутын дараа тарна · 2.7 км · ~3,000 хүн». */
export function dockParts(p: TopPick): DockParts {
  const c = p.candidate;
  const heading = c.driversHeading ?? 0;
  return {
    title: c.name,
    status: pickWhen(c),
    details: [p.distanceKm === null ? null : fmtKm(p.distanceKm), crowdText(c.crowd), heading > 0 ? `${heading} жолооч явж байна` : null].filter(
      (x): x is string => x !== null,
    ),
  };
}
