/**
 * Цэгийн байршлын гар засвар (ubzamch_pin_overrides): унших нь нээлттэй, бичих нь админ PIN-ээр.
 * Сүүлд уншсан жагсаалт санах ойд хадгалагдана — эвент ачаалах зэрэг газар шууд (sync) ашиглана.
 */
import { supabase } from '../lib/supabase';
import { overrideMap, rowToOverride, upsertOverride, type PinOverride, type PinOverrideCategory, type PinOverrideMap, type PinOverrideRow } from '../../shared/pinOverrides';
import { getOrCreateDeviceHash } from '../lib/deviceId';

const OFFLINE = 'Хадгалж чадсангүй. Сүлжээгээ шалгаад дахин оролдоно уу.';

let cache: PinOverride[] = [];
let cacheMap: Map<string, PinOverride> = new Map();

function setCache(list: PinOverride[]): PinOverride[] {
  cache = list;
  cacheMap = overrideMap(list);
  return list;
}

/** Сүүлд ачаалсан засварууд (хараахан ачаалаагүй бол хоосон). */
export function currentPinOverrides(): PinOverrideMap {
  return cacheMap;
}

/** Бүх засварыг ачаална. Supabase холбогдоогүй / хүрэхгүй бол өмнөх (эсвэл хоосон) жагсаалт — кодын координат хэвээр. */
export async function getPinOverrides(): Promise<PinOverride[]> {
  if (!supabase) return cache;
  const { data, error } = await supabase.from('ubzamch_pin_overrides').select('target_id, category, name, overridden_lat, overridden_lng, updated_at').limit(2000);
  if (error || !data) return cache;
  return setCache((data as PinOverrideRow[]).map(rowToOverride).filter((o): o is PinOverride => o !== null));
}

interface RpcResult {
  ok: boolean;
  error?: string;
  override?: PinOverrideRow;
}

async function rpc(fn: string, args: Record<string, unknown>): Promise<RpcResult> {
  if (!supabase) throw new Error('Supabase холбогдоогүй тул байршил хадгалах боломжгүй.');
  const { data, error } = await supabase.rpc(fn, args);
  if (error || !data) throw new Error(OFFLINE);
  const r = data as RpcResult;
  if (!r.ok) throw new Error(r.error ?? OFFLINE);
  return r;
}

export interface SavePinOverrideInput {
  targetId: string;
  category: PinOverrideCategory;
  name: string;
  lat: number;
  lng: number;
}

/** Админ: цэгийн шинэ байршлыг хадгална (PIN-ийг сервер шалгана) ба санах ойг шууд шинэчилнэ. */
export async function savePinOverride(pin: string, input: SavePinOverrideInput): Promise<PinOverride> {
  const r = await rpc('ubzamch_save_pin_override', {
    p_pin: pin,
    p_target_id: input.targetId,
    p_category: input.category,
    p_name: input.name,
    p_lat: input.lat,
    p_lng: input.lng,
    p_device_hash: getOrCreateDeviceHash(),
  });
  const saved = r.override ? rowToOverride(r.override) : null;
  if (!saved) throw new Error(OFFLINE);
  setCache(upsertOverride(cache, saved));
  return saved;
}

/** Админ: засварыг устгаж, цэгийг анхны байршилд нь буцаана. */
export async function deletePinOverride(pin: string, targetId: string): Promise<void> {
  await rpc('ubzamch_delete_pin_override', { p_pin: pin, p_target_id: targetId });
  setCache(cache.filter((o) => o.targetId !== targetId));
}
