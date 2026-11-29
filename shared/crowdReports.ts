/**
 * Нэг товшилтын баталгаажуулалт «Хүн байна уу?» (Үе шат 4) — цэвэр функцүүд.
 * Сервер нь зөвхөн нийлбэр тоо буцаана (`ubzamch_crowd_report_summary`); төхөөрөмжийн дугаар, байршил ирэхгүй.
 */
import { haversineKm, type LatLng } from './topBanner.js';
import { isStopped, type GpsSample } from './stationary.js';

/** Энэ зайд ойртоход асууна. */
export const PROMPT_RADIUS_M = 300;
/** Асуулт өөрөө хаагдах хугацаа. */
export const PROMPT_TIMEOUT_MS = 20_000;
/** Байна / Байхгүй хэдэн минут тоологдох. */
export const YES_NO_WINDOW_MIN = 30;
/** «Нислэг саатсан» хэдэн минут тоологдох. */
export const DELAY_WINDOW_MIN = 60;
/** Нэг цэгт нэг төхөөрөмж хэдэн минутад нэг л удаа хариулна. */
export const ANSWER_COOLDOWN_MIN = 60;
/** «Нислэг саатсан»-д хамаарах нислэг: хуваарийн цаг одооноос энэ хүрээнд. */
export const DELAY_FLIGHT_WINDOW = { beforeMin: 60, afterMin: 90 } as const;

export type CrowdAnswer = 'yes' | 'no' | 'delayed';
export type ReportKind = 'venue' | 'hub' | 'zone' | 'signal';

export interface PromptIntent extends LatLng {
  targetId: string;
  expiresAt: number;
}

export interface PromptCheck {
  intent: PromptIntent | null;
  pos: LatLng | null;
  now: number;
  /** Энэ төхөөрөмж аль цэгт хэзээ хариулсан (ms). */
  answeredAt: Readonly<Record<string, number>>;
  /** Энэ санаанд аль хэдийн асуусан эсэх (`promptKey`). */
  promptedKeys: ReadonlySet<string>;
}

/** Нэг санаанд нэг л удаа асууна: цэг + санааны дуусах цаг. */
export function promptKey(intent: Pick<PromptIntent, 'targetId' | 'expiresAt'>): string {
  return `${intent.targetId}@${intent.expiresAt}`;
}

/** Идэвхтэй санаатай, цэгээс ≤ 300 м, энэ цагт хариулаагүй, энэ санаанд асуугаагүй үед л. */
export function shouldPrompt(c: PromptCheck): boolean {
  const { intent, pos, now } = c;
  if (!intent || !pos || intent.expiresAt <= now) return false;
  if (haversineKm(pos, intent) * 1000 > PROMPT_RADIUS_M) return false;
  const answered = c.answeredAt[intent.targetId];
  if (answered !== undefined && now - answered < ANSWER_COOLDOWN_MIN * 60_000) return false;
  return !c.promptedKeys.has(promptKey(intent));
}

/**
 * «Нислэг саатсан» аль нислэгт хамаарах: жолооч дарсан нислэг (байвал), үгүй бол хуваарийн цаг нь одоод хамгийн
 * ойр (60 мин өмнөөс 90 мин дараа хүртэл). Олдохгүй бол null — товч харагдахгүй.
 */
export function delayFlightFor(
  flights: { flightNo: string | null | undefined; scheduledAt: number }[],
  now: number,
  preferred: string | null = null,
): string | null {
  const inWindow = flights.filter(
    (f): f is { flightNo: string; scheduledAt: number } =>
      !!f.flightNo && f.scheduledAt >= now - DELAY_FLIGHT_WINDOW.beforeMin * 60_000 && f.scheduledAt <= now + DELAY_FLIGHT_WINDOW.afterMin * 60_000,
  );
  if (preferred && inWindow.some((f) => f.flightNo === preferred)) return preferred;
  inWindow.sort((a, b) => Math.abs(a.scheduledAt - now) - Math.abs(b.scheduledAt - now) || a.flightNo.localeCompare(b.flightNo));
  return inWindow[0]?.flightNo ?? null;
}

export interface TargetTally {
  yes: number;
  no: number;
  lastAt: number;
}

export interface DelayTally {
  n: number;
  lastAt: number;
}

export interface ReportSummary {
  targets: Map<string, TargetTally>;
  delays: Map<string, DelayTally>;
}

export const EMPTY_SUMMARY: ReportSummary = { targets: new Map(), delays: new Map() };

const count = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : 0);
const time = (v: unknown) => (typeof v === 'string' ? Date.parse(v) : NaN);

/** RPC-ийн хариу → Map. Буруу бол null (дуудагч сүүлийн мэдээллийг хадгална). */
export function parseReportSummary(data: unknown): ReportSummary | null {
  if (!data || typeof data !== 'object') return null;
  const r = data as { ok?: unknown; targets?: unknown; delays?: unknown };
  if (r.ok !== true || !r.targets || typeof r.targets !== 'object' || !r.delays || typeof r.delays !== 'object') return null;
  const targets = new Map<string, TargetTally>();
  for (const [id, v] of Object.entries(r.targets as Record<string, Record<string, unknown>>)) {
    const t = { yes: count(v?.yes), no: count(v?.no), lastAt: time(v?.last_at) };
    if ((t.yes > 0 || t.no > 0) && Number.isFinite(t.lastAt)) targets.set(id, t);
  }
  const delays = new Map<string, DelayTally>();
  for (const [flight, v] of Object.entries(r.delays as Record<string, Record<string, unknown>>)) {
    const d = { n: count(v?.n), lastAt: time(v?.last_at) };
    if (d.n > 0 && Number.isFinite(d.lastAt)) delays.set(flight, d);
  }
  return { targets, delays };
}

/**
 * Картын мөр: «3 жолооч баталсан» эсвэл «Хүн байхгүй гэж 2 жолооч мэдээлсэн». Олонх нь хамаарна
 * (тэнцвэл баталсан). Мэдээлэлгүй бол null.
 */
export function confirmationText(t: Pick<TargetTally, 'yes' | 'no'> | undefined): string | null {
  if (!t || (t.yes === 0 && t.no === 0)) return null;
  return t.no > t.yes ? `Хүн байхгүй гэж ${t.no} жолооч мэдээлсэн` : `${t.yes} жолооч баталсан`;
}

export function minutesAgo(at: number, now: number): string {
  const m = Math.max(0, Math.floor((now - at) / 60_000));
  return m < 1 ? 'дөнгөж сая' : `${m} мин өмнө`;
}

/** Нислэгийн мөр: «2 жолооч саатсан гэж мэдээлсэн · 10 мин өмнө». 60 минутаас хуучин бол null. */
export function delayText(d: DelayTally | undefined, now: number): string | null {
  if (!d || d.n <= 0 || now - d.lastAt > DELAY_WINDOW_MIN * 60_000) return null;
  return `${d.n} жолооч саатсан гэж мэдээлсэн · ${minutesAgo(d.lastAt, now)}`;
}

/** Шилдэг 3-ын «Хүн байхгүй» торгуульд: сүүлийн 30 минутын «Байхгүй» тоо (Үе шат 2-ийн `noReports`). */
export function noReportsFor(summary: ReportSummary, targetId: string | null): number {
  return targetId ? (summary.targets.get(targetId)?.no ?? 0) : 0;
}

export interface LocalReport {
  targetId: string;
  answer: CrowdAnswer;
  flightNo: string | null;
  at: number;
}

/** Supabase-гүй (демо) горим: энэ төхөөрөмжийн хариултуудаас серверийн дүрмээр нийлбэр гаргана. */
export function localSummary(reports: LocalReport[], now: number): ReportSummary {
  const targets = new Map<string, TargetTally>();
  const delays = new Map<string, DelayTally>();
  for (const r of reports) {
    if (r.answer === 'delayed') {
      if (!r.flightNo || now - r.at > DELAY_WINDOW_MIN * 60_000) continue;
      const d = delays.get(r.flightNo) ?? { n: 0, lastAt: 0 };
      delays.set(r.flightNo, { n: d.n + 1, lastAt: Math.max(d.lastAt, r.at) });
      continue;
    }
    if (now - r.at > YES_NO_WINDOW_MIN * 60_000) continue;
    const t = targets.get(r.targetId) ?? { yes: 0, no: 0, lastAt: 0 };
    targets.set(r.targetId, { yes: t.yes + (r.answer === 'yes' ? 1 : 0), no: t.no + (r.answer === 'no' ? 1 : 0), lastAt: Math.max(t.lastAt, r.at) });
  }
  return { targets, delays };
}

/** Админы харьцуулалтын мөр. */
export interface AccuracyRow {
  target_id: string;
  target_name: string;
  target_kind: ReportKind;
  total: number;
  yes: number;
  no: number;
  delayed: number;
  avg_predicted_crowd: number | null;
  peak_yes: number;
  peak_no: number;
  drivers: number;
  last_at: string;
}

/** «Таамаг зөв» хувь: Байна / (Байна + Байхгүй). Хариултгүй бол null. */
export function hitRate(r: Pick<AccuracyRow, 'yes' | 'no'>): number | null {
  const n = r.yes + r.no;
  return n === 0 ? null : Math.round((r.yes / n) * 100);
}

/** Админд: таамгийг засах шаардлагатай эсэхийн товч дүгнэлт. */
export function accuracyVerdict(r: Pick<AccuracyRow, 'yes' | 'no'>): 'ok' | 'overestimated' | 'few' {
  const n = r.yes + r.no;
  if (n < 3) return 'few';
  return (hitRate(r) ?? 0) < 50 ? 'overestimated' : 'ok';
}

/**
 * «Жолооч нар баталлаа» төлвийн эх сурвалж (хуучин «Үнэн байна» товчийг сольсон): цэг тус бүрийн сүүлийн 30 минутын
 * «Байна» тоо — «Байхгүй» нь олонх бол 0 (зөрчилтэй үед баталсан гэж харуулахгүй). `elevateByConfirmations`-д өгнө.
 */
export function confirmedYesCounts(summary: ReportSummary): Map<string, number> {
  const out = new Map<string, number>();
  for (const [id, t] of summary.targets) if (t.yes > 0 && t.yes >= t.no) out.set(id, t.yes);
  return out;
}

/**
 * Одоо асуух уу: `shouldPrompt` (санаа, ≤ 300 м, хариулаагүй, асуугаагүй) БА жолооч зогссон (shared/stationary.ts).
 * 300 м дотор хөдөлж байвал false — санаа хүчинтэй байх хугацаанд дахин шалгагдаж, зогсмогц true болно.
 */
export function shouldPromptNow(c: PromptCheck, samples: GpsSample[]): boolean {
  return shouldPrompt(c) && isStopped(samples, c.now);
}
