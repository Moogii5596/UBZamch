/**
 * Улаанбаатарын (+08:00, зуны цаггүй) хуанлийн туслахууд. Төхөөрөмж / серверийн цагийн бүсээс үл хамаарна.
 */
export const MIN_MS = 60_000;
export const DAY_MS = 86_400_000;
export const UB_OFFSET_MS = 8 * 3_600_000;

export interface UbDate {
  /** УБ-ын хуанлийн өдрийн дугаар (epoch-оос). */
  day: number;
  /** Тэр өдрийн 00:00 (+08:00), ms. */
  midnight: number;
  year: number;
  /** 1–12 */
  month: number;
  /** 1–31 */
  date: number;
  /** 1 = Даваа … 7 = Ням */
  dow: number;
}

export function ubDayNumber(ms: number): number {
  return Math.floor((ms + UB_OFFSET_MS) / DAY_MS);
}

/** УБ-ын хуанлийн өдрийн дугаараас огнооны мэдээлэл. */
export function ubDateOfDay(day: number): UbDate {
  const d = new Date(day * DAY_MS);
  const js = d.getUTCDay(); // 0 = Ням
  return {
    day,
    midnight: day * DAY_MS - UB_OFFSET_MS,
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    date: d.getUTCDate(),
    dow: js === 0 ? 7 : js,
  };
}

export function ubDate(ms: number): UbDate {
  return ubDateOfDay(ubDayNumber(ms));
}

/** УБ-ын цагаар шөнө дундаас хойших минут (0–1439). */
export function ubMinuteOfDay(ms: number): number {
  return Math.floor((((ms + UB_OFFSET_MS) % DAY_MS) + DAY_MS) % DAY_MS / MIN_MS);
}

/** "HH:MM" → минут. Буруу бол null. */
export function parseHHMM(s: string | null | undefined): number | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec((s ?? '').trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Минут → "HH:MM" (1440-аас их бол дараа өдрийн цаг: 1530 → "01:30"). */
export function fmtHHMM(minutes: number): string {
  const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
}

export const DOW_SHORT: Record<number, string> = { 1: 'Да', 2: 'Мя', 3: 'Лх', 4: 'Пү', 5: 'Ба', 6: 'Бя', 7: 'Ня' };

export type SurgeState = 'peak' | 'surge' | 'idle';
export const SURGE_ORDER: Record<SurgeState, number> = { peak: 0, surge: 1, idle: 2 };
