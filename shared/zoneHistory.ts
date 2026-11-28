/**
 * /admin → Хэрэглэгчид → «Бүсийн түүх ба тархалт»: цагийн үе, шүүлтүүр, жагсаалт / цагийн зурвасын цэвэр логик.
 * Өгөгдөл `ubzamch_admin_zone_history` RPC-ээс ирнэ (төхөөрөмж × бүс × УБ-ын цаг — координатгүй).
 */
export type HistoryPeriod = 'all' | 'morning' | 'day' | 'evening' | 'night';
export type HistoryDays = 1 | 7 | 30;

export const HISTORY_DAYS: { key: HistoryDays; label: string }[] = [
  { key: 1, label: 'Өнөөдөр' },
  { key: 7, label: '7 хоног' },
  { key: 30, label: '30 хоног' },
];

/** УБ-ын цагаар. Шөнө шөнө дундыг давна: 23, 0, 1, 2, 3, 4, 5. */
export const HISTORY_PERIODS: { key: HistoryPeriod; label: string; hours: number[] }[] = [
  { key: 'all', label: 'Бүх цаг', hours: Array.from({ length: 24 }, (_, h) => h) },
  { key: 'morning', label: '🌅 Өглөө (06–11)', hours: [6, 7, 8, 9, 10, 11] },
  { key: 'day', label: '☀️ Өдөр (12–17)', hours: [12, 13, 14, 15, 16, 17] },
  { key: 'evening', label: '🌆 Орой (18–22)', hours: [18, 19, 20, 21, 22] },
  { key: 'night', label: '🌙 Шөнө (23–05)', hours: [23, 0, 1, 2, 3, 4, 5] },
];

export function periodHours(period: HistoryPeriod): number[] {
  return (HISTORY_PERIODS.find((p) => p.key === period) ?? HISTORY_PERIODS[0]).hours;
}

export function hourInPeriod(hour: number, period: HistoryPeriod): boolean {
  return periodHours(period).includes(hour);
}

/** Цаг аль үед хамаарах вэ (06–11 өглөө, 12–17 өдөр, 18–22 орой, 23–05 шөнө). */
export function periodOfHour(hour: number): Exclude<HistoryPeriod, 'all'> {
  if (hour >= 6 && hour <= 11) return 'morning';
  if (hour >= 12 && hour <= 17) return 'day';
  if (hour >= 18 && hour <= 22) return 'evening';
  return 'night';
}

/** 8 → «08:00» */
export function fmtHour(hour: number): string {
  return `${String(((hour % 24) + 24) % 24).padStart(2, '0')}:00`;
}

export interface ZoneHistoryRow {
  zone_id: string;
  zone_label: string;
  unique_devices: number;
  logged_in_devices: number;
  guest_devices: number;
  total_pings: number;
  peak_hour: number | null;
}

export interface HourTotal {
  hour: number;
  unique_devices: number;
  top_zone_label: string | null;
}

export interface ZoneHistory {
  days: HistoryDays;
  period: HistoryPeriod;
  only_logged_in: boolean;
  zones: ZoneHistoryRow[];
  hourly_totals: HourTotal[];
  total_unique_devices: number;
  total_pings: number;
}

export interface ZoneBar extends ZoneHistoryRow {
  rank: number;
  /** Мөрийн урт, хамгийн их бүсийнхээс хувиар (идэвхтэй бүс дор хаяж 4%). */
  widthPct: number;
  /** Мөрийн доторх нэвтэрсэн хэсгийн хувь. */
  loggedInPct: number;
  peakText: string | null;
}

/** Бүсүүдийг жолоочийн тоогоор буурахаар эрэмбэлж, мөрийн уртыг тооцно. */
export function zoneBars(zones: ZoneHistoryRow[]): ZoneBar[] {
  const sorted = [...zones].sort((a, b) => b.unique_devices - a.unique_devices || b.total_pings - a.total_pings || a.zone_label.localeCompare(b.zone_label));
  const max = Math.max(1, ...sorted.map((z) => z.unique_devices));
  return sorted.map((z, i) => ({
    ...z,
    rank: i + 1,
    widthPct: z.unique_devices > 0 ? Math.max(4, Math.round((z.unique_devices / max) * 100)) : 0,
    loggedInPct: z.unique_devices > 0 ? Math.round((z.logged_in_devices / z.unique_devices) * 100) : 0,
    peakText: z.peak_hour === null ? null : `Оргил: ${fmtHour(z.peak_hour)}`,
  }));
}

export interface HourCell extends HourTotal {
  label: string;
  /** 0 = хоосон … 4 = хамгийн идэвхтэй. */
  level: 0 | 1 | 2 | 3 | 4;
  /** Тухайн шүүлтүүрийн хамгийн идэвхтэй цаг(ууд). */
  isPeak: boolean;
}

/**
 * Цагийн зурвас: сонгосон үеийн цаг бүрд нэг нүд (шөнө бол 23, 00 … 05 дарааллаар), идэвхийн түвшинтэй.
 * RPC-ээс ирээгүй цаг 0 гэж тооцогдоно.
 */
export function hourStrip(hourly: HourTotal[], period: HistoryPeriod): HourCell[] {
  const byHour = new Map(hourly.map((h) => [h.hour, h]));
  const cells = periodHours(period).map((hour) => byHour.get(hour) ?? { hour, unique_devices: 0, top_zone_label: null });
  const max = Math.max(0, ...cells.map((c) => c.unique_devices));
  return cells.map((c) => ({
    ...c,
    label: String(c.hour).padStart(2, '0'),
    level: (max === 0 || c.unique_devices === 0 ? 0 : Math.max(1, Math.ceil((c.unique_devices / max) * 4))) as HourCell['level'],
    isPeak: max > 0 && c.unique_devices === max,
  }));
}

/** Хамгийн идэвхтэй цагийн тайлбар: «Хамгийн идэвхтэй: 08:00 · 12 жолооч · 3,4-р хороолол», эсвэл null. */
export function peakSummary(cells: HourCell[]): string | null {
  const peak = cells.find((c) => c.isPeak);
  if (!peak) return null;
  return [`Хамгийн идэвхтэй: ${fmtHour(peak.hour)}`, `${peak.unique_devices} жолооч`, peak.top_zone_label].filter(Boolean).join(' · ');
}

export interface OnlineZone {
  zone_id: string;
  zone_label: string;
  count: number;
}
