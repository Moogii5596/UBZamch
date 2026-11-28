import { useState } from 'react';
import { Navigation, Users, X } from 'lucide-react';
import { VENUE_CATEGORY_LABEL } from '../../shared/venues';
import { radarStatusText, ubClock, ubDayLabel, type VenuePin } from '../../shared/venueRadar';
import { confirmPin, getConfirmState } from '../services/dataService';
import { openDirections } from '../lib/util';

const STATUS_STYLE = {
  peak: 'border-hot bg-hot/15 text-hot',
  surge: 'border-taxi bg-taxi/15 text-taxi',
  idle: 'border-line bg-ink/50 text-slate-200',
} as const;

interface Props {
  venue: VenuePin;
  now: number;
  onClose: () => void;
  onConfirmed: () => void;
}

/** Газрын цэгийн карт — зөвхөн таксины эрэлтэд хамаатай зүйлс: хэзээ тарах, хэдэн хүн, яаж очих. */
export function VenueSheet({ venue, now, onClose, onConfirmed }: Props) {
  const confirmId = `venue:${venue.id}`;
  const [confirm, setConfirm] = useState(() => getConfirmState(confirmId));
  const schedule = venue.events.slice(0, 6);
  const more = venue.events.length - schedule.length;

  async function handleConfirm() {
    const res = await confirmPin(confirmId);
    setConfirm(getConfirmState(confirmId));
    if (res.added) onConfirmed();
  }

  return (
    <section
      role="dialog"
      aria-label={venue.name}
      className="sheet-up pointer-events-auto max-h-[72dvh] overflow-y-auto rounded-t-3xl border-t border-line bg-card px-4 pb-4 pt-2 shadow-[0_-8px_30px_rgba(0,0,0,0.5)]"
    >
      <div className="mx-auto mb-2 h-1.5 w-10 rounded-full bg-slate-600" aria-hidden />
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-bold leading-snug text-white">{venue.name}</h2>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-sm font-semibold">
            {venue.crowd ? (
              <span className="flex items-center gap-1 text-slate-200">
                <Users size={15} aria-hidden /> ~{venue.crowd.toLocaleString('en-US')} хүн
              </span>
            ) : null}
            <span className="rounded-full bg-ink/60 px-2.5 py-1 text-xs text-slate-300">{VENUE_CATEGORY_LABEL[venue.category]}</span>
            <span className="rounded-full bg-ink/60 px-2.5 py-1 text-xs text-slate-200">Бүртгэлтэй: {venue.registeredCount}</span>
            {venue.todayCount > 0 && (
              <span className="rounded-full bg-taxi/15 px-2.5 py-1 text-xs text-taxi">Өнөөдөр: {venue.todayCount}</span>
            )}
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

      <p role="status" className={`mt-3 rounded-2xl border px-4 py-3 text-lg font-extrabold leading-snug ${STATUS_STYLE[venue.state]}`}>
        {venue.state === 'peak' && <span aria-hidden>🔥 </span>}
        {radarStatusText(venue, now)}
      </p>

      {schedule.length > 0 && (
        <div className="mt-3">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">Тарах цагийн хуваарь</h3>
          <ul className="mt-1.5 space-y-1.5">
            {schedule.map((e) => (
              <li key={e.id} className="flex items-baseline gap-3 rounded-xl bg-ink/40 px-3 py-2">
                <span className="shrink-0 text-[15px] font-bold tabular-nums text-white">
                  {ubDayLabel(e.endsAt, now)} · {ubClock(e.endsAt)}
                </span>
                <span className="min-w-0 truncate text-xs text-slate-400">{e.title}</span>
              </li>
            ))}
          </ul>
          {more > 0 && <p className="mt-1 px-1 text-xs text-slate-500">+ өөр {more} хуваарь</p>}
        </div>
      )}

      <div className="mt-4 grid grid-cols-[auto_1fr] gap-2">
        <button
          type="button"
          onClick={handleConfirm}
          disabled={confirm.mine}
          className={`h-14 rounded-2xl px-4 text-[15px] font-bold ${
            confirm.mine ? 'bg-hot/15 text-hot' : 'border border-line bg-ink/60 text-white active:bg-ink'
          }`}
        >
          👍 {confirm.mine ? 'Баталсан' : 'Үнэн байна'}
          {confirm.count > 0 ? ` · ${confirm.count}` : ''}
        </button>
        <button
          type="button"
          onClick={() => openDirections(venue.lat, venue.lng)}
          className="flex h-14 items-center justify-center gap-2 rounded-2xl bg-taxi px-3 text-[15px] font-bold text-ink active:brightness-90"
        >
          <Navigation size={20} aria-hidden />
          Google Maps-аар чиглэх
        </button>
      </div>
    </section>
  );
}
