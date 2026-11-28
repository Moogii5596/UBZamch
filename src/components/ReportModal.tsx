import { useState } from 'react';
import { useEscape } from './ui';
import { ChevronRight, LocateFixed, MapPin, X } from 'lucide-react';
import { REPORT_SIGNAL_TYPES, SIGNAL_META, type ReportSignalType } from '../../shared/liveSignals';

const BORDER: Record<ReportSignalType, string> = {
  surge: 'border-red-500/70 bg-red-500/10',
  traffic: 'border-amber-500/70 bg-amber-500/10',
  parking: 'border-amber-500/70 bg-amber-500/10',
};

/** Хүргэлтийн дуудлагын хэсэгт ашиглагддаг бүсүүд. */
export const DISTRICTS: { name: string; pos: [number, number] }[] = [
  { name: 'Хотын төв', pos: [47.9188, 106.9176] },
  { name: 'Зайсан', pos: [47.888, 106.915] },
  { name: '3,4-р хороолол', pos: [47.923, 106.879] },
  { name: 'Сансар', pos: [47.9265, 106.939] },
  { name: 'Баянзүрх', pos: [47.917, 106.956] },
  { name: 'Яармаг', pos: [47.87, 106.83] },
];

interface Props {
  /** GPS бэлэн эсэх — үгүй бол газрын зургийн төв цэгийг ашиглана. */
  hasGps: boolean;
  onClose: () => void;
  onSubmit: (type: ReportSignalType, note: string) => Promise<void>;
  /** «24ц цэг нэмэх» хуудас руу шилжинэ. */
  onAddSpot: () => void;
}

/** «+ Мэдээлэл оруулах» — нэг товшилтоор илгээдэг, жолоочид зориулсан хуудас. */
export function ReportModal({ hasGps, onClose, onSubmit, onAddSpot }: Props) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<ReportSignalType | null>(null);
  useEscape(onClose);

  async function send(type: ReportSignalType) {
    if (busy) return;
    setBusy(type);
    await onSubmit(type, note);
    setBusy(null);
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end" role="dialog" aria-modal="true" aria-label="Мэдээлэл оруулах">
      <button type="button" aria-label="Хаах" tabIndex={-1} className="backdrop-in absolute inset-0 bg-black/60 !transform-none" onClick={onClose} />
      <div className="sheet-up pb-safe relative max-h-[92dvh] overflow-y-auto rounded-t-3xl border-t border-line bg-card">
        <div className="flex items-center gap-2 px-4 pb-1 pt-4">
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-bold text-white">Юу болж байна вэ?</h2>
            <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-400">
              {hasGps ? <LocateFixed size={14} aria-hidden /> : <MapPin size={14} aria-hidden />}
              {hasGps ? 'Таны одоогийн байршилд (GPS) тэмдэглэнэ' : 'Газрын зургийн төв цэгт тэмдэглэнэ'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Хаах"
            className="grid h-12 w-12 place-items-center rounded-full bg-ink/60 text-slate-300 active:bg-ink"
          >
            <X size={22} />
          </button>
        </div>

        <div className="grid gap-2.5 p-4 pt-3">
          <label className="block">
            <span className="sr-only">Нэмэлт тайлбар</span>
            <input
              value={note}
              maxLength={120}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Нэмэлт тайлбар (заавал биш)"
              className="h-12 w-full rounded-2xl border border-line bg-ink/60 px-4 text-[15px] text-white placeholder:text-slate-500 focus:border-taxi focus:outline-none"
            />
          </label>
          {REPORT_SIGNAL_TYPES.map((type) => {
            const meta = SIGNAL_META[type];
            return (
              <button
                key={type}
                type="button"
                disabled={busy !== null}
                onClick={() => send(type)}
                className={`flex min-h-[76px] items-center gap-4 rounded-3xl border-2 px-4 text-left active:scale-[0.98] disabled:opacity-60 ${BORDER[type]}`}
              >
                <span className="text-4xl leading-none" aria-hidden>
                  {meta.emoji}
                </span>
                <span className="min-w-0">
                  <span className="block text-[17px] font-extrabold leading-tight text-white">{busy === type ? 'Илгээж байна…' : meta.title}</span>
                  <span className="block text-xs leading-snug text-slate-300">{meta.hint}</span>
                </span>
              </button>
            );
          })}
          <button
            type="button"
            disabled={busy !== null}
            onClick={onAddSpot}
            className="mt-1 flex min-h-14 items-center gap-3 rounded-2xl border border-line bg-ink/50 px-4 py-2 text-left active:bg-ink disabled:opacity-60"
          >
            <span className="text-2xl leading-none" aria-hidden>
              🛠️
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-bold leading-tight text-slate-100">24ц цэг нэмэх</span>
              <span className="block text-xs leading-snug text-slate-400">Дугуй засвар, хоол / кофе</span>
            </span>
            <ChevronRight size={20} className="shrink-0 text-slate-400" aria-hidden />
          </button>
        </div>
      </div>
    </div>
  );
}
