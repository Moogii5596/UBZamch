/**
 * «Хэдэн жолооч явж байна» (Үе шат 3): «Очих» дарахад санаа бүртгэх, цэг тус бүрийн тоог татах.
 * Сервер зөвхөн нийлбэр тоо буцаана. Сүлжээ алдвал UI-д чимээгүй: сүүлийн тоо хэвээр, бүртгэл дараагийн
 * татахад дахин илгээгдэнэ. Supabase-гүй (демо) горимд энэ төхөөрөмжийн санаагаар л тоолно.
 */
import { supabase } from '../lib/supabase';
import { getOrCreateDeviceHash } from '../lib/deviceId';
import { INTENT_TTL_MIN, localCounts, parseIntentCounts, type LocalIntent } from '../../shared/driverIntents';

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

async function send(targetId: string): Promise<boolean> {
  if (!supabase) return true;
  try {
    const { data, error } = await supabase.rpc('ubzamch_set_intent', { p_target_id: targetId, p_device_hash: getOrCreateDeviceHash() });
    return !error && (data as { ok?: boolean } | null)?.ok === true;
  } catch {
    return false;
  }
}

/**
 * «Очих»: энэ төхөөрөмжийн санааг бүртгэнэ / өмнөхийг солино. Хэзээ ч throw хийхгүй.
 * Илгээж чадаагүй бол хүлээлгэнд үлдээж, дараагийн `fetchIntentCounts`-д дахин илгээнэ.
 */
export async function recordIntent(targetId: string, now = Date.now()): Promise<boolean> {
  write(KEY, { targetId, expiresAt: now + INTENT_TTL_MIN * MIN } satisfies LocalIntent);
  const ok = await send(targetId);
  write(PENDING_KEY, ok ? null : targetId);
  return ok;
}

/** Цэг тус бүрийн тоо. Алдвал null — дуудагч сүүлийн тоог хадгална. */
export async function fetchIntentCounts(now = Date.now()): Promise<Map<string, number> | null> {
  if (!supabase) return localCounts(getMyIntent(now), now);
  const pending = read<string>(PENDING_KEY);
  if (pending && getMyIntent(now)?.targetId === pending) {
    if (await send(pending)) write(PENDING_KEY, null);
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
