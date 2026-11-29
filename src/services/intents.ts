/**
 * «Хэдэн жолооч явж байна» (Үе шат 3): «Очих» дарахад санаа бүртгэх, цэг тус бүрийн тоог татах.
 * Сервер зөвхөн нийлбэр тоо буцаана. Сүлжээ алдвал UI-д чимээгүй: сүүлийн тоо хэвээр, бүртгэл дараагийн
 * татахад дахин илгээгдэнэ. Supabase-гүй (демо) горимд энэ төхөөрөмжийн санаагаар л тоолно.
 */
import { supabase } from '../lib/supabase';
import { getOrCreateDeviceHash } from '../lib/deviceId';
import { INTENT_TTL_MIN, classifySetIntent, localCounts, parseIntentCounts, type LocalIntent, type SetIntentOutcome } from '../../shared/driverIntents';

const KEY = 'ubz.intent.v1';
const PENDING_KEY = 'ubz.intentPending.v1';
const MIN = 60_000;

function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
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

/** Энэ төхөөрөмжийн одоогийн санаа (хугацаа нь дуусаагүй бол). Үе шат 4-ийн ойртолтын асуултад хэрэглэнэ. */
export function getMyIntent(now = Date.now()): LocalIntent | null {
  const i = read<LocalIntent>(KEY);
  return i && typeof i.targetId === 'string' && typeof i.expiresAt === 'number' && i.expiresAt > now ? i : null;
}

async function send(targetId: string): Promise<SetIntentOutcome> {
  if (!supabase) return 'ok';
  try {
    const { data, error } = await supabase.rpc('ubzamch_set_intent', { p_target_id: targetId, p_device_hash: getOrCreateDeviceHash() });
    return classifySetIntent(data, error);
  } catch {
    return 'failed';
  }
}

/**
 * «Очих»: энэ төхөөрөмжийн санааг бүртгэнэ / өмнөхийг солино. Хэзээ ч throw хийхгүй.
 *  ok      — бүртгэгдсэн.
 *  limited — нэг цагт 10-аас олон солисон: сервер өмнөхийг хэвээр үлдээсэн тул энд ч өмнөхийг сэргээнэ
 *            (дахин илгээхгүй, анхааруулга харуулахгүй).
 *  failed  — сүлжээ: хүлээлгэнд үлдээж, дараагийн `fetchIntentCounts`-д дахин илгээнэ.
 */
export async function recordIntent(
  targetId: string,
  meta: { lat: number; lng: number; name?: string; flightNo?: string | null } | null = null,
  now = Date.now(),
): Promise<SetIntentOutcome> {
  const previous = getMyIntent(now);
  write(KEY, { targetId, expiresAt: now + INTENT_TTL_MIN * MIN, ...(meta ?? {}) } satisfies LocalIntent);
  const outcome = await send(targetId);
  if (outcome === 'limited') write(KEY, previous);
  write(PENDING_KEY, outcome === 'failed' ? targetId : null);
  return outcome;
}

/** Цэг тус бүрийн тоо. Алдвал null — дуудагч сүүлийн тоог хадгална. */
export async function fetchIntentCounts(now = Date.now()): Promise<Map<string, number> | null> {
  if (!supabase) return localCounts(getMyIntent(now), now);
  const pending = read<string>(PENDING_KEY);
  if (pending && getMyIntent(now)?.targetId === pending) {
    const outcome = await send(pending);
    if (outcome !== 'failed') write(PENDING_KEY, null);
    if (outcome === 'limited') write(KEY, null); // сервер энэ санааг аваагүй — орон нутгийн хуулбарыг цэвэрлэнэ
  } else if (pending) {
    write(PENDING_KEY, null); // хугацаа дууссан / солигдсон санаа — дахин илгээх шаардлагагүй
  }
  try {
    const { data, error } = await supabase.rpc('ubzamch_intent_counts', { p_target_ids: null });
    return error ? null : parseIntentCounts(data);
  } catch {
    return null;
  }
}
