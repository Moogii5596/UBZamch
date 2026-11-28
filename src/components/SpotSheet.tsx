import { Navigation, Users, X } from 'lucide-react';
import { ZONE_KIND_META, type ZonePin } from '../../shared/demandZones';
import { FLIGHT_BUFFER_MIN, TRANSPORT_TYPE_LABEL, arrivalLabel, type HubPin } from '../../shared/transportHubs';
import { CONFIRMED_TEXT, SIGNAL_META, signalMinutesLeft, type LiveSignal, type ReportSignalType } from '../../shared/liveSignals';
import type { SurgeState } from '../../shared/ubTime';
import { ubClock } from '../../shared/venueRadar';
import { openDirections } from '../lib/util';

const STATUS_STYLE: Record<SurgeState, string> = {
  peak: 'border-hot bg-hot/15 text-hot',
  surge: 'border-taxi bg-taxi/15 text-taxi',
  idle: 'border-line bg-ink/50 text-slate-200',
};

const CHIP_TONE = {
  calm: 'bg-ink/60 text-slate-300',
  taxi: 'bg-taxi/15 text-taxi',
  hot: 'bg-hot/15 text-hot',
} as const;

/** Буудал, давтагддаг бүс хоёрын нийтлэг картын өгөгдөл. */
export interface Spot {
  id: string;
  name: string;
  lat: number;
  lng: number;
  state: SurgeState;
  statusText: string;
  crowd: number | null;
  chips: { text: string; tone: keyof typeof CHIP_TONE }[];
  rowsTitle: string;
  rows: { key: string; main: string; sub: string }[];
  note: string | null;
  /** Сүүлийн 30 минутын «Үнэн байна» тоо (нийт жолооч нарынх). */
  confirmCount: number;
}

export function hubSpot(pin: HubPin, now: number): Spot {
  const current = pin.active?.schedule ?? pin.upcoming[0]?.schedule ?? null;
  const chips: Spot['chips'] = [{ text: TRANSPORT_TYPE_LABEL[current?.transportType ?? pin.hub.defaultType], tone: 'calm' }];
  if (current?.isEstimated) chips.push({ text: 'Тооцоолсон хуваарь', tone: 'taxi' });
  const notes = [
    pin.active ? pin.active.schedule.label : null,
    current?.notes ?? null,
    current?.transportType === 'flight' ? `Буусны дараа гааль, тээшээр гарахад ~${FLIGHT_BUFFER_MIN} мин.` : null,
  ].filter(Boolean);
  return {
    id: pin.id,
    name: pin.hub.name,
    lat: pin.hub.lat,
    lng: pin.hub.lng,
    state: pin.state,
    statusText: pin.driverConfirmed ? CONFIRMED_TEXT : pin.text,
    crowd: pin.crowd,
    chips,
    rowsTitle: 'Ирэх цагийн хуваарь',
    rows: pin.upcoming.slice(0, 5).map((a) => ({ key: `${a.schedule.id}@${a.at}`, main: arrivalLabel(a, now), sub: a.schedule.label })),
    note: notes.length > 0 ? notes.join(' · ') : null,
    confirmCount: pin.confirmCount ?? 0,
  };
}

export function zoneSpot(pin: ZonePin): Spot {
  const { zone } = pin;
  const chips: Spot['chips'] = [
    { text: ZONE_KIND_META[zone.kind].label, tone: 'calm' },
    { text: zone.daysNote, tone: 'taxi' },
  ];
  if (zone.badge) chips.push({ text: zone.badge, tone: 'hot' });
  return {
    id: pin.id,
    name: zone.name,
    lat: pin.lat,
    lng: pin.lng,
    state: pin.state,
    statusText: pin.driverConfirmed ? CONFIRMED_TEXT : pin.text,
    crowd: zone.crowd,
    chips,
    rowsTitle: 'Оргил цаг',
    rows: pin.window
      ? [{ key: 'now', main: `${ubClock(pin.window.startAt)}–${ubClock(pin.window.endAt)}`, sub: pin.state === 'peak' ? 'Одоо үргэлжилж байна' : 'Удахгүй эхэлнэ' }]
      : pin.windowsText
        ? [{ key: 'all', main: pin.windowsText, sub: zone.daysNote }]
        : [],
    note: null,
    confirmCount: pin.confirmCount ?? 0,
  };
}

/** Жолоочийн амьд дохио (🔥 🚧 🅿️). */
export function signalSpot(signal: LiveSignal, now: number): Spot {
  const meta = SIGNAL_META[signal.type as ReportSignalType];
  const left = signalMinutesLeft(signal, Math.max(now, signal.createdAt));
  return {
    id: `sig:${signal.id}`,
    name: `${meta.emoji} ${signal.title}`,
    lat: signal.lat,
    lng: signal.lng,
    state: signal.type === 'surge' ? 'peak' : 'surge',
    statusText: signal.type === 'surge' ? `Жолоочийн амьд дохио · ${left} мин үлдсэн` : `Анхааруулга · ${left} мин үлдсэн`,
    crowd: null,
    chips: [
      { text: 'Жолоочийн мэдээлэл', tone: 'calm' },
      { text: `${ubClock(signal.createdAt)}-д оруулсан`, tone: 'calm' },
    ],
    rowsTitle: '',
    rows: [],
    note: signal.note,
    // Оруулсан жолооч өөрөө 1 гэж тоологдоно.
    confirmCount: signal.confirmations,
  };
}

interface Props {
  spot: Spot;
  /** Энэ төхөөрөмж сүүлийн 30 минутад баталсан эсэх. */
  voted: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

/** Буудал / бүсийн карт — жолоочид хэрэгтэй зүйл л: юу болж байна, хэзээ, хэдэн хүн, яаж очих. */
export function SpotSheet({ spot, voted, onConfirm, onClose }: Props) {
  return (
    <section
      role="dialog"
      aria-label={spot.name}
      className="sheet-up pointer-events-auto max-h-[72dvh] overflow-y-auto rounded-t-3xl border-t border-line bg-card px-4 pb-4 pt-2 shadow-[0_-8px_30px_rgba(0,0,0,0.5)]"
    >
      <div className="mx-auto mb-2 h-1.5 w-10 rounded-full bg-slate-600" aria-hidden />
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-bold leading-snug text-white">{spot.name}</h2>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-sm font-semibold">
            {spot.crowd ? (
              <span className="flex items-center gap-1 text-slate-200">
                <Users size={15} aria-hidden /> ~{spot.crowd.toLocaleString('en-US')} хүн
              </span>
            ) : null}
            {spot.chips.map((c) => (
              <span key={c.text} className={`rounded-full px-2.5 py-1 text-xs ${CHIP_TONE[c.tone]}`}>
                {c.text}
              </span>
            ))}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Хаах"
          className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-ink/60 text-slate-300 active:bg-ink"
        >
          <X size={22} />
        </button>
      </div>

      <p role="status" className={`mt-3 rounded-2xl border px-4 py-3 text-lg font-extrabold leading-snug ${STATUS_STYLE[spot.state]}`}>
        {spot.state === 'peak' && <span aria-hidden>🔥 </span>}
        {spot.statusText}
      </p>
      {spot.note && <p className="mt-2 px-1 text-sm leading-snug text-slate-300">{spot.note}</p>}

      {spot.rows.length > 0 && (
        <div className="mt-3">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">{spot.rowsTitle}</h3>
          <ul className="mt-1.5 space-y-1.5">
            {spot.rows.map((r) => (
              <li key={r.key} className="flex items-baseline gap-3 rounded-xl bg-ink/40 px-3 py-2">
                <span className="shrink-0 text-[15px] font-bold tabular-nums text-white">{r.main}</span>
                <span className="min-w-0 truncate text-xs text-slate-400">{r.sub}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-4 grid grid-cols-[auto_1fr] gap-2">
        <button
          type="button"
          onClick={onConfirm}
          disabled={voted}
          className={`h-14 whitespace-nowrap rounded-2xl px-4 text-[15px] font-bold ${
            voted ? 'bg-hot/15 text-hot' : 'border border-line bg-ink/60 text-white active:bg-ink'
          }`}
        >
          👍 {voted ? 'Баталсан' : 'Үнэн байна'}
          {spot.confirmCount > 0 ? ` (${spot.confirmCount})` : ''}
        </button>
        <button
          type="button"
          onClick={() => openDirections(spot.lat, spot.lng)}
          className="flex h-14 items-center justify-center gap-2 rounded-2xl bg-taxi px-3 text-[15px] font-bold text-ink active:brightness-90"
        >
          <Navigation size={20} aria-hidden />
          Google Maps
        </button>
      </div>
    </section>
  );
}
