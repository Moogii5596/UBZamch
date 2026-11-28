import { Clock, Navigation, X } from 'lucide-react';
import type { Pin } from '../types';
import { CATEGORY_META, DEMAND_LABEL, eventCountdown, openDirections, timeAgo } from '../lib/util';

const DEMAND_STYLE: Record<Pin['demand'], string> = {
  high: 'bg-hot/15 text-hot',
  medium: 'bg-taxi/15 text-taxi',
  low: 'bg-slate-500/20 text-slate-300',
};

interface Props {
  pin: Pin;
  now: number;
  onClose: () => void;
  onConfirm: (id: string) => void;
}

export function PinSheet({ pin, now, onClose, onConfirm }: Props) {
  const meta = CATEGORY_META[pin.category];
  const countdown = pin.endsAt ? eventCountdown(pin.endsAt, now) : null;

  return (
    <section
      role="dialog"
      aria-label={pin.name}
      className="sheet-up pointer-events-auto rounded-t-3xl border-t border-line bg-card px-4 pb-4 pt-2 shadow-[0_-8px_30px_rgba(0,0,0,0.5)]"
    >
      <div className="mx-auto mb-2 h-1.5 w-10 rounded-full bg-slate-600" aria-hidden />
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-bold leading-snug text-white">{pin.name}</h2>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm font-semibold">
            <span
              className="rounded-full px-2.5 py-1"
              style={{ background: `${meta.color}26`, color: meta.color }}
            >
              {meta.emoji} {meta.label}
            </span>
            <span className={`rounded-full px-2.5 py-1 ${DEMAND_STYLE[pin.demand]}`}>
              Түвшин: {DEMAND_LABEL[pin.demand]}
            </span>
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

      <p className="mt-3 text-[15px] leading-relaxed text-slate-200">{pin.tip}</p>

      <p
        className={`mt-2 flex items-center gap-1.5 text-sm font-medium ${
          countdown?.soon ? 'text-taxi' : 'text-slate-400'
        }`}
      >
        <Clock size={15} aria-hidden />
        {countdown ? countdown.text : timeAgo(pin.createdAt, now)}
        {pin.source === 'user' && <span className="text-slate-400">· Жолоочийн мэдээлэл</span>}
      </p>

      <div className="mt-4 grid grid-cols-[auto_1fr] gap-2">
        <button
          type="button"
          onClick={() => onConfirm(pin.id)}
          disabled={pin.confirmedByMe}
          className={`h-14 rounded-2xl px-4 text-[15px] font-bold ${
            pin.confirmedByMe
              ? 'bg-hot/15 text-hot'
              : 'border border-line bg-ink/60 text-white active:bg-ink'
          }`}
        >
          👍 {pin.confirmedByMe ? 'Баталсан' : 'Үнэн байна'} · {pin.confirmations}
        </button>
        <button
          type="button"
          onClick={() => openDirections(pin.lat, pin.lng)}
          aria-label="Google Maps-аар чиглүүлэх"
          className="flex h-14 items-center justify-center gap-2 rounded-2xl bg-taxi px-3 text-[15px] font-bold text-ink active:brightness-90"
        >
          <Navigation size={20} aria-hidden />
          Чиглүүлэх
        </button>
      </div>
    </section>
  );
}
