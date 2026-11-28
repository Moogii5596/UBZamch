/**
 * Хүргэлт, баг, чат, жолоочийн баталгаажуулалтын өгөгдлийн давхарга.
 *
 * Бүх бичилт Supabase-ийн `ubzamch_*` RPC-ээр явна — дүрэм (PIN шалгах,
 * дуудлага түгжих, 5К/7К/10К хязгаар, багийн гишүүнчлэл) сервер талд
 * хэрэгждэг. Энд зөвхөн дуудах, session хадгалах логик бий.
 */
import type { DailyActiveStats } from '../../shared/pilotStats';
import { normalizeBehaviorStats, type BehaviorStats } from '../../shared/betaEvents';
import type { TransportRow } from '../../shared/transportHubs';
import type { DriverSpotRow } from '../../shared/driverSpots';
import type { UserStats } from '../../shared/presence';
import type { HistoryDays, HistoryPeriod, ZoneHistory } from '../../shared/zoneHistory';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase, supabaseConfigError } from '../lib/supabase';

export type DriverStatus = 'none' | 'pending' | 'approved' | 'rejected';
export type Tier = '5k' | '7k' | '10k';
export type PickupScope = 'team' | 'public';
export type PickupStatus = 'open' | 'accepted' | 'arrived' | 'completed' | 'cancelled';
export type ChatScope = 'public' | 'team';

export interface Profile {
  id: string;
  phone: string;
  full_name: string;
  car_model: string | null;
  car_color: string | null;
  plate_number: string | null;
  driver_status: DriverStatus;
}

export interface Team {
  id: string;
  name: string;
  join_code: string;
  role: string;
  member_count: number;
}

export interface PickupDriver {
  name: string;
  phone: string;
  car_model: string | null;
  car_color: string | null;
  plate_number: string | null;
}

export interface Pickup {
  id: string;
  tier: Tier;
  price_mnt: number;
  scope: PickupScope;
  team_id: string | null;
  team_name: string | null;
  pickup_label: string;
  pickup_lat: number;
  pickup_lng: number;
  dropoff_label: string;
  note: string | null;
  status: PickupStatus;
  created_at: string;
  accepted_at: string | null;
  expires_at: string;
  is_mine: boolean;
  is_my_job: boolean;
  requester_name: string;
  requester_phone: string | null;
  driver: PickupDriver | null;
}

export interface ChatMessage {
  id: string;
  scope: ChatScope;
  team_id: string | null;
  sender_id: string;
  sender_name: string;
  body: string;
  pickup_id: string | null;
  created_at: string;
}

export interface AdminDriver extends Profile {
  created_at: string;
  verified_at: string | null;
}

export interface NewPickup {
  tier: Tier;
  scope: PickupScope;
  teamId: string | null;
  pickupLabel: string;
  lat: number;
  lng: number;
  dropoffLabel: string;
  note: string;
}

export const TIER_LABEL: Record<Tier, string> = { '5k': '5К', '7k': '7К', '10k': '10К' };

/** Supabase тохируулагдсан эсэх — үгүй бол хүргэлт, чат ажиллахгүй. */
export const socialEnabled = supabase !== null;

/** Нэвтрэлт хүчингүй болсон үед шидэгдэнэ — UI хэрэглэгчийг гаргана. */
export class AuthError extends Error {}

const OFFLINE = 'Сүлжээнд холбогдож чадсангүй. Дахин оролдоно уу.';

/** Ерөнхий мессежийн доор техникийн шалтгааныг (HTTP код, PostgREST алдаа) хавсаргана. */
function withDetail(message: string, detail: string): Error {
  return new Error(`${message}\n[${detail.slice(0, 220)}]`);
}

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  if (!supabase) {
    throw withDetail('Энэ хэсэг одоогоор холбогдоогүй байна.', supabaseConfigError ?? 'Supabase client үүсээгүй');
  }
  let res;
  try {
    res = await supabase.rpc(fn, args);
  } catch (err) {
    throw withDetail(OFFLINE, `${fn}: ${err instanceof Error ? err.message : String(err)}`);
  }
  if (res.error) {
    if (res.error.hint === 'ubz_auth') throw new AuthError(res.error.message);
    // Postgres-ийн RAISE мессежүүд монголоор бичигдсэн — шууд харуулна.
    if (res.error.code === 'P0001') throw new Error(res.error.message);
    const { code, message } = res.error;
    throw withDetail(
      OFFLINE,
      `${fn} · HTTP ${res.status || '—'}${code ? ` · ${code}` : ''}${message ? ` · ${message}` : ''}`,
    );
  }
  return res.data as T;
}

// ---------- Session (энэ төхөөрөмж дээр) ----------

const SESSION_KEY = 'ubz.session.v1';

export function loadToken(): string | null {
  try {
    return localStorage.getItem(SESSION_KEY);
  } catch {
    return null;
  }
}

function saveToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(SESSION_KEY, token);
    else localStorage.removeItem(SESSION_KEY);
  } catch {
    // private mode — session зөвхөн энэ хуудсанд хадгалагдана
  }
}

export type AuthResult =
  | { ok: true; token: string; profile: Profile; created: boolean }
  | { ok: false; code: string; error: string };

/** Утас + PIN-ээр нэвтрэх, эсвэл шинэ дугаар бол (нэртэй нь) бүртгэх. */
export async function signIn(phone: string, pin: string, fullName: string): Promise<AuthResult> {
  const r = await rpc<{
    ok: boolean;
    code?: string;
    error?: string;
    created?: boolean;
    session_token?: string;
    profile?: Profile;
  }>('ubzamch_auth_upsert', { p_phone: phone, p_pin: pin, p_full_name: fullName });
  if (!r.ok || !r.session_token || !r.profile) {
    return { ok: false, code: r.code ?? 'error', error: r.error ?? OFFLINE };
  }
  saveToken(r.session_token);
  return { ok: true, token: r.session_token, profile: r.profile, created: Boolean(r.created) };
}

export function signOut(): void {
  saveToken(null);
}

export function getMyState(token: string): Promise<{ profile: Profile; teams: Team[] }> {
  return rpc('ubzamch_my_state', { p_token: token });
}

// ---------- Жолоочийн эрх ----------

export function applyDriver(
  token: string,
  form: { fullName: string; carModel: string; carColor: string; plate: string },
): Promise<Profile> {
  return rpc('ubzamch_apply_driver', {
    p_token: token,
    p_full_name: form.fullName,
    p_car_model: form.carModel,
    p_car_color: form.carColor,
    p_plate: form.plate,
  });
}

// ---------- Баг ----------

export function createTeam(token: string, name: string): Promise<Team> {
  return rpc('ubzamch_create_team', { p_token: token, p_name: name });
}

export function joinTeam(token: string, code: string): Promise<Team> {
  return rpc('ubzamch_join_team', { p_token: token, p_join_code: code });
}

export async function leaveTeam(token: string, teamId: string): Promise<void> {
  await rpc('ubzamch_leave_team', { p_token: token, p_team_id: teamId });
}

// ---------- Хүргэлт ----------

export function listPickups(token: string | null): Promise<Pickup[]> {
  return rpc('ubzamch_list_pickups', { p_token: token });
}

export function createPickup(token: string, p: NewPickup): Promise<Pickup> {
  return rpc('ubzamch_create_pickup', {
    p_token: token,
    p_tier: p.tier,
    p_scope: p.scope,
    p_team_id: p.teamId,
    p_pickup_label: p.pickupLabel,
    p_lat: p.lat,
    p_lng: p.lng,
    p_dropoff_label: p.dropoffLabel,
    p_note: p.note,
  });
}

export function escalatePickup(token: string, pickupId: string): Promise<Pickup> {
  return rpc('ubzamch_escalate_pickup_to_public', { p_token: token, p_pickup_id: pickupId });
}

export function acceptPickup(token: string, pickupId: string): Promise<Pickup> {
  return rpc('ubzamch_accept_pickup', { p_token: token, p_pickup_id: pickupId });
}

export function updatePickupStatus(
  token: string,
  pickupId: string,
  status: 'arrived' | 'completed' | 'open' | 'cancelled',
): Promise<Pickup> {
  return rpc('ubzamch_update_pickup_status', {
    p_token: token,
    p_pickup_id: pickupId,
    p_new_status: status,
  });
}

// ---------- Чат ----------

export function listMessages(
  token: string | null,
  scope: ChatScope,
  teamId: string | null,
): Promise<ChatMessage[]> {
  return rpc('ubzamch_list_messages', { p_token: token, p_scope: scope, p_team_id: teamId });
}

export async function sendMessage(
  token: string,
  scope: ChatScope,
  teamId: string | null,
  body: string,
): Promise<void> {
  await rpc('ubzamch_send_message', {
    p_token: token,
    p_scope: scope,
    p_team_id: teamId,
    p_body: body,
  });
}

// ---------- Админ ----------

export async function adminListDrivers(pin: string): Promise<AdminDriver[]> {
  const r = await rpc<{ ok: boolean; error?: string; drivers?: AdminDriver[] }>(
    'ubzamch_admin_list_drivers',
    { p_admin_pin: pin },
  );
  if (!r.ok) throw new Error(r.error ?? OFFLINE);
  return r.drivers ?? [];
}

export async function adminSetDriverStatus(
  pin: string,
  profileId: string,
  status: 'approved' | 'rejected' | 'pending',
): Promise<void> {
  const r = await rpc<{ ok: boolean; error?: string }>('ubzamch_admin_set_driver_status', {
    p_admin_pin: pin,
    p_profile_id: profileId,
    p_status: status,
  });
  if (!r.ok) throw new Error(r.error ?? OFFLINE);
}

// ---------- Realtime ----------

export type SocialEvent = 'pickups' | 'messages';

const teamChannels = new Map<string, RealtimeChannel>();

/**
 * Нийтийн дуудлага, нийтийн чатын өөрчлөлтийг Postgres Realtime-аар,
 * багийн өөрчлөлтийг багийн сувгийн «ping» дохиогоор сонсоно. Дохио нь агуулга
 * зөөхгүй — хүлээн авагч өгөгдлөө token-оор шалгадаг RPC-ээр дахин татна.
 */
export function subscribeSocial(teamIds: string[], onEvent: (e: SocialEvent) => void): () => void {
  const client = supabase;
  if (!client) return () => {};

  const feed = client
    .channel('ubzamch_social_feed')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'ubzamch_pickups' }, () =>
      onEvent('pickups'),
    )
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'ubzamch_messages' }, () =>
      onEvent('messages'),
    )
    .subscribe();

  const mine: RealtimeChannel[] = [];
  for (const id of teamIds) {
    const ch = client
      .channel(`ubzamch_team_${id}`)
      .on('broadcast', { event: 'ping' }, ({ payload }) => {
        onEvent(payload?.kind === 'messages' ? 'messages' : 'pickups');
        if (payload?.kind === 'both') onEvent('messages');
      })
      .subscribe();
    teamChannels.set(id, ch);
    mine.push(ch);
  }

  return () => {
    void client.removeChannel(feed);
    for (const id of teamIds) teamChannels.delete(id);
    for (const ch of mine) void client.removeChannel(ch);
  };
}

/** Багийн бусад гишүүдэд «шинэчил» дохио илгээнэ. */
export function pingTeams(teamIds: (string | null | undefined)[], kind: SocialEvent | 'both'): void {
  for (const id of teamIds) {
    if (!id) continue;
    void teamChannels.get(id)?.send({ type: 'broadcast', event: 'ping', payload: { kind } });
  }
}

// ---------- Админ: эвент ----------

export interface AdminEvent {
  id: string;
  title: string;
  venue: string;
  lat: number;
  lng: number;
  crowd_estimate: number | null;
  starts_at: string | null;
  ends_at: string;
  duration_minutes: number | null;
  category: string | null;
  ticket_url: string | null;
  source: string | null;
  is_demo: boolean;
  is_active: boolean;
  needs_review: boolean;
  admin_edited: boolean;
}

export interface SyncLog {
  id: string;
  source: string;
  status: 'ok' | 'empty' | 'error';
  fetched_count: number;
  upserted_count: number;
  error_message: string | null;
  ran_at: string;
}

export interface AdminEventInput {
  id: string | null;
  title: string;
  venue: string;
  lat: number;
  lng: number;
  startsAt: string;
  durationMinutes: number;
  crowd: number | null;
  category: string;
}

export async function adminListEvents(pin: string): Promise<{ events: AdminEvent[]; logs: SyncLog[] }> {
  const r = await rpc<{ ok: boolean; error?: string; events?: AdminEvent[]; logs?: SyncLog[] }>(
    'ubzamch_admin_list_events',
    { p_admin_pin: pin },
  );
  if (!r.ok) throw new Error(r.error ?? OFFLINE);
  return { events: r.events ?? [], logs: r.logs ?? [] };
}

export async function adminUpsertEvent(pin: string, e: AdminEventInput): Promise<void> {
  const r = await rpc<{ ok: boolean; error?: string }>('ubzamch_admin_upsert_event', {
    p_admin_pin: pin,
    p_event_id: e.id,
    p_title: e.title,
    p_venue: e.venue,
    p_lat: e.lat,
    p_lng: e.lng,
    p_starts_at: e.startsAt,
    p_duration_minutes: e.durationMinutes,
    p_crowd_estimate: e.crowd,
    p_category: e.category,
    p_ticket_url: null,
  });
  if (!r.ok) throw new Error(r.error ?? OFFLINE);
}

export async function adminToggleEvent(pin: string, eventId: string, isActive: boolean): Promise<void> {
  const r = await rpc<{ ok: boolean; error?: string }>('ubzamch_admin_toggle_event', {
    p_admin_pin: pin,
    p_event_id: eventId,
    p_is_active: isActive,
  });
  if (!r.ok) throw new Error(r.error ?? OFFLINE);
}

export interface SyncResult {
  ok: boolean;
  status?: string;
  upserted?: number;
  deactivated?: number;
  skippedOutside?: number;
  unmapped?: string[];
  /** Серверийн бэлдсэн нэг мөр тайлан. */
  summary?: string;
  /** Амжилттай үед анхаарах зүйлс (байршил шалгах …), амжилтгүй үед шалтгаан. */
  error?: string | null;
}

export type SyncEndpoint = '/api/sync-ticketmn' | '/api/sync-tengis' | '/api/sync-urgoo' | '/api/sync-primecineplex';

/** Синкийн function-ийг гараар ажиллуулна (админ PIN-ээр). */
export async function triggerSync(endpoint: SyncEndpoint, pin: string): Promise<SyncResult> {
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ adminPin: pin }),
    });
    const text = await res.text();
    try {
      return JSON.parse(text) as SyncResult;
    } catch {
      return { ok: false, error: `Сервер HTTP ${res.status} буцаалаа: ${text.slice(0, 120)}` };
    }
  } catch (err) {
    return { ok: false, error: `${OFFLINE}\n[${endpoint}: ${err instanceof Error ? err.message : String(err)}]` };
  }
}

// ---------- Админ: тээврийн зангилааны хуваарь (/admin → Буудал) ----------

export interface TransportInput {
  id: string | null;
  hubId: string;
  transportType: string;
  label: string;
  startTime: string;
  endTime: string | null;
  daysOfWeek: number[];
  crowd: number;
  demand: 'high' | 'medium';
  isEstimated: boolean;
  notes: string | null;
}

/** Бүх мөр (нуусан нь ч орно), DB-ийн snake_case хэлбэрээр. */
export async function adminListTransport(pin: string): Promise<TransportRow[]> {
  const r = await rpc<{ ok: boolean; error?: string; schedules?: TransportRow[] }>('ubzamch_admin_list_transport', {
    p_admin_pin: pin,
  });
  if (!r.ok) throw new Error(r.error ?? OFFLINE);
  return r.schedules ?? [];
}

export async function adminUpsertTransport(pin: string, s: TransportInput): Promise<void> {
  const r = await rpc<{ ok: boolean; error?: string }>('ubzamch_admin_upsert_transport', {
    p_admin_pin: pin,
    p_id: s.id,
    p_hub_id: s.hubId,
    p_transport_type: s.transportType,
    p_label: s.label,
    p_start_time: s.startTime,
    p_end_time: s.endTime,
    p_days_of_week: s.daysOfWeek,
    p_crowd_estimate: s.crowd,
    p_demand_level: s.demand,
    p_is_estimated: s.isEstimated,
    p_notes: s.notes,
  });
  if (!r.ok) throw new Error(r.error ?? OFFLINE);
}

export async function adminToggleTransport(pin: string, id: string, isActive: boolean): Promise<void> {
  const r = await rpc<{ ok: boolean; error?: string }>('ubzamch_admin_toggle_transport', {
    p_admin_pin: pin,
    p_id: id,
    p_is_active: isActive,
  });
  if (!r.ok) throw new Error(r.error ?? OFFLINE);
}

export async function adminDeleteTransport(pin: string, id: string): Promise<void> {
  const r = await rpc<{ ok: boolean; error?: string }>('ubzamch_admin_delete_transport', { p_admin_pin: pin, p_id: id });
  if (!r.ok) throw new Error(r.error ?? OFFLINE);
}

// ---------- Админ: 24ц жолоочийн үйлчилгээний цэгүүд (/admin → 24ц) ----------

export interface DriverSpotInput {
  id: string | null;
  category: string;
  name: string;
  note: string | null;
  lat: number;
  lng: number;
  is24h: boolean;
  isVerified: boolean;
}

/** Бүх цэг (нуусан нь ч орно), DB-ийн snake_case хэлбэрээр. */
export async function adminListDriverSpots(pin: string): Promise<DriverSpotRow[]> {
  const r = await rpc<{ ok: boolean; error?: string; spots?: DriverSpotRow[] }>('ubzamch_admin_list_driver_spots', { p_admin_pin: pin });
  if (!r.ok) throw new Error(r.error ?? OFFLINE);
  return r.spots ?? [];
}

export async function adminUpsertDriverSpot(pin: string, s: DriverSpotInput): Promise<void> {
  const r = await rpc<{ ok: boolean; error?: string }>('ubzamch_admin_upsert_driver_spot', {
    p_admin_pin: pin,
    p_id: s.id,
    p_category: s.category,
    p_name: s.name,
    p_note: s.note,
    p_lat: s.lat,
    p_lng: s.lng,
    p_is_24h: s.is24h,
    p_is_verified: s.isVerified,
  });
  if (!r.ok) throw new Error(r.error ?? OFFLINE);
}

/** Нэг товшилтоор баталгаажуулах / нуух. `null` талбар өөрчлөгдөхгүй. */
export async function adminSetDriverSpot(pin: string, id: string, flags: { isVerified?: boolean; isActive?: boolean }): Promise<void> {
  const r = await rpc<{ ok: boolean; error?: string }>('ubzamch_admin_set_driver_spot', {
    p_admin_pin: pin,
    p_id: id,
    p_is_verified: flags.isVerified ?? null,
    p_is_active: flags.isActive ?? null,
  });
  if (!r.ok) throw new Error(r.error ?? OFFLINE);
}

// ---------- Админ: идэвхтэй хэрэглэгчийн самбар (/admin → Хэрэглэгчид) ----------

export async function adminUserStats(pin: string): Promise<UserStats> {
  const r = await rpc<{ ok: boolean; error?: string } & Partial<UserStats>>('ubzamch_admin_user_stats', { p_pin: pin });
  if (!r.ok) throw new Error(r.error ?? OFFLINE);
  return r as UserStats;
}

/** /admin → Хэрэглэгчид: өдөр тутмын идэвхтэй төхөөрөмж ба хадгалалт (migration 0024). */
export async function adminDailyActive(pin: string, days: number): Promise<DailyActiveStats> {
  const r = await rpc<{ ok: boolean; error?: string } & Partial<DailyActiveStats>>('ubzamch_admin_daily_active', { p_pin: pin, p_days: days });
  if (!r.ok) throw new Error(r.error ?? OFFLINE);
  return r as DailyActiveStats;
}

export async function adminZoneHistory(pin: string, days: HistoryDays, period: HistoryPeriod, onlyLoggedIn: boolean): Promise<ZoneHistory> {
  const r = await rpc<{ ok: boolean; error?: string } & Partial<ZoneHistory>>('ubzamch_admin_zone_history', {
    p_pin: pin,
    p_days: days,
    p_period: period,
    p_only_logged_in: onlyLoggedIn,
  });
  if (!r.ok) throw new Error(r.error ?? OFFLINE);
  return r as ZoneHistory;
}

/** /admin → «Зан төлөв»: хаалттай туршилтын жолооч нарын үйлдлийн тойм (сүүлийн `days` хоног, 1 = өнөөдөр). */
export async function adminBehaviorStats(pin: string, days: number): Promise<BehaviorStats> {
  const r = await rpc<{ ok: boolean; error?: string }>('ubzamch_admin_behavior_stats', { p_pin: pin, p_days: days });
  if (!r.ok) throw new Error(r.error ?? OFFLINE);
  return normalizeBehaviorStats(r);
}
