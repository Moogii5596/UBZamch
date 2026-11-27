import { useState } from 'react';
import { ChevronLeft, LocateFixed, MapPin, X } from 'lucide-react';
import type { ReportType } from '../types';
import { getPosition } from '../lib/util';

const TYPES: { key: ReportType; emoji: string; label: string; color: string }[] = [
  { key: 'hot', emoji: '🔥', label: 'Дуудлага тасрахгүй', color: '#10B981' },
  { key: 'drivers', emoji: '🚗', label: 'Жолооч дүүрэн', color: '#94A3B8' },
  { key: 'traffic', emoji: '🚦', label: 'Зам түгжрэлтэй', color: '#EF4444' },
  { key: 'late', emoji: '☕', label: '24ц Хоол / 00', color: '#38BDF8' },
];

export const DISTRICTS: { name: string; pos: [number, number] }[] = [
  { name: 'Хотын төв', pos: [47.9188, 106.9176] },
  { name: 'Зайсан', pos: [47.888, 106.915] },
  { name: '3,4-р хороолол', pos: [47.923, 106.879] },
  { name: 'Сансар', pos: [47.9265, 106.939] },
  { name: 'Баянзүрх', pos: [47.917, 106.956] },
  { name: 'Яармаг', pos: [47.87, 106.83] },
];

type LocChoice = { kind: 'center' } | { kind: 'gps' } | { kind: 'district'; index: number };

interface Props {
  getMapCenter: () => [number, number];
  onClose: () => void;
  onSubmit: (report: { type: ReportType; lat: number; lng: number; area?: string }) => Promise<void>;
}

export function ReportModal({ getMapCenter, onClose, onSubmit }: Props) {
  const [type, setType] = useState<ReportType | null>(null);
  const [loc, setLoc] = useState<LocChoice>({ kind: 'center' });
  const [busy, setBusy] = useState(false);

  const picked = TYPES.find((t) => t.key === type);

  async function submit() {
    if (!type || busy) return;
    setBusy(true);
    let pos = getMapCenter();
    let area: string | undefined;
    if (loc.kind === 'gps') {
      pos = (await getPosition()) ?? pos;
    } else if (loc.kind === 'district') {
      const d = DISTRICTS[loc.index];
      pos = d.pos;
      area = d.name;
    }
    await onSubmit({ type, lat: pos[0], lng: pos[1], area });
    setBusy(false);
  }

  const locBtn = (active: boolean) =>
    `flex min-h-14 items-center gap-3 rounded-2xl border px-4 text-left text-[15px] font-semibold ${
      active ? 'border-taxi bg-taxi/15 text-taxi' : 'border-line bg-ink/50 text-slate-100 active:bg-ink'
    }`;

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end" role="dialog" aria-modal="true" aria-label="Мэдээлэл оруулах">
      <button type="button" aria-label="Хаах" className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="sheet-up pb-safe relative max-h-[92dvh] overflow-y-auto rounded-t-3xl border-t border-line bg-card">
        <div className="flex items-center gap-2 px-4 pb-2 pt-4">
          {type && (
            <button
              type="button"
              onClick={() => setType(null)}
              aria-label="Буцах"
              className="-ml-2 grid h-12 w-12 place-items-center rounded-full text-slate-300 active:bg-ink"
            >
              <ChevronLeft size={24} />
            </button>
          )}
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
              Алхам {type ? 2 : 1} / 2
            </p>
            <h2 className="text-lg font-bold text-white">
              {type ? 'Хаана байна вэ?' : 'Юу болж байна вэ?'}
            </h2>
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

        {!type ? (
          <div className="grid grid-cols-2 gap-3 p-4">
            {TYPES.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setType(t.key)}
                className="flex h-32 flex-col items-center justify-center gap-2 rounded-3xl border-2 bg-ink/50 px-2 text-center active:scale-[0.97]"
                style={{ borderColor: `${t.color}80` }}
              >
                <span className="text-5xl leading-none" aria-hidden>
                  {t.emoji}
                </span>
                <span className="text-[15px] font-bold leading-tight text-white">{t.label}</span>
              </button>
            ))}
          </div>
        ) : (
          <div className="p-4">
            <p className="mb-3 text-sm text-slate-300">
              Сонгосон: <span className="font-bold text-white">{picked?.emoji} {picked?.label}</span>
            </p>
            <div className="grid gap-2">
              <button type="button" className={locBtn(loc.kind === 'center')} onClick={() => setLoc({ kind: 'center' })}>
                <MapPin size={22} aria-hidden /> Газрын зургийн төв цэг
              </button>
              <button type="button" className={locBtn(loc.kind === 'gps')} onClick={() => setLoc({ kind: 'gps' })}>
                <LocateFixed size={22} aria-hidden /> Миний одоогийн байршил (GPS)
              </button>
            </div>
            <p className="mb-2 mt-4 text-xs font-semibold uppercase tracking-wide text-slate-400">
              Эсвэл бүс сонгох
            </p>
            <div className="grid grid-cols-2 gap-2">
              {DISTRICTS.map((d, i) => {
                const active = loc.kind === 'district' && loc.index === i;
                return (
                  <button
                    key={d.name}
                    type="button"
                    onClick={() => setLoc({ kind: 'district', index: i })}
                    className={`h-12 rounded-xl border px-2 text-sm font-semibold ${
                      active
                        ? 'border-taxi bg-taxi/15 text-taxi'
                        : 'border-line bg-ink/50 text-slate-100 active:bg-ink'
                    }`}
                  >
                    {d.name}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={submit}
              disabled={busy}
              className="mt-5 h-14 w-full rounded-2xl bg-taxi text-base font-extrabold text-ink active:brightness-90 disabled:opacity-60"
            >
              {busy ? 'Илгээж байна…' : 'Мэдээлэл илгээх'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
