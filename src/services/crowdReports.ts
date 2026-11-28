/**
 * «Хүн байна уу?» (Үе шат 4): хариулт илгээх, нийлбэрийг татах, админы харьцуулалт.
 * Сервер зөвхөн нийлбэр буцаана. Сүлжээ алдвал UI-д чимээгүй: сүүлийн нийлбэр хэвээр, хариулт нэг удаа
 * дараагийн татахад дахин илгээгдэнэ. Supabase-гүй (демо) горимд энэ төхөөрөмжийн хариултаар л тоолно.
 */
import { supabase } from '../lib/supabase';
import { getOrCreateDeviceHash } from '../lib/deviceId';
import {
  ANSWER_COOLDOWN_MIN,
  DELAY_WINDOW_MIN,
  localSummary,
  parseReportSummary,
  type AccuracyRow,
  type CrowdAnswer,
  type LocalReport,
  type ReportKind,
  type ReportSummary,
} from '../../shared/crowdReports';

const KEYS = { answered: 'ubz.crowdAnswered.v1', prompted: 'ubz.crowdPrompted.v1', local: 'ubz.crowdReports.v1', pending: 'ubz.crowdPending.v1' } as const;
const MIN = 60_000;
const OFFLINE = 'Илгээж чадсангүй. Сүлжээгээ шалгаад дахин оролдоно уу.';

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* хадгалах боломжгүй — зөвхөн энэ удаад */
  }
}

/** Энэ төхөөрөмж аль цэгт хэзээ хариулсан (сүүлийн 60 мин). */
export function answeredAt(now = Date.now()): Record<string, number> {
  const all = read<Record<string, number>>(KEYS.answered, {});
  const fresh = Object.fromEntries(Object.entries(all).filter(([, at]) => now - at < ANSWER_COOLDOWN_MIN * MIN));
  if (Object.keys(fresh).length !== Object.keys(all).length) write(KEYS.answered, fresh);
  return fresh;
}

/** Аль хэдийн асуусан санаанууд (`promptKey`) — дуусах цагтай нь хадгалж, хуучирсныг хаяна. */
export function promptedKeys(now = Date.now()): Set<string> {
  const all = read<Record<string, number>>(KEYS.prompted, {});
  const fresh = Object.fromEntries(Object.entries(all).filter(([, exp]) => exp > now));
  if (Object.keys(fresh).length !== Object.keys(all).length) write(KEYS.prompted, fresh);
  return new Set(Object.keys(fresh));
}

export function markPrompted(key: string, expiresAt: number): void {
  write(KEYS.prompted, { ...read<Record<string, number>>(KEYS.prompted, {}), [key]: expiresAt });
}

export interface ReportInput {
  targetId: string;
  name: string;
  kind: ReportKind;
  answer: CrowdAnswer;
  flightNo: string | null;
  predictedCrowd: number | null;
  predictedState: 'peak' | 'surge' | 'idle' | null;
}

export type ReportOutcome = 'ok' | 'already' | 'failed';

async function send(r: ReportInput): Promise<ReportOutcome> {
  if (!supabase) return 'ok';
  try {
    const { data, error } = await supabase.rpc('ubzamch_submit_crowd_report', {
      p_target_id: r.targetId,
      p_target_name: r.name.slice(0, 120),
      p_target_kind: r.kind,
      p_answer: r.answer,
      p_flight_no: r.flightNo,
      p_predicted_crowd: r.predictedCrowd,
      p_predicted_state: r.predictedState,
      p_device_hash: getOrCreateDeviceHash(),
    });
    if (error || !data) return 'failed';
    const res = data as { ok?: boolean; already?: boolean };
    return res.ok ? 'ok' : res.already ? 'already' : 'failed';
  } catch {
    return 'failed';
  }
}

/** Хариулт. Хэзээ ч throw хийхгүй; алдвал хүлээлгэнд үлдээнэ (нэг л хариулт). */
export async function submitReport(r: ReportInput, now = Date.now()): Promise<ReportOutcome> {
  write(KEYS.answered, { ...answeredAt(now), [r.targetId]: now });
  if (!supabase) {
    const local = read<LocalReport[]>(KEYS.local, []).filter((x) => now - x.at < DELAY_WINDOW_MIN * MIN);
    write(KEYS.local, [...local, { targetId: r.targetId, answer: r.answer, flightNo: r.flightNo, at: now }]);
    return 'ok';
  }
  const outcome = await send(r);
  write(KEYS.pending, outcome === 'failed' ? { ...r, at: now } : null);
  return outcome;
}

/** Нийлбэр. Алдвал null — дуудагч сүүлийнхийг хадгална. */
export async function fetchReportSummary(now = Date.now()): Promise<ReportSummary | null> {
  if (!supabase) return localSummary(read<LocalReport[]>(KEYS.local, []), now);
  const pending = read<(ReportInput & { at: number }) | null>(KEYS.pending, null);
  if (pending) {
    // 10 минутаас хуучирсан хариултыг дахин илгээхгүй — «одоо хүн байна уу» гэсэн асуултын утга алдагдана.
    if (now - pending.at > 10 * MIN || (await send(pending)) !== 'failed') write(KEYS.pending, null);
  }
  try {
    const { data, error } = await supabase.rpc('ubzamch_crowd_report_summary', { p_target_ids: null });
    return error ? null : parseReportSummary(data);
  } catch {
    return null;
  }
}

/** /admin → «Таамаг ↔ баталгаа»: сүүлийн `days` хоногийн цэг тус бүрийн харьцуулалт. */
export async function adminCrowdAccuracy(pin: string, days: number): Promise<AccuracyRow[]> {
  if (!supabase) throw new Error('Supabase холбогдоогүй (демо горим)');
  const { data, error } = await supabase.rpc('ubzamch_admin_crowd_accuracy', { p_pin: pin, p_days: days });
  if (error || !data) throw new Error(OFFLINE);
  const r = data as { ok: boolean; error?: string; rows?: AccuracyRow[] };
  if (!r.ok) throw new Error(r.error ?? OFFLINE);
  return r.rows ?? [];
}
