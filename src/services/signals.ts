/**
 * Жолооч нарын хамтын дохио (ubzamch_live_signals): «Үнэн байна» нийтийн тоолуур ба амьд цэгүүд.
 * Supabase холбогдоогүй бол (демо горим) энэ төхөөрөмжийн localStorage дээр ижил дүрмээр ажиллана.
 */
import { supabase } from '../lib/supabase';
import {
  CONFIRM_WINDOW_MIN,
  SIGNAL_META,
  SUBMIT_LIMIT,
  activeSignals,
  confirmationCounts,
  extendedExpiry,
  rowToSignal,
  type LiveSignal,
  type LiveSignalRow,
  type ReportSignalType,
} from '../../shared/liveSignals';

const MIN = 60_000;
const KEYS = { device: 'ubz.deviceId.v1', local: 'ubz.liveSignals.v1', votes: 'ubz.signalVotes.v1' } as const;
const COLUMNS = 'id, signal_type, target_id, title, note, lat, lng, confirmations, created_at, expires_at';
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
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* хадгалах боломжгүй бол зөвхөн энэ удаад */
  }
}

function randomHex(bytes: number): string {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
}

let memoryDevice: string | null = null;

/** Нэргүй, төхөөрөмж (browser) тус бүрийн дугаар — давхар санал, спамаас сэргийлнэ. Хувийн мэдээлэл агуулахгүй. */
export function deviceHash(): string {
  const saved = read<string | null>(KEYS.device, null);
  if (saved && /^[A-Za-z0-9_-]{16,64}$/.test(saved)) return saved;
  memoryDevice ??= randomHex(16);
  write(KEYS.device, memoryDevice);
  return memoryDevice;
}

// ---------- Энэ төхөөрөмжийн саналууд («Баталсан» төлөв) ----------

function votes(now: number): Record<string, number> {
  const all = read<Record<string, number>>(KEYS.votes, {});
  const fresh = Object.fromEntries(Object.entries(all).filter(([, at]) => now - at < 60 * MIN));
  if (Object.keys(fresh).length !== Object.keys(all).length) write(KEYS.votes, fresh);
  return fresh;
}

/** Энэ төхөөрөмж тухайн цэг / дохиог сүүлийн 30 минутад баталсан эсэх. */
export function hasVoted(key: string, now = Date.now()): boolean {
  const at = votes(now)[key];
  return at !== undefined && now - at < CONFIRM_WINDOW_MIN * MIN;
}

function rememberVote(key: string): void {
  const now = Date.now();
  write(KEYS.votes, { ...votes(now), [key]: now });
}

// ---------- Унших ----------

let signalsLive = false;

function localSignals(now: number): LiveSignal[] {
  const all = read<LiveSignal[]>(KEYS.local, []);
  const fresh = activeSignals(all, now);
  if (fresh.length !== all.length) write(KEYS.local, fresh);
  return fresh;
}

/** Хугацаа нь дуусаагүй бүх дохио (баталгаажуулалтын мөрүүд орно). */
export async function getSignals(): Promise<LiveSignal[]> {
  const now = Date.now();
  if (supabase) {
    const { data, error } = await supabase
      .from('ubzamch_live_signals')
      .select(COLUMNS)
      .gt('expires_at', new Date(now).toISOString())
      .order('created_at', { ascending: false })
      .limit(1000);
    if (!error && data) {
      signalsLive = true;
      return activeSignals((data as LiveSignalRow[]).map(rowToSignal).filter((s): s is LiveSignal => s !== null), now);
    }
  }
  signalsLive = false;
  return localSignals(now);
}

// ---------- Бичих ----------

interface RpcResult {
  ok: boolean;
  error?: string;
  count?: number;
  already?: boolean;
  signal?: LiveSignalRow;
}

async function rpc(fn: string, args: Record<string, unknown>): Promise<RpcResult> {
  if (!supabase) throw new Error(OFFLINE);
  const { data, error } = await supabase.rpc(fn, args);
  if (error || !data) throw new Error(OFFLINE);
  const r = data as RpcResult;
  if (!r.ok) throw new Error(r.error ?? OFFLINE);
  return r;
}

const localId = () => `local-${randomHex(8)}`;

/** «Үнэн байна» — одоо байгаа цэг (venue / буудал / бүс). Сүүлийн 30 минутын нийт тоог буцаана. */
export async function confirmTarget(target: { id: string; name: string; lat: number; lng: number }): Promise<{ count: number; added: boolean }> {
  if (supabase && signalsLive) {
    const r = await rpc('ubzamch_confirm_target', {
      p_target_id: target.id,
      p_title: target.name.slice(0, 120),
      p_lat: target.lat,
      p_lng: target.lng,
      p_device_hash: deviceHash(),
    });
    rememberVote(target.id);
    return { count: r.count ?? 1, added: !r.already };
  }
  const now = Date.now();
  const all = localSignals(now);
  const added = !hasVoted(target.id, now);
  if (added) {
    all.push({ id: localId(), type: 'venue_confirm', targetId: target.id, title: target.name, note: null, lat: target.lat, lng: target.lng, confirmations: 1, createdAt: now, expiresAt: now + CONFIRM_WINDOW_MIN * MIN });
    write(KEYS.local, all);
    rememberVote(target.id);
  }
  return { count: confirmationCounts(all, now).get(target.id) ?? 0, added };
}

/** Шинэ амьд цэг (🔥 🚧 🅿️). 30 минутад 3-аас илүү бол алдаа шидэнэ. */
export async function submitSignal(type: ReportSignalType, note: string, lat: number, lng: number): Promise<LiveSignal> {
  const meta = SIGNAL_META[type];
  const cleanNote = note.trim().slice(0, 120) || null;
  if (supabase && signalsLive) {
    const r = await rpc('ubzamch_submit_live_signal', {
      p_signal_type: type,
      p_title: meta.title,
      p_note: cleanNote,
      p_lat: lat,
      p_lng: lng,
      p_device_hash: deviceHash(),
    });
    const signal = r.signal ? rowToSignal(r.signal) : null;
    if (!signal) throw new Error(OFFLINE);
    rememberVote(signal.id);
    return signal;
  }
  const now = Date.now();
  const all = localSignals(now);
  const mine = all.filter((s) => s.id.startsWith('local-') && s.type !== 'venue_confirm' && s.createdAt > now - 30 * MIN);
  if (mine.length >= SUBMIT_LIMIT) throw new Error('30 минутад 3 хүртэл мэдээлэл оруулах боломжтой. Түр хүлээгээд дахин оролдоно уу.');
  const signal: LiveSignal = { id: localId(), type, targetId: null, title: meta.title, note: cleanNote, lat, lng, confirmations: 1, createdAt: now, expiresAt: now + meta.ttlMin * MIN };
  write(KEYS.local, [...all, signal]);
  rememberVote(signal.id);
  return signal;
}

/** Өөр жолоочийн амьд дохио дээр «Үнэн байна»: +1, нас +10 мин (үүссэнээс хойш 60 мин хүртэл). */
export async function upvoteSignal(id: string): Promise<{ added: boolean }> {
  if (supabase && signalsLive) {
    const r = await rpc('ubzamch_upvote_signal', { p_signal_id: id, p_device_hash: deviceHash() });
    rememberVote(id);
    return { added: !r.already };
  }
  const now = Date.now();
  if (hasVoted(id, now)) return { added: false };
  const all = localSignals(now).map((s) => (s.id === id ? { ...s, confirmations: s.confirmations + 1, expiresAt: extendedExpiry(s) } : s));
  write(KEYS.local, all);
  rememberVote(id);
  return { added: true };
}
