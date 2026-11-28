import { useState } from 'react';
import { SheetClose, SheetGrabber, sheetCta, useEscape } from './ui';
import { Crosshair, MapPin, Utensils, Wrench, type IconComponent } from './Icons';
import { NAME_MAX, NOTE_MAX, SPOT_CATEGORIES, SPOT_CATEGORY_META, type SpotCategory } from '../../shared/driverSpots';

const ICON: Record<SpotCategory, IconComponent> = { tire: Wrench, food_coffee: Utensils };
const inputCls =
  'h-12 w-full rounded-2xl border border-white/10 bg-ink/60 px-4 text-[15px] text-white placeholder:text-slate-500 focus:border-white/40 focus:outline-none';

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
      <form onSubmit={submit} className="sheet-up glass-sheet pb-safe relative max-h-[92dvh] overflow-y-auto rounded-t-[20px]">
        <div className="px-5 pt-2.5">
          <SheetGrabber />
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <h2 className="text-lg font-bold leading-snug text-white">24ц цэг нэмэх</h2>
              <p className="mt-0.5 flex items-center gap-1.5 text-[13px] text-slate-400">
                {hasGps ? <Crosshair size={14} strokeWidth={1.75} aria-hidden /> : <MapPin size={14} strokeWidth={1.75} aria-hidden />}
                {hasGps ? 'Таны одоогийн байршилд (GPS) тэмдэглэнэ' : 'Газрын зургийн төв цэгт тэмдэглэнэ'}
              </p>
            </div>
            <SheetClose onClose={onClose} />
          </div>
        </div>

        <div className="space-y-3 px-5 pb-5 pt-4">
          <div className="grid grid-cols-2 gap-2.5" role="group" aria-label="Төрөл">
            {SPOT_CATEGORIES.map((c) => {
              const meta = SPOT_CATEGORY_META[c];
              const Icon = ICON[c];
              const on = category === c;
              return (
                <button
                  key={c}
                  type="button"
                  aria-pressed={on}
                  onClick={() => pick(c)}
                  className={`flex min-h-14 items-center gap-3 rounded-2xl border px-4 text-left text-[15px] font-semibold ${
                    on ? 'border-paper bg-paper text-ink' : 'border-white/10 bg-pill text-slate-100 active:bg-ink'
                  }`}
                >
                  <Icon size={20} strokeWidth={1.75} aria-hidden />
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
            className={`${inputCls} font-semibold placeholder:font-normal`}
          />
          <input
            value={note}
            maxLength={NOTE_MAX}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Тайлбар (заавал биш) — жишээ: 24 цаг, газтай"
            aria-label="Тайлбар"
            className={inputCls}
          />
          <label className="flex min-h-12 items-center gap-3 text-[15px] font-medium text-slate-200">
            <input type="checkbox" className="h-5 w-5 accent-white" checked={is24h} onChange={(e) => setIs24h(e.target.checked)} />
            24 цаг ажилладаг
          </label>
          <button type="submit" disabled={!valid || busy} className={`w-full ${sheetCta}`}>
            {busy ? 'Нэмж байна…' : category ? 'Цэг нэмэх' : 'Төрлөө сонгоно уу'}
          </button>
        </div>
      </form>
    </div>
  );
}
