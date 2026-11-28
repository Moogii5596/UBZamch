/**
 * «24ц жолоочийн үйлчилгээ»-ний цэгүүд (ubzamch_driver_spots). Supabase холбогдоогүй бол (демо горим)
 * эхлэлийн урьдчилсан цэгүүд + энэ төхөөрөмжийн localStorage дээр ижил дүрмээр ажиллана.
 */
import { supabase } from '../lib/supabase';
import {
  ADD_LIMIT_PER_DAY,
  DEFAULT_DRIVER_SPOTS,
  VOTE_WINDOW_H,
  rowToSpot,
  validateNewSpot,
  type DriverSpot,
  type DriverSpotRow,
  type SpotCategory,
} from '../../shared/driverSpots';
import { getOrCreateDeviceHash } from '../lib/deviceId';

const HOUR = 3_600_000;
const KEYS = { local: 'ubz.driverSpots.v1', votes: 'ubz.spotVotes.v1' } as const;
const COLUMNS = 'id, category, name, note, lat, lng, is_24h, is_verified, is_active, open_confirmations, closed_reports, last_confirmed_at';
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

/** Демо горим: анхдагч цэгүүд дээр энэ төхөөрөмжийн нэмсэн цэг, саналын өөрчлөлтийг давхарлана. */
interface LocalState {
  added: (DriverSpot & { addedAt: number })[];
  counts: Record<string, { open: number; closed: number; lastConfirmedAt: number | null }>;
}

function localSpots(): DriverSpot[] {
  const state = read<LocalState>(KEYS.local, { added: [], counts: {} });
  return [...DEFAULT_DRIVER_SPOTS, ...state.added].map((s) => {
    const c = state.counts[s.id];
    return c ? { ...s, openConfirmations: s.openConfirmations + c.open, closedReports: s.closedReports + c.closed, lastConfirmedAt: c.lastConfirmedAt ?? s.lastConfirmedAt } : s;
  });
}

let spotsLive = false;

/** Идэвхтэй бүх цэг. */
export async function getDriverSpots(): Promise<DriverSpot[]> {
  if (supabase) {
    const { data, error } = await supabase.from('ubzamch_driver_spots').select(COLUMNS).eq('is_active', true).limit(1000);
    if (!error && data) {
      spotsLive = true;
      return (data as DriverSpotRow[]).map(rowToSpot).filter((s): s is DriverSpot => s !== null);
    }
  }
  spotsLive = false;
  return localSpots();
}

/** Энэ төхөөрөмж тухайн цэгт сүүлийн 12 цагт өгсөн санал ('open' | 'closed'), эсвэл null. */
export function myVote(spotId: string, now = Date.now()): 'open' | 'closed' | null {
  const v = read<Record<string, { status: 'open' | 'closed'; at: number }>>(KEYS.votes, {})[spotId];
  return v && now - v.at < VOTE_WINDOW_H * HOUR ? v.status : null;
}

function rememberVote(spotId: string, status: 'open' | 'closed'): void {
  const now = Date.now();
  const all = read<Record<string, { status: 'open' | 'closed'; at: number }>>(KEYS.votes, {});
  const fresh = Object.fromEntries(Object.entries(all).filter(([, v]) => now - v.at < VOTE_WINDOW_H * HOUR));
  write(KEYS.votes, { ...fresh, [spotId]: { status, at: now } });
}

interface RpcResult {
  ok: boolean;
  error?: string;
  already?: boolean;
  spot?: DriverSpotRow;
}

async function rpc(fn: string, args: Record<string, unknown>): Promise<RpcResult> {
  if (!supabase) throw new Error(OFFLINE);
  const { data, error } = await supabase.rpc(fn, args);
  if (error || !data) throw new Error(OFFLINE);
  const r = data as RpcResult;
  if (!r.ok) throw new Error(r.error ?? OFFLINE);
  return r;
}

export interface NewDriverSpot {
  category: SpotCategory;
  name: string;
  note: string;
  lat: number;
  lng: number;
  is24h: boolean;
}

/** Жолооч шинэ цэг нэмнэ (баталгаажаагүй төлөвтэй). 24 цагт 3-аас илүү, эсвэл УБ-аас гадуур бол алдаа шидэнэ. */
export async function addDriverSpot(input: NewDriverSpot): Promise<DriverSpot> {
  const invalid = validateNewSpot(input);
  if (invalid) throw new Error(invalid);
  if (supabase && spotsLive) {
    const r = await rpc('ubzamch_add_driver_spot', {
      p_category: input.category,
      p_name: input.name.trim(),
      p_note: input.note.trim() || null,
      p_lat: input.lat,
      p_lng: input.lng,
      p_is_24h: input.is24h,
      p_device_hash: getOrCreateDeviceHash(),
    });
    const spot = r.spot ? rowToSpot(r.spot) : null;
    if (!spot) throw new Error(OFFLINE);
    return spot;
  }
  const now = Date.now();
  const state = read<LocalState>(KEYS.local, { added: [], counts: {} });
  if (state.added.filter((s) => now - s.addedAt < 24 * HOUR).length >= ADD_LIMIT_PER_DAY) {
    throw new Error('24 цагт 3 хүртэл цэг нэмэх боломжтой. Маргааш дахин оролдоно уу.');
  }
  const spot: DriverSpot & { addedAt: number } = {
    id: `local-${now.toString(36)}`, category: input.category, name: input.name.trim(), note: input.note.trim() || null, lat: input.lat, lng: input.lng,
    is24h: input.is24h, isVerified: false, isActive: true, openConfirmations: 0, closedReports: 0, lastConfirmedAt: null, addedAt: now,
  };
  write(KEYS.local, { ...state, added: [...state.added, spot] });
  return spot;
}

/** «Нээлттэй байна» / «Хаасан байна» — нэг төхөөрөмжөөс нэг цэгт 12 цагт нэг удаа. */
export async function verifyDriverSpot(spotId: string, status: 'open' | 'closed'): Promise<{ added: boolean }> {
  if (supabase && spotsLive) {
    const r = await rpc('ubzamch_verify_driver_spot', { p_spot_id: spotId, p_status: status, p_device_hash: getOrCreateDeviceHash() });
    if (!r.already) rememberVote(spotId, status);
    return { added: !r.already };
  }
  if (myVote(spotId)) return { added: false };
  const state = read<LocalState>(KEYS.local, { added: [], counts: {} });
  const c = state.counts[spotId] ?? { open: 0, closed: 0, lastConfirmedAt: null };
  state.counts[spotId] = status === 'open' ? { ...c, open: c.open + 1, lastConfirmedAt: Date.now() } : { ...c, closed: c.closed + 1 };
  write(KEYS.local, state);
  rememberVote(spotId, status);
  return { added: true };
}
