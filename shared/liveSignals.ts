/**
 * Жолооч нарын хамтын дохио: одоо байгаа цэг дээрх «Үнэн байна» (30 минутын нийтийн тоолуур) ба
 * богино настай амьд цэгүүд (🔥 хүн бужигнаж байна, 🚧 түгжрэл, 🅿️ зогсоол дүүрсэн).
 * Цэвэр функцүүд — өгөгдөл `ubzamch_live_signals`-аас (эсвэл демо горимд localStorage-аас) ирнэ.
 */
import { MIN_MS, type SurgeState } from './ubTime.js';

export type SignalType = 'surge' | 'traffic' | 'parking' | 'venue_confirm';
export type ReportSignalType = Exclude<SignalType, 'venue_confirm'>;

export interface LiveSignal {
  id: string;
  type: SignalType;
  /** Баталгаажуулсан цэгийн id (venue / hub / zone) — зөвхөн venue_confirm-д. */
  targetId: string | null;
  title: string;
  note: string | null;
  lat: number;
  lng: number;
  confirmations: number;
  createdAt: number;
  expiresAt: number;
}

export const SIGNAL_META: Record<ReportSignalType, { emoji: string; title: string; hint: string; ttlMin: number; color: string }> = {
  surge: { emoji: '🔥', title: 'Хүн бужигнаж байна', hint: '30 мин амьд радар — шинэ жил, хурим, гэнэтийн эрэлт', ttlMin: 30, color: '#F97316' },
  traffic: { emoji: '🚧', title: 'Зам хаасан / Түгжрэл', hint: '45 мин анхааруулга', ttlMin: 45, color: '#F59E0B' },
  parking: { emoji: '🅿️', title: 'Зогсоол дүүрсэн', hint: '30 мин анхааруулга', ttlMin: 30, color: '#F59E0B' },
};
export const REPORT_SIGNAL_TYPES: ReportSignalType[] = ['surge', 'traffic', 'parking'];

/** «Үнэн байна» тоолуурын цонх. */
export const CONFIRM_WINDOW_MIN = 30;
/** Тайван цэгийг идэвхтэй ногоон радар болгох баталгаажуулалтын тоо. */
export const CONFIRM_THRESHOLD = 2;
/** «Үнэн байна» дарах бүрд дохионы нас +10 мин, гэхдээ үүссэнээс хойш 60 минутаас хэтрэхгүй. */
export const UPVOTE_EXTEND_MIN = 10;
export const SIGNAL_MAX_LIFE_MIN = 60;
/** Нэг төхөөрөмж 30 минутад оруулах дээд тоо. */
export const SUBMIT_LIMIT = 3;
export const CONFIRMED_TEXT = 'Жолооч нар баталлаа · Хүн их байна';

export interface LiveSignalRow {
  id: string;
  signal_type: string;
  target_id: string | null;
  title: string;
  note: string | null;
  lat: number;
  lng: number;
  confirmations: number | null;
  created_at: string;
  expires_at: string;
}

const TYPES: SignalType[] = ['surge', 'traffic', 'parking', 'venue_confirm'];

/** Танигдахгүй төрөл, буруу огноо / координаттай мөрийг алгасна. */
export function rowToSignal(row: LiveSignalRow): LiveSignal | null {
  const createdAt = Date.parse(row.created_at);
  const expiresAt = Date.parse(row.expires_at);
  if (!TYPES.includes(row.signal_type as SignalType) || !Number.isFinite(createdAt) || !Number.isFinite(expiresAt)) return null;
  if (!Number.isFinite(row.lat) || !Number.isFinite(row.lng)) return null;
  return {
    id: row.id,
    type: row.signal_type as SignalType,
    targetId: row.target_id,
    title: row.title,
    note: row.note,
    lat: row.lat,
    lng: row.lng,
    confirmations: Math.max(1, row.confirmations ?? 1),
    createdAt,
    expiresAt,
  };
}

/** Хугацаа нь дуусаагүй дохионууд (expiresAt > now). */
export function activeSignals(signals: LiveSignal[], now: number): LiveSignal[] {
  return signals.filter((s) => s.expiresAt > now);
}

/** Газрын зурагт цэг болж харагдах дохионууд (🔥 🚧 🅿️) — хугацаа дуусаагүй, шинэ нь түрүүнд. */
export function mapSignals(signals: LiveSignal[], now: number): LiveSignal[] {
  return activeSignals(signals, now)
    .filter((s) => s.type !== 'venue_confirm')
    .sort((a, b) => b.createdAt - a.createdAt);
}

/** Цэг тус бүрийн сүүлийн 30 минутын «Үнэн байна» тоо. */
export function confirmationCounts(signals: LiveSignal[], now: number): Map<string, number> {
  const counts = new Map<string, number>();
  for (const s of signals) {
    if (s.type !== 'venue_confirm' || !s.targetId) continue;
    if (s.expiresAt <= now || s.createdAt <= now - CONFIRM_WINDOW_MIN * MIN_MS) continue;
    counts.set(s.targetId, (counts.get(s.targetId) ?? 0) + 1);
  }
  return counts;
}

/** Дохионы шинэ дуусах цаг «Үнэн байна»-ны дараа: +10 мин, үүссэнээс хойш 60 минутаас хэтрэхгүй, хэзээ ч богиносохгүй. */
export function extendedExpiry(s: Pick<LiveSignal, 'createdAt' | 'expiresAt'>): number {
  return Math.max(s.expiresAt, Math.min(s.expiresAt + UPVOTE_EXTEND_MIN * MIN_MS, s.createdAt + SIGNAL_MAX_LIFE_MIN * MIN_MS));
}

/**
 * ГОЛ ДҮРЭМ: тайван (idle) цэг 30 минутын дотор ≥ 2 жолоочийн баталгаажуулалт авбал идэвхтэй ногоон радар болно.
 * Аль хэдийн улбар шар / ногоон цэгийн төлөв өөрчлөгдөхгүй (зөвхөн тоолуур нэмэгдэнэ).
 */
export function elevateByConfirmations<T extends { id: string; state: SurgeState }>(pins: T[], counts: Map<string, number>): (T & { confirmCount: number; driverConfirmed: boolean })[] {
  return pins.map((p) => {
    const confirmCount = counts.get(p.id) ?? 0;
    const driverConfirmed = p.state === 'idle' && confirmCount >= CONFIRM_THRESHOLD;
    return { ...p, confirmCount, driverConfirmed, state: driverConfirmed ? 'peak' : p.state };
  });
}

/** «12 мин үлдсэн» */
export function signalMinutesLeft(s: Pick<LiveSignal, 'expiresAt'>, now: number): number {
  return Math.max(0, Math.ceil((s.expiresAt - now) / MIN_MS));
}
