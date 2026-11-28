import { Check, Clock, Navigation } from './Icons';
import type { Pin } from '../types';
import { CATEGORY_META, DEMAND_LABEL, distanceText, eventCountdown, timeAgo } from '../lib/util';
import { MetricRow, SheetClose, SheetGrabber, sheetChip, sheetCls, sheetCta, sheetSecondary, type Tone } from './ui';

const DEMAND_TONE: Record<Pin['demand'], Tone> = { high: 'peak', medium: 'surge', low: 'idle' };

interface Props {
  pin: Pin;
  now: number;
  gps: [number, number] | null;
  onClose: () => void;
  onConfirm: (id: string) => void;
  /** «Чиглэх»: Google Maps нээнэ (App бүртгэлтэй нь хамт дамжуулна). */
  onNavigate: () => void;
}

export function PinSheet({ pin, now, gps, onClose, onConfirm, onNavigate }: Props) {
  const meta = CATEGORY_META[pin.category];
  const countdown = pin.endsAt ? eventCountdown(pin.endsAt, now) : null;

  return (
    <section role="dialog" aria-label={pin.name} className={sheetCls}>
      <SheetGrabber />
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-bold leading-snug text-white">{pin.name}</h2>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <span className={sheetChip}>{meta.label}</span>
            {pin.source === 'user' && <span className={sheetChip}>Жолоочийн мэдээлэл</span>}
          </div>
        </div>
        <SheetClose onClose={onClose} />
      </div>

      <MetricRow
        items={[
          { label: 'Түвшин', value: DEMAND_LABEL[pin.demand], tone: DEMAND_TONE[pin.demand] },
          { label: 'Зай', value: distanceText(gps, pin.lat, pin.lng) },
          { label: 'Баталсан', value: String(pin.confirmations) },
        ]}
      />

      <p className="mt-4 text-[15px] leading-relaxed text-slate-200">{pin.tip}</p>
      <p className={`mt-2 flex items-center gap-1.5 text-[13px] font-medium tabular-nums ${countdown?.soon ? 'text-taxi' : 'text-slate-400'}`}>
        <Clock size={14} strokeWidth={1.75} aria-hidden />
        {countdown ? countdown.text : timeAgo(pin.createdAt, now)}
      </p>

      <div className="mt-5 grid grid-cols-[auto_1fr] gap-2.5">
        <button type="button" onClick={() => onConfirm(pin.id)} disabled={pin.confirmedByMe} className={sheetSecondary}>
          <Check size={18} strokeWidth={2} aria-hidden />
          {pin.confirmedByMe ? 'Баталсан' : 'Үнэн байна'} ({pin.confirmations})
        </button>
        <button type="button" onClick={onNavigate} aria-label="Google Maps-аар чиглэх" className={sheetCta}>
          <Navigation size={18} strokeWidth={2} aria-hidden />
          Чиглэх
        </button>
      </div>
    </section>
  );
}
