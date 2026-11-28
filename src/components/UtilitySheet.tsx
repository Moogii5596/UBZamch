import { Navigation, X } from 'lucide-react';
import { SPOT_CATEGORY_META, confirmedAgoText, isMaybeClosed, spotDistanceText, spotLogo, type DriverSpot } from '../../shared/driverSpots';
import { openDirections } from '../lib/util';

interface Props {
  spot: DriverSpot;
  now: number;
  gps: [number, number] | null;
  /** Энэ төхөөрөмжийн сүүлийн 12 цагийн санал. */
  vote: 'open' | 'closed' | null;
  onVote: (status: 'open' | 'closed') => void;
  onClose: () => void;
}

/** 24ц үйлчилгээний цэгийн карт: юу, хаана, нээлттэй эсэх, яаж очих. */
export function UtilitySheet({ spot, now, gps, vote, onVote, onClose }: Props) {
  const meta = SPOT_CATEGORY_META[spot.category];
  const distance = spotDistanceText(spot, gps ? { lat: gps[0], lng: gps[1] } : null);
  const confirmed = confirmedAgoText(spot.lastConfirmedAt, now);
  const warning = isMaybeClosed(spot);
  const logo = spotLogo(spot.name);

  return (
    <section
      role="dialog"
      aria-label={spot.name}
      className="sheet-up pointer-events-auto max-h-[72dvh] overflow-y-auto rounded-t-3xl border-t border-line bg-card px-4 pb-4 pt-2 shadow-[0_-8px_30px_rgba(0,0,0,0.5)]"
    >
      <div className="mx-auto mb-2 h-1.5 w-10 rounded-full bg-slate-600" aria-hidden />
      <div className="flex items-start gap-3">
        {logo && <img src={logo} alt="" className="mt-0.5 h-12 w-12 shrink-0 rounded-full" />}
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-bold leading-snug text-white">{spot.name}</h2>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs font-semibold">
            <span className="rounded-full px-2.5 py-1" style={{ background: `${meta.color}26`, color: meta.color }}>
              {meta.emoji} {meta.label}
            </span>
            {spot.is24h && <span className="rounded-full bg-hot/15 px-2.5 py-1 text-hot">24 цаг</span>}
            <span className={`rounded-full px-2.5 py-1 ${spot.isVerified ? 'bg-hot/15 text-hot' : 'bg-taxi/15 text-taxi'}`}>
              {spot.isVerified ? '✓ Баталгаажсан' : 'Урьдчилсан · баталгаажаагүй'}
            </span>
            {distance && <span className="rounded-full bg-ink/60 px-2.5 py-1 text-white">{distance}</span>}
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

      {warning && (
        <p role="status" className="mt-3 rounded-2xl border border-alert/50 bg-alert/10 px-4 py-2.5 text-[15px] font-bold text-alert">
          ⚠️ Хаалттай байж магадгүй
        </p>
      )}
      {spot.note && <p className="mt-3 text-[15px] leading-snug text-slate-200">{spot.note}</p>}
      <p className="mt-1.5 text-xs text-slate-400">{confirmed ?? 'Жолооч нар хараахан баталгаажуулаагүй'}</p>

      <div className="mt-3 grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={vote !== null}
          onClick={() => onVote('open')}
          className={`min-h-14 rounded-2xl px-2 text-[15px] font-bold ${
            vote === 'open' ? 'bg-hot/20 text-hot' : 'border border-hot/50 bg-hot/10 text-hot active:bg-hot/20 disabled:opacity-50'
          }`}
        >
          ✅ Нээлттэй байна ({spot.openConfirmations})
        </button>
        <button
          type="button"
          disabled={vote !== null}
          onClick={() => onVote('closed')}
          className={`min-h-14 rounded-2xl px-2 text-[15px] font-bold ${
            vote === 'closed' ? 'bg-alert/20 text-alert' : 'border border-alert/50 bg-alert/10 text-alert active:bg-alert/20 disabled:opacity-50'
          }`}
        >
          🚫 Хаасан байна ({spot.closedReports})
        </button>
      </div>
      <button
        type="button"
        onClick={() => openDirections(spot.lat, spot.lng)}
        className="mt-2 flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-taxi px-3 text-[15px] font-bold text-ink active:brightness-90"
      >
        <Navigation size={20} aria-hidden />
        Google Maps-аар чиглэх
      </button>
    </section>
  );
}
