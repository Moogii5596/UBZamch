import { useEffect, useState } from 'react';
import type { DemandLevel, FilterKey, PinCategory } from '../types';
import { EVENT_EXIT_WINDOW } from '../services/dataService';
import { fmtKm, haversineKm } from '../../shared/topBanner';
import { track } from './telemetry';

export const UB_CENTER: [number, number] = [47.9188, 106.9176];
export const AIRPORT: [number, number] = [47.6469, 106.8198];
export const VOKZAL: [number, number] = [47.9073, 106.8838];

export const CATEGORY_META: Record<PinCategory, { label: string; color: string }> = {
  hot: { label: 'Дуудлага их', color: '#10B981' },
  event: { label: 'Эвент', color: '#F59E0B' },
  traffic: { label: 'Түгжрэл', color: '#EF4444' },
  late: { label: '24ц / 00', color: '#38BDF8' },
  drivers: { label: 'Жолооч дүүрэн', color: '#94A3B8' },
};

export const DEMAND_LABEL: Record<DemandLevel, string> = {
  high: 'Өндөр',
  medium: 'Дунд',
  low: 'Бага',
};

export const FILTERS: { key: FilterKey; label: string }[] = [
  { key: 'all', label: 'Бүгд' },
  { key: 'hot', label: 'Дуудлага их' },
  { key: 'event', label: 'Эвент' },
  { key: 'hub', label: 'Буудал' },
  { key: 'night_market', label: 'Шөнө/Зах' },
  { key: 'medical', label: 'Эмнэлэг' },
  { key: 'traffic', label: 'Түгжрэл' },
  { key: 'utility', label: '24ц' },
];

export function directionsUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
}

/** GPS-ээс цэг хүртэлх зай: «1.9 км»; GPS-гүй бол «—». */
export function distanceText(gps: [number, number] | null, lat: number, lng: number): string {
  return gps ? fmtKm(haversineKm({ lat: gps[0], lng: gps[1] }, { lat, lng })) : '—';
}

export const NAVIGATE_EVENT = 'ubz:navigate';
export interface NavigateDetail {
  lat: number;
  lng: number;
  name: string | null;
}

/**
 * Апп доторх газрын зураг дээр чиглүүлнэ (App сонсож, зам зурна) — Google Maps руу үсрэхгүй.
 * `meta` — зан төлөвийн бүртгэлд («Очих» дарсан цэгийн нэр, ангилал; координат биш).
 */
export function openDirections(lat: number, lng: number, meta?: { name?: string | null; category?: string | null }): void {
  track('navigate_click', meta?.name ?? null, meta?.category ?? null);
  window.dispatchEvent(new CustomEvent<NavigateDetail>(NAVIGATE_EVENT, { detail: { lat, lng, name: meta?.name ?? null } }));
}

/** Тодорхой давтамжтай шинэчлэгдэх «одоо» цаг. */
export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}

const pad = (n: number) => String(n).padStart(2, '0');

export function fmtClock(ts: number): string {
  const d = new Date(ts);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fmtMoney(n: number): string {
  return `${Math.round(n).toLocaleString('en-US')}₮`;
}

export function fmtDuration(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}

function fmtSpan(ms: number): string {
  const mins = Math.max(1, Math.ceil(ms / 60_000));
  if (mins < 60) return `${mins} минутын`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${h} цаг ${m} минутын` : `${h} цагийн`;
}

export function timeAgo(ts: number, now: number): string {
  const diff = now - ts;
  if (diff < 60_000) return 'Дөнгөж сая';
  return `${fmtSpan(diff - 59_999)} өмнө`;
}

export function inTime(ts: number, now: number): string {
  const diff = ts - now;
  if (diff <= 0) return 'Ирсэн';
  return `${fmtSpan(diff)} дараа`;
}

export interface Countdown {
  text: string;
  exiting: boolean;
  soon: boolean;
}

/** Эвент дуусах хүртэлх хугацаа. */
export function eventCountdown(endsAt: number, now: number): Countdown {
  const diff = endsAt - now;
  if (diff <= 0) {
    return {
      text: now - endsAt < EVENT_EXIT_WINDOW ? 'Яг одоо тарж байна' : 'Тарсан',
      exiting: true,
      soon: true,
    };
  }
  return { text: `${fmtSpan(diff)} дараа тарна`, exiting: false, soon: diff <= 30 * 60_000 };
}

export interface Insight {
  title: string;
  text: string;
  tone: 'hot' | 'primary' | 'calm';
}

/** Төхөөрөмжийн цагаар УБ-ын дуудлагын төлөвийг тодорхойлно. */
export function demandInsight(date: Date): Insight {
  const h = date.getHours();
  if (h < 4)
    return {
      title: 'Клуб тарах цаг',
      text: 'Сөүлийн гудамж, Их тойруугийн паб, караокены гадаа дуудлага оргилдоо.',
      tone: 'hot',
    };
  if (h < 7)
    return {
      title: 'Үүрийн нам гүм цаг',
      text: 'Нисэх буудал, вокзалын эртийн зорчигчид. Амарч, түлшээ нэмэхэд тохиромжтой.',
      tone: 'calm',
    };
  if (h < 10)
    return {
      title: 'Өглөөний ачаалал',
      text: 'Хороолол, гэр хорооллоос төв рүү. Сургууль, цэцэрлэгийн дуудлага их.',
      tone: 'hot',
    };
  if (h < 12)
    return {
      title: 'Өдрийн тайван цаг',
      text: 'Эмнэлэг, зах, төрийн үйлчилгээний газрууд орчмоор эргэлдээрэй.',
      tone: 'calm',
    };
  if (h < 14)
    return {
      title: 'Үдийн цайны цаг',
      text: 'Оффисын бүс ↔ ресторан, худалдааны төвүүдийн богино дуудлага.',
      tone: 'primary',
    };
  if (h < 17)
    return {
      title: 'Үдээс хойш',
      text: 'Их дэлгүүр, Нарантуул, сургууль тарах цагийн дуудлага.',
      tone: 'calm',
    };
  if (h < 20)
    return {
      title: 'Ажил тарах цаг',
      text: 'Төвийн оффисуудаас хороолол руу. Түгжрэл их тул тойрох замаа бод.',
      tone: 'hot',
    };
  return {
    title: 'Оройн цэнгээний цаг',
    text: 'Ресторан, паб, кино театр, эвент тарах цаг ойртож байна.',
    tone: 'primary',
  };
}

/** GPS байршил авна; боломжгүй бол null. */
export function getPosition(timeoutMs = 8000): Promise<[number, number] | null> {
  return new Promise((resolve) => {
    if (!('geolocation' in navigator)) {
      resolve(null);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve([pos.coords.latitude, pos.coords.longitude]),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 30_000 },
    );
  });
}
