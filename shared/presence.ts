/**
 * Идэвхтэй хэрэглэгчийн heartbeat (ubzamch_active_sessions) ба /admin → Хэрэглэгчид самбарын цэвэр логик.
 * Нууцлал: төхөөрөмжийн нэргүй дугаар, таб, GPS байгаа эсэх, бүдүүн бүсийн нэр л илгээгдэнэ — яг координат,
 * бүтэн утасны дугаар хэзээ ч биш.
 */
import { classifyUbZone } from './ubZones.js';
import type { OnlineZone } from './zoneHistory.js';
export type PresenceTab = 'radar' | 'delivery' | 'chat' | 'schedule' | 'shift' | 'other';
export const PRESENCE_TABS: PresenceTab[] = ['radar', 'delivery', 'chat', 'schedule', 'shift'];
export const PRESENCE_TAB_LABEL: Record<PresenceTab, string> = {
  radar: 'Радар',
  delivery: 'Хүргэлт',
  chat: 'Чат',
  schedule: 'Хуваарь',
  shift: 'Ээлж',
  other: 'Бусад',
};

/** Аппын доод цэсний түлхүүр → heartbeat-ийн таб. */
const APP_TAB: Record<string, PresenceTab> = { map: 'radar', pickup: 'delivery', chat: 'chat', schedule: 'schedule', shift: 'shift' };

export function presenceTab(appTab: string): PresenceTab {
  return APP_TAB[appTab] ?? 'other';
}

/** Heartbeat хоорондын зай (зөвхөн дэлгэц харагдаж байх үед). */
export const HEARTBEAT_INTERVAL_MS = 60_000;
/** Таб / нэвтрэлт өөрчлөгдсөний дараа хүлээх хугацаа. */
export const HEARTBEAT_DEBOUNCE_MS = 2_000;
/** Дэлгэц рүү буцаж ирэхэд үүнээс удаан нуугдсан байсан бол шууд илгээнэ. */
export const RESUME_AFTER_MS = 30_000;
/** Сүүлийн heartbeat үүнээс шинэ бол «онлайн». */
export const ONLINE_WINDOW_MS = 3 * 60_000;

/** /admin (болон түүний дэд зам) дээр heartbeat ХЭЗЭЭ Ч илгээхгүй — админы зочлолт жолоочийн тоонд орохгүй. */
export function isAdminPath(pathname: string): boolean {
  return /^\/admin(\/|$)/.test(pathname.replace(/\/+$/, '') || '/');
}

export function shouldSendHeartbeat(pathname: string, visibility: string): boolean {
  return !isAdminPath(pathname) && visibility === 'visible';
}

/** Дэлгэц рүү буцаж ирэхэд шууд илгээх эсэх. */
export function shouldPingOnResume(hiddenAt: number | null, now: number): boolean {
  return hiddenAt !== null && now - hiddenAt > RESUME_AFTER_MS;
}

export function deviceType(userAgent: string, viewportWidth: number): 'mobile' | 'desktop' {
  if (/Android|iPhone|iPad|iPod|Mobile|Opera Mini|IEMobile/i.test(userAgent)) return 'mobile';
  return viewportWidth < 768 ? 'mobile' : 'desktop';
}

/** «Бат · ••••1234» — эхний нэр + утасны сүүлийн 4 орон. Бүтэн дугаар серверт очихгүй. */
export function userLabel(fullName: string | null | undefined, phone: string | null | undefined): string | null {
  const name = (fullName ?? '').trim().split(/\s+/)[0]?.slice(0, 24) ?? '';
  const digits = (phone ?? '').replace(/\D/g, '');
  const tail = digits.length >= 4 ? `••••${digits.slice(-4)}` : '';
  const label = [name, tail].filter(Boolean).join(' · ');
  return label || null;
}

export interface HeartbeatPayload {
  p_device_hash: string;
  p_is_logged_in: boolean;
  p_user_id: string | null;
  p_user_label: string | null;
  p_current_tab: PresenceTab;
  p_has_gps: boolean;
  p_is_pwa: boolean;
  p_device_type: 'mobile' | 'desktop';
  /** Бүдүүн бүс (shared/ubZones.ts) — координат биш. GPS-гүй эсвэл УБ-аас гадуур бол null. */
  p_zone_id: string | null;
  p_zone_label: string | null;
}

export interface PresenceState {
  deviceHash: string;
  /** Нэвтэрсэн профайл (утас + PIN), эсвэл зочин бол null. */
  profile: { id: string; full_name: string; phone: string } | null;
  appTab: string;
  /** Амьд GPS — ЗӨВХӨН энд, төхөөрөмж дээр бүс тодорхойлоход хэрэглэгдэнэ; payload-д орохгүй. */
  gps: { lat: number; lng: number } | null;
  isPwa: boolean;
  userAgent: string;
  viewportWidth: number;
  /** Ерөнхий бүс илгээх эсэх («Хэрэглээний статистик илгээх»); анхдагч true. */
  shareZone?: boolean;
}

export function buildHeartbeat(s: PresenceState): HeartbeatPayload {
  // «Хэрэглээний статистик илгээх» унтраалттай бол ерөнхий бүсийг ч илгээхгүй (heartbeat өөрөө явсаар).
  const zone = s.gps && s.shareZone !== false ? classifyUbZone(s.gps.lat, s.gps.lng) : null;
  return {
    p_device_hash: s.deviceHash,
    p_is_logged_in: s.profile !== null,
    p_user_id: s.profile?.id ?? null,
    p_user_label: s.profile ? userLabel(s.profile.full_name, s.profile.phone) : null,
    p_current_tab: presenceTab(s.appTab),
    p_has_gps: s.gps !== null,
    p_is_pwa: s.isPwa,
    p_device_type: deviceType(s.userAgent, s.viewportWidth),
    p_zone_id: zone?.id ?? null,
    p_zone_label: zone?.label ?? null,
  };
}

// ---------------------------------------------------------------------------
// Админы самбар
// ---------------------------------------------------------------------------

export interface RecentSession {
  /** «#a4f2» — нэргүй дугаарын сүүлийн 4 тэмдэгт л. */
  device: string;
  is_logged_in: boolean;
  user_label: string | null;
  current_tab: PresenceTab;
  has_gps: boolean;
  is_pwa: boolean;
  device_type: 'mobile' | 'desktop';
  last_seen_at: string;
  session_pings: number;
  last_zone_id?: string | null;
  last_zone_label?: string | null;
}

export interface UserStats {
  generated_at: string;
  online_total: number;
  online_logged_in: number;
  online_guest: number;
  active_15m_total: number;
  today_total: number;
  today_logged_in: number;
  today_guest: number;
  week_total: number;
  week_logged_in: number;
  week_guest: number;
  total_known_devices: number;
  total_registered_users: number | null;
  online_by_tab: Record<PresenceTab, number>;
  online_with_gps: number;
  online_pwa: number;
  online_mobile: number;
  online_desktop: number;
  /** Одоо онлайн (≤ 3 мин) хэрэглэгчид бүсээр, олноос цөөн рүү. */
  online_by_zone?: OnlineZone[];
  recent_sessions: RecentSession[];
}

export function isOnline(lastSeenAt: string, now: number): boolean {
  const t = Date.parse(lastSeenAt);
  return Number.isFinite(t) && now - t <= ONLINE_WINDOW_MS;
}

/** «Дөнгөж сая» / «4 мин өмнө» / «3 цаг өмнө» */
export function seenAgo(lastSeenAt: string, now: number): string {
  const min = Math.max(0, Math.floor((now - Date.parse(lastSeenAt)) / 60_000));
  if (!Number.isFinite(min)) return '—';
  if (min < 1) return 'Дөнгөж сая';
  return min < 60 ? `${min} мин өмнө` : `${Math.floor(min / 60)} цаг өмнө`;
}

/** Хувь (0–100, бүхэл). Нийт 0 бол 0. */
export function percent(part: number, total: number): number {
  return total > 0 ? Math.round((part / total) * 100) : 0;
}
