import { Check, Navigation, AlertTriangle, X } from './Icons';
import { SPOT_CATEGORY_META, confirmedAgoText, isMaybeClosed, spotDistanceText, spotLogo, type DriverSpot } from '../../shared/driverSpots';
import { MetricRow, SheetClose, SheetGrabber, sheetChip, sheetCls, sheetCta } from './ui';

interface Props {
  spot: DriverSpot;
  now: number;
  gps: [number, number] | null;
  /** Энэ төхөөрөмжийн сүүлийн 12 цагийн санал. */
  vote: 'open' | 'closed' | null;
  onVote: (status: 'open' | 'closed') => void;
  onClose: () => void;
  /** «Чиглэх»: Google Maps нээнэ (App бүртгэлтэй нь хамт дамжуулна). */
  onNavigate: () => void;
}

/** 24ц үйлчилгээний цэгийн карт: юу, хаана, нээлттэй эсэх, яаж очих. */
export function UtilitySheet({ spot, now, gps, vote, onVote, onClose, onNavigate }: Props) {
  const meta = SPOT_CATEGORY_META[spot.category];
  const distance = spotDistanceText(spot, gps ? { lat: gps[0], lng: gps[1] } : null);
  const confirmed = confirmedAgoText(spot.lastConfirmedAt, now);
  const warning = isMaybeClosed(spot);
  const logo = spotLogo(spot.name);

  return (
    <section role="dialog" aria-label={spot.name} className={sheetCls}>
      <SheetGrabber />
      <div className="flex items-start gap-3">
        {logo && <img src={logo} alt="" className="mt-0.5 h-11 w-11 shrink-0 rounded-full" />}
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-bold leading-snug text-white">{spot.name}</h2>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <span className={sheetChip}>{meta.label}</span>
            <span className={sheetChip}>{spot.isVerified ? 'Баталгаажсан' : 'Урьдчилсан · баталгаажаагүй'}</span>
          </div>
        </div>
        <SheetClose onClose={onClose} />
      </div>

      <MetricRow
        items={[
          { label: 'Төлөв', value: warning ? 'Хаалттай?' : spot.openConfirmations > 0 ? 'Нээлттэй' : '—', tone: warning ? 'live' : spot.openConfirmations > 0 ? 'peak' : 'idle' },
          { label: 'Зай', value: distance ?? '—' },
          { label: 'Цаг', value: spot.is24h ? '24 цаг' : '—' },
        ]}
      />

      {warning && (
        <p role="status" className="mt-4 flex items-center gap-2.5 text-[15px] font-semibold text-alert">
          <AlertTriangle size={17} strokeWidth={1.75} aria-hidden />
          Хаалттай байж магадгүй
        </p>
      )}
      {spot.note && <p className="mt-4 text-[15px] leading-snug text-slate-200">{spot.note}</p>}
      <p className="mt-1.5 text-xs tabular-nums text-slate-400">{confirmed ?? 'Жолооч нар хараахан баталгаажуулаагүй'}</p>

      <div className="mt-5 grid grid-cols-2 gap-2.5">
        <button
          type="button"
          disabled={vote !== null}
          onClick={() => onVote('open')}
          className={`flex h-12 items-center justify-center gap-1.5 rounded-2xl border px-2 text-sm font-semibold tabular-nums ${
            vote === 'open' ? 'border-hot/40 bg-hot/10 text-hot' : 'border-white/10 bg-pill text-slate-100 active:bg-ink disabled:opacity-50'
          }`}
        >
          <Check size={17} strokeWidth={2} className="text-hot" aria-hidden />
          Нээлттэй ({spot.openConfirmations})
        </button>
        <button
          type="button"
          disabled={vote !== null}
          onClick={() => onVote('closed')}
          className={`flex h-12 items-center justify-center gap-1.5 rounded-2xl border px-2 text-sm font-semibold tabular-nums ${
            vote === 'closed' ? 'border-alert/40 bg-alert/10 text-alert' : 'border-white/10 bg-pill text-slate-100 active:bg-ink disabled:opacity-50'
          }`}
        >
          <X size={17} strokeWidth={2} className="text-alert" aria-hidden />
          Хаасан ({spot.closedReports})
        </button>
      </div>
      <button type="button" onClick={onNavigate} aria-label="Google Maps-аар чиглэх" className={`mt-2.5 w-full ${sheetCta}`}>
        <Navigation size={18} strokeWidth={2} aria-hidden />
        Чиглэх
      </button>
    </section>
  );
}
