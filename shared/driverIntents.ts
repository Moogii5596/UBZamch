/**
 * «Хэдэн жолооч явж байна» — цэвэр туслахууд (Үе шат 3). Сервер нь зөвхөн цэг тус бүрийн тоог буцаадаг
 * (`ubzamch_intent_counts`); төхөөрөмжийн дугаар, байршил клиентэд хэзээ ч ирэхгүй.
 */

/** «Очих» дарснаас хойш санаа хүчинтэй байх хугацаа. */
export const INTENT_TTL_MIN = 30;
export const AIRPORT_TARGET = 'hub:airport';

/** Нэр дэвшигч / картын id → санааны цэгийн id. Эрэлтийн цэг биш бол (24ц цэг, жишээ мэдээлэл) null. */
export function intentTargetFor(id: string): string | null {
  // Нислэг тус бүр биш, нисэх буудал руу явна.
  if (id.startsWith('flight:')) return AIRPORT_TARGET;
  if (id.startsWith('hub:') || id.startsWith('zone:') || id.startsWith('sig:') || id.startsWith('lm:') || id.startsWith('custom:')) {
    return id.length >= 3 && id.length <= 200 ? id : null;
  }
  return null;
}

export type IntentCounts = ReadonlyMap<string, number>;

/** RPC-ийн хариуг шалгаж Map болгоно. Буруу бол null (сүүлийн мэдэгдэж буй тоог хадгална). */
export function parseIntentCounts(data: unknown): Map<string, number> | null {
  if (!data || typeof data !== 'object') return null;
  const r = data as { ok?: unknown; counts?: unknown };
  if (r.ok !== true || !r.counts || typeof r.counts !== 'object' || Array.isArray(r.counts)) return null;
  const out = new Map<string, number>();
  for (const [k, v] of Object.entries(r.counts as Record<string, unknown>)) {
    if (typeof v === 'number' && Number.isInteger(v) && v > 0) out.set(k, v);
  }
  return out;
}

/** Нэр дэвшигч / картын id-д харгалзах тоо (нислэг → нисэх буудлын тоо). */
export function headingFor(counts: IntentCounts, id: string): number {
  const target = intentTargetFor(id);
  return target ? (counts.get(target) ?? 0) : 0;
}

/** «3 жолооч явж байна» / «Одоогоор жолооч явж байгаа гэж бүртгэгдээгүй». */
export function headingText(n: number): string {
  return n > 0 ? `${n} жолооч явж байна` : 'Одоогоор тийшээ явж буй жолооч алга';
}

export interface LocalIntent {
  targetId: string;
  expiresAt: number;
  /** Цэгийн байршил — Үе шат 4-ийн «Хүн байна уу?» ойртолтын шалгалтад (зөвхөн энэ төхөөрөмжид хадгална). */
  lat?: number;
  lng?: number;
  /** Нислэгийг дарж очсон бол түүний дугаар («Нислэг саатсан»-д). */
  flightNo?: string | null;
  /** Цэгийн нэр (цэг газрын зурагнаас алга болсон ч асуултад харуулна). */
  name?: string;
}

/**
 * Supabase-гүй (демо) горимд энэ төхөөрөмжийн санаагаар тоо гаргана — серверийн дүрэмтэй ижил:
 * нэг төхөөрөмж нэг л цэг, хугацаа дууссан бол тоологдохгүй.
 */
export function localCounts(intent: LocalIntent | null, now: number): Map<string, number> {
  return intent && intent.expiresAt > now ? new Map([[intent.targetId, 1]]) : new Map();
}

/** Нэг цагт санаа солих дээд тоо (migration 0022-той ижил). */
export const INTENT_CHANGES_PER_HOUR = 10;

export type SetIntentOutcome = 'ok' | 'limited' | 'failed';

/**
 * `ubzamch_set_intent`-ийн хариуг ангилна. `limited` — серверт өмнөх санаа хэвээр (хязгаар);
 * `failed` — сүлжээ / бусад алдаа (дахин илгээж болно).
 */
export function classifySetIntent(data: unknown, error: unknown): SetIntentOutcome {
  if (error || !data || typeof data !== 'object') return 'failed';
  const r = data as { ok?: unknown; rate_limited?: unknown };
  if (r.ok === true) return 'ok';
  return r.rate_limited === true ? 'limited' : 'failed';
}
