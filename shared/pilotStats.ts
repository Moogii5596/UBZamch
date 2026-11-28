/**
 * Туршилтын (5–10 жолооч) өдөр тутмын идэвхтэй төхөөрөмж ба хадгалалт — /admin → Хэрэглэгчид.
 * Сервер (`ubzamch_admin_daily_active`, PIN) зөвхөн 4 тэмдэгтийн дагавартай төхөөрөмж буцаана. Цэвэр функцүүд.
 */

export interface DailyActiveDay {
  ub_date: string;
  active: number;
  new: number;
  returning: number;
  pwa: number;
}

export interface DeviceRetention {
  /** «••ab12» — бүтэн дугаар хэзээ ч ирэхгүй. */
  device: string;
  label: string | null;
  first_day: string;
  last_day: string;
  active_days: number;
  active_days_after_week1: number;
  active_last_7: number;
  pwa: boolean;
}

export interface DailyActiveStats {
  today: string;
  days: DailyActiveDay[];
  devices: DeviceRetention[];
  summary: { devices_total: number; active_today: number; active_7d: number; eligible_week1: number; retained_week1: number };
}

const DAY_MS = 86_400_000;
const dayNum = (iso: string) => Math.round(Date.parse(`${iso}T00:00:00Z`) / DAY_MS);

/** Эхний өдрөөс хойш хэдэн хоног өнгөрсөн (өнөөдрийг оролцуулалгүй). */
export function daysSinceFirst(d: Pick<DeviceRetention, 'first_day'>, today: string): number {
  return dayNum(today) - dayNum(d.first_day);
}

export type RetentionStatus = 'new' | 'kept' | 'dropped' | 'quiet';

/**
 * Нэг төхөөрөмжийн төлөв:
 *  new     — эхэлснээс хойш 7 хоног болоогүй (дүгнэхэд эрт)
 *  kept    — 7 хоногоос хойш ч сүүлийн 7 хоногт ашигласан
 *  dropped — эхний долоо хоногийн дараа нэг ч өдөр ороогүй
 *  quiet   — эхний долоо хоногийн дараа орж байсан ч сүүлийн 7 хоногт ороогүй
 */
export function retentionStatus(d: DeviceRetention, today: string): RetentionStatus {
  if (daysSinceFirst(d, today) < 7) return 'new';
  if (d.active_last_7 > 0) return 'kept';
  return d.active_days_after_week1 === 0 ? 'dropped' : 'quiet';
}

export const RETENTION_LABEL: Record<RetentionStatus, string> = {
  new: 'Шинэ (7 хоног болоогүй)',
  kept: 'Үргэлжлүүлж байна',
  dropped: 'Эхний долоо хоногийн дараа орохоо больсон',
  quiet: 'Сүүлийн 7 хоногт ороогүй',
};

/** «Эхний 7 хоногийн дараа ашигласаар: 3 / 5 (60%)»; дүгнэх төхөөрөмж байхгүй бол null. */
export function week1RetentionText(s: DailyActiveStats['summary']): string | null {
  if (s.eligible_week1 === 0) return null;
  return `Эхний 7 хоногийн дараа ашигласаар: ${s.retained_week1} / ${s.eligible_week1} (${Math.round((s.retained_week1 / s.eligible_week1) * 100)}%)`;
}

/** Баганын өндөр (0–100%) — хамгийн их өдөр 100%. */
export function barPct(n: number, days: DailyActiveDay[]): number {
  const max = Math.max(1, ...days.map((d) => d.active));
  return Math.round((n / max) * 100);
}

/** «11/29» */
export function shortDate(iso: string): string {
  const [, m, d] = iso.split('-');
  return `${Number(m)}/${d}`;
}
