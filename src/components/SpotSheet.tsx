import { Check, Navigation } from './Icons';
import { DriversHeading } from './DriversHeading';
import { ZONE_KIND_META, type ZonePin } from '../../shared/demandZones';
import { FLIGHT_BUFFER_MIN, TRANSPORT_TYPE_LABEL, arrivalLabel, type HubPin } from '../../shared/transportHubs';
import { CONFIRMED_TEXT, SIGNAL_META, signalMinutesLeft, type LiveSignal, type ReportSignalType } from '../../shared/liveSignals';
import type { SurgeState } from '../../shared/ubTime';
import { ubClock } from '../../shared/venueRadar';
import { distanceText } from '../lib/util';
import { MetricRow, SheetClose, SheetGrabber, TONE_DOT, TONE_TEXT, sheetChip, sheetCls, sheetCta, sheetSecondary, type Tone } from './ui';

const metricOf = (state: SurgeState, minutes: number | null | undefined) =>
  state === 'peak' ? 'ОДОО' : state === 'surge' && typeof minutes === 'number' ? `${minutes} мин` : state === 'surge' ? 'Удахгүй' : 'Тайван';

/** Буудал, давтагддаг бүс хоёрын нийтлэг картын өгөгдөл. */
export interface Spot {
  id: string;
  name: string;
  lat: number;
  lng: number;
  state: SurgeState;
  statusText: string;
  crowd: number | null;
  /** Хэмжүүрийн мөрийн «Төлөв»: «ОДОО», «14 мин», «Тайван», «ШУУД». */
  metric: string;
  /** Жолоочийн амьд дохио / анхааруулга — улаан өнгөөр. */
  live?: boolean;
  chips: { text: string; tone: 'calm' | 'taxi' | 'hot' }[];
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
    metric: metricOf(pin.state, pin.active?.status.minutesToPeak),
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
    metric: metricOf(pin.state, pin.minutesToStart),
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

/** Жолоочийн амьд дохио: хүн бужигнаж байна / түгжрэл / зогсоол дүүрсэн. */
export function signalSpot(signal: LiveSignal, now: number): Spot {
  const left = signalMinutesLeft(signal, Math.max(now, signal.createdAt));
  return {
    id: `sig:${signal.id}`,
    name: signal.title || SIGNAL_META[signal.type as ReportSignalType].title,
    lat: signal.lat,
    lng: signal.lng,
    state: signal.type === 'surge' ? 'peak' : 'surge',
    statusText: signal.type === 'surge' ? `Жолоочийн амьд дохио · ${left} мин үлдсэн` : `Анхааруулга · ${left} мин үлдсэн`,
    metric: signal.type === 'surge' ? 'ШУУД' : 'Анхаар',
    live: true,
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
  gps: [number, number] | null;
  /** Энэ төхөөрөмж сүүлийн 30 минутад баталсан эсэх. */
  voted: boolean;
  /** Тийшээ явж буй жолоочийн тоо (Үе шат 3); эрэлтийн цэг биш бол null — мөр харагдахгүй. */
  heading?: number | null;
  /** Сүүлийн татах алдсан — тоо хуучин байж болно. */
  headingStale?: boolean;
  /** «3 жолооч баталсан» / «Хүн байхгүй гэж 2 жолооч мэдээлсэн» (Үе шат 4, сүүлийн 30 мин). */
  confirmation?: string | null;
  onConfirm: () => void;
  onClose: () => void;
  /** «Чиглэх»: Google Maps нээнэ (App бүртгэлтэй нь хамт дамжуулна). */
  onNavigate: () => void;
}

/** Буудал / бүсийн карт — жолоочид хэрэгтэй зүйл л: юу болж байна, хэзээ, хэдэн хүн, яаж очих. */
export function SpotSheet({ spot, gps, voted, heading = null, headingStale = false, confirmation = null, onConfirm, onClose, onNavigate }: Props) {
  const tone: Tone = spot.live ? 'live' : spot.state;
  return (
    <section role="dialog" aria-label={spot.name} className={sheetCls}>
      <SheetGrabber />
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-bold leading-snug text-white">{spot.name}</h2>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 tabular-nums">
            {spot.chips.map((c) => (
              <span key={c.text} className={sheetChip}>
                {c.text}
              </span>
            ))}
          </div>
        </div>
        <SheetClose onClose={onClose} />
      </div>

      <MetricRow
        items={[
          { label: 'Төлөв', value: spot.metric, tone },
          { label: 'Зай', value: distanceText(gps, spot.lat, spot.lng) },
          { label: 'Хүмүүс', value: spot.crowd ? `~${spot.crowd.toLocaleString('en-US')}` : '—' },
        ]}
      />
      {heading !== null && <DriversHeading n={heading} stale={headingStale} confirmation={confirmation} />}

      <p role="status" className={`mt-4 flex items-start gap-2.5 text-[15px] font-semibold leading-snug tabular-nums ${TONE_TEXT[tone]}`}>
        <span className={`mt-[7px] h-2 w-2 shrink-0 rounded-full ${TONE_DOT[tone]}`} aria-hidden />
        {spot.statusText}
      </p>
      {spot.note && <p className="mt-2 text-sm leading-snug text-slate-300">{spot.note}</p>}

      {spot.rows.length > 0 && (
        <div className="mt-4">
          <h3 className="text-[11px] font-medium uppercase tracking-wider text-slate-400">{spot.rowsTitle}</h3>
          <ul className="mt-1 divide-y divide-white/[0.06]">
            {spot.rows.map((r) => (
              <li key={r.key} className="flex items-baseline gap-3 py-2">
                <span className="shrink-0 text-[15px] font-semibold tabular-nums text-white">{r.main}</span>
                <span className="min-w-0 truncate text-[13px] text-slate-400">{r.sub}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-5 grid grid-cols-[auto_1fr] gap-2.5">
        <button type="button" onClick={onConfirm} disabled={voted} className={sheetSecondary}>
          <Check size={18} strokeWidth={2} aria-hidden />
          {voted ? 'Баталсан' : 'Үнэн байна'}
          {spot.confirmCount > 0 ? ` (${spot.confirmCount})` : ''}
        </button>
        <button type="button" onClick={onNavigate} aria-label="Google Maps-аар чиглэх" className={sheetCta}>
          <Navigation size={18} strokeWidth={2} aria-hidden />
          Чиглэх
        </button>
      </div>
    </section>
  );
}
