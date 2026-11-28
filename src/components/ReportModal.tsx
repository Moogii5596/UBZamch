import { useState } from 'react';
import { SheetClose, SheetGrabber, useEscape } from './ui';
import { ChevronRight, ParkingCircle, Crosshair, Flame, MapPin, AlertTriangle, Wrench, type IconComponent } from './Icons';
import { REPORT_SIGNAL_TYPES, SIGNAL_META, type ReportSignalType } from '../../shared/liveSignals';

const ICON: Record<ReportSignalType, IconComponent> = { surge: Flame, traffic: AlertTriangle, parking: ParkingCircle };
/** Газрын зургийн цэгтэй ижил: амьд дохио — цул улаан цагираг, анхааруулга — тасархай. */
const RING: Record<ReportSignalType, string> = { surge: 'border-alert', traffic: 'border-dashed border-alert', parking: 'border-dashed border-alert' };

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
      <div className="sheet-up glass-sheet pb-safe relative max-h-[92dvh] overflow-y-auto rounded-t-[20px]">
        <div className="px-5 pt-2.5">
          <SheetGrabber />
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <h2 className="text-lg font-bold leading-snug text-white">Юу болж байна вэ?</h2>
              <p className="mt-0.5 flex items-center gap-1.5 text-[13px] text-slate-400">
                {hasGps ? <Crosshair size={14} strokeWidth={1.75} aria-hidden /> : <MapPin size={14} strokeWidth={1.75} aria-hidden />}
                {hasGps ? 'Таны одоогийн байршилд (GPS) тэмдэглэнэ' : 'Газрын зургийн төв цэгт тэмдэглэнэ'}
              </p>
            </div>
            <SheetClose onClose={onClose} />
          </div>
        </div>

        <div className="px-5 pb-5 pt-4">
          <label className="block">
            <span className="sr-only">Нэмэлт тайлбар</span>
            <input
              value={note}
              maxLength={120}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Нэмэлт тайлбар (заавал биш)"
              className="h-12 w-full rounded-2xl border border-white/10 bg-ink/60 px-4 text-[15px] text-white placeholder:text-slate-500 focus:border-white/40 focus:outline-none"
            />
          </label>
          <div className="mt-3 divide-y divide-white/[0.08] overflow-hidden rounded-2xl border border-white/[0.08] bg-pill">
            {REPORT_SIGNAL_TYPES.map((type) => {
              const meta = SIGNAL_META[type];
              const Icon = ICON[type];
              return (
                <button
                  key={type}
                  type="button"
                  disabled={busy !== null}
                  onClick={() => send(type)}
                  className="flex min-h-[72px] w-full items-center gap-4 px-4 text-left active:bg-ink disabled:opacity-60"
                >
                  <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-full border-2 bg-card text-white ${RING[type]}`} aria-hidden>
                    <Icon size={20} strokeWidth={1.75} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-base font-bold leading-tight text-white">{busy === type ? 'Илгээж байна…' : meta.title}</span>
                    <span className="mt-0.5 block text-[13px] leading-snug tabular-nums text-slate-400">{meta.hint}</span>
                  </span>
                  <ChevronRight size={18} strokeWidth={1.75} className="shrink-0 text-slate-500" aria-hidden />
                </button>
              );
            })}
          </div>
          <button
            type="button"
            disabled={busy !== null}
            onClick={onAddSpot}
            className="mt-3 flex min-h-14 w-full items-center gap-4 rounded-2xl border border-white/[0.08] px-4 text-left active:bg-ink disabled:opacity-60"
          >
            <span className="grid h-11 w-11 shrink-0 place-items-center text-slate-300" aria-hidden>
              <Wrench size={20} strokeWidth={1.75} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-semibold leading-tight text-slate-100">24ц цэг нэмэх</span>
              <span className="mt-0.5 block text-[13px] leading-snug text-slate-400">Дугуй засвар, хоол / кофе</span>
            </span>
            <ChevronRight size={18} strokeWidth={1.75} className="shrink-0 text-slate-500" aria-hidden />
          </button>
        </div>
      </div>
    </div>
  );
}
