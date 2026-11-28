import { useState } from 'react';
import { useEscape } from './ui';
import { LocateFixed, MapPin, X } from 'lucide-react';
import { NAME_MAX, NOTE_MAX, SPOT_CATEGORIES, SPOT_CATEGORY_META, type SpotCategory } from '../../shared/driverSpots';

interface Props {
  /** GPS бэлэн эсэх — үгүй бол газрын зургийн төв цэгийг ашиглана. */
  hasGps: boolean;
  onClose: () => void;
  onSubmit: (spot: { category: SpotCategory; name: string; note: string; is24h: boolean }) => Promise<void>;
}

/** «+ 24ц цэг нэмэх» — 24 цагийн дугуй засвар, хоол / кофег хэдхэн секундэд тэмдэглэнэ. */
export function AddSpotModal({ hasGps, onClose, onSubmit }: Props) {
  const [category, setCategory] = useState<SpotCategory | null>(null);
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [is24h, setIs24h] = useState(true);
  const [busy, setBusy] = useState(false);
  useEscape(onClose);

  function pick(c: SpotCategory) {
    // Нэрийг гараар өөрчлөөгүй бол төрлийн анхдагч нэрээр бөглөнө.
    const untouched = name === '' || SPOT_CATEGORIES.some((x) => SPOT_CATEGORY_META[x].defaultName === name);
    if (untouched) setName(SPOT_CATEGORY_META[c].defaultName);
    setCategory(c);
  }

  const valid = category !== null && name.trim().length >= 2;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid || busy || !category) return;
    setBusy(true);
    await onSubmit({ category, name, note, is24h });
    setBusy(false);
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end" role="dialog" aria-modal="true" aria-label="24ц цэг нэмэх">
      <button type="button" aria-label="Хаах" tabIndex={-1} className="backdrop-in absolute inset-0 bg-black/60 !transform-none" onClick={onClose} />
      <form onSubmit={submit} className="sheet-up pb-safe relative max-h-[92dvh] overflow-y-auto rounded-t-3xl border-t border-line bg-card">
        <div className="flex items-center gap-2 px-4 pb-1 pt-4">
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-bold text-white">🛠️ 24ц цэг нэмэх</h2>
            <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-400">
              {hasGps ? <LocateFixed size={14} aria-hidden /> : <MapPin size={14} aria-hidden />}
              {hasGps ? 'Таны одоогийн байршилд (GPS) тэмдэглэнэ' : 'Газрын зургийн төв цэгт тэмдэглэнэ'}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Хаах" className="grid h-12 w-12 place-items-center rounded-full bg-ink/60 text-slate-300 active:bg-ink">
            <X size={22} />
          </button>
        </div>

        <div className="space-y-3 p-4 pt-3">
          <div className="grid grid-cols-2 gap-2" role="group" aria-label="Төрөл">
            {SPOT_CATEGORIES.map((c) => {
              const meta = SPOT_CATEGORY_META[c];
              const on = category === c;
              return (
                <button
                  key={c}
                  type="button"
                  aria-pressed={on}
                  onClick={() => pick(c)}
                  className={`flex min-h-16 items-center gap-3 rounded-2xl border-2 px-3 text-left text-[15px] font-bold ${
                    on ? 'border-taxi bg-taxi/15 text-taxi' : 'border-line bg-ink/50 text-white active:bg-ink'
                  }`}
                >
                  <span className="text-3xl leading-none" aria-hidden>
                    {meta.emoji}
                  </span>
                  {meta.label}
                </button>
              );
            })}
          </div>
          <input
            value={name}
            maxLength={NAME_MAX}
            onChange={(e) => setName(e.target.value)}
            placeholder="Нэр — жишээ: 24ц Дугуй засвар — Нарны зам"
            aria-label="Нэр"
            className="h-12 w-full rounded-2xl border border-line bg-ink/60 px-4 text-[15px] font-semibold text-white placeholder:font-normal placeholder:text-slate-500 focus:border-taxi focus:outline-none"
          />
          <input
            value={note}
            maxLength={NOTE_MAX}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Тайлбар (заавал биш) — жишээ: 24 цаг, газтай"
            aria-label="Тайлбар"
            className="h-12 w-full rounded-2xl border border-line bg-ink/60 px-4 text-[15px] text-white placeholder:text-slate-500 focus:border-taxi focus:outline-none"
          />
          <label className="flex min-h-12 items-center gap-3 text-[15px] font-semibold text-slate-200">
            <input type="checkbox" className="h-5 w-5 accent-amber-500" checked={is24h} onChange={(e) => setIs24h(e.target.checked)} />
            24 цаг ажилладаг
          </label>
          <button type="submit" disabled={!valid || busy} className="h-14 w-full rounded-2xl bg-taxi text-base font-extrabold text-ink active:brightness-90 disabled:opacity-50">
            {busy ? 'Нэмж байна…' : category ? 'Цэг нэмэх' : 'Төрлөө сонгоно уу'}
          </button>
        </div>
      </form>
    </div>
  );
}
