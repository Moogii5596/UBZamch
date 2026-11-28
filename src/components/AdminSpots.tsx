import { useCallback, useEffect, useState } from 'react';
import { BadgeCheck, Eye, EyeOff, Pencil } from 'lucide-react';
import {
  NAME_MAX,
  NOTE_MAX,
  SPOT_CATEGORIES,
  SPOT_CATEGORY_META,
  inUbSpotBounds,
  isMaybeClosed,
  rowToSpot,
  type DriverSpot,
  type SpotCategory,
} from '../../shared/driverSpots';
import { adminListDriverSpots, adminSetDriverSpot, adminUpsertDriverSpot } from '../services/social';
import { Field, Notice, btnGhost, btnPrimary, cardCls } from './ui';

const selectCls =
  'h-14 w-full rounded-2xl border border-line bg-ink/60 px-3 text-base font-semibold text-white focus:border-taxi focus:outline-none';

interface FormState {
  id: string | null;
  category: SpotCategory;
  name: string;
  note: string;
  lat: string;
  lng: string;
  is24h: boolean;
  isVerified: boolean;
}

const EMPTY: FormState = { id: null, category: 'tire', name: '', note: '', lat: '', lng: '', is24h: true, isVerified: true };

/** /admin → 24ц: жолоочийн үйлчилгээний цэгүүдийг нэмэх, засах, баталгаажуулах, нуух (устгахгүй). */
export function AdminSpots({ pin }: { pin: string }) {
  const [spots, setSpots] = useState<DriverSpot[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState<FormState>(EMPTY);
  const [filter, setFilter] = useState<'all' | SpotCategory>('all');
  const set = (patch: Partial<FormState>) => setForm((f) => ({ ...f, ...patch }));

  const load = useCallback(async () => {
    try {
      const rows = await adminListDriverSpots(pin);
      setSpots(rows.map(rowToSpot).filter((s): s is DriverSpot => s !== null));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Алдаа гарлаа');
    }
  }, [pin]);

  useEffect(() => {
    void load();
  }, [load]);

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    try {
      await action();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Алдаа гарлаа');
    }
    setBusy(false);
  }

  function edit(s: DriverSpot) {
    setForm({ id: s.id, category: s.category, name: s.name, note: s.note ?? '', lat: String(s.lat), lng: String(s.lng), is24h: s.is24h, isVerified: s.isVerified });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  const lat = Number(form.lat.replace(',', '.'));
  const lng = Number(form.lng.replace(',', '.'));
  const coordsOk = form.lat.trim() !== '' && form.lng.trim() !== '' && inUbSpotBounds(lat, lng);
  const valid = form.name.trim().length >= 2 && coordsOk;

  function save(e: React.FormEvent) {
    e.preventDefault();
    if (!valid) return;
    void run(async () => {
      await adminUpsertDriverSpot(pin, {
        id: form.id,
        category: form.category,
        name: form.name.trim(),
        note: form.note.trim() || null,
        lat,
        lng,
        is24h: form.is24h,
        isVerified: form.isVerified,
      });
      setForm(EMPTY);
    });
  }

  const shown = spots.filter((s) => filter === 'all' || s.category === filter);
  const pending = spots.filter((s) => s.isActive && !s.isVerified).length;

  return (
    <div className="space-y-5">
      {error && <Notice tone="warn">{error}</Notice>}
      <Notice>
        Эдгээр цэг Радарын «🛠️ 24ц / 00» шүүлтүүрт л харагдана. Баталгаажаагүй: {pending}. Цэг устахгүй — «Нуух» дарвал жолооч нарт харагдахгүй болно.
      </Notice>

      <form onSubmit={save} className={`${cardCls} space-y-3`} aria-label="Цэг нэмэх">
        <h2 className="text-base font-bold text-white">{form.id ? 'Цэг засах' : 'Цэг нэмэх'}</h2>
        <label className="block">
          <span className="mb-1 block text-sm font-semibold text-slate-300">Төрөл</span>
          <select className={selectCls} value={form.category} onChange={(e) => set({ category: e.target.value as SpotCategory })}>
            {SPOT_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {SPOT_CATEGORY_META[c].emoji} {SPOT_CATEGORY_META[c].label}
              </option>
            ))}
          </select>
        </label>
        <Field label="Нэр" value={form.name} maxLength={NAME_MAX} onChange={(e) => set({ name: e.target.value })} />
        <Field label="Тайлбар" value={form.note} maxLength={NOTE_MAX} onChange={(e) => set({ note: e.target.value })} />
        <div className="grid grid-cols-2 gap-2">
          <Field label="Өргөрөг (lat)" inputMode="decimal" value={form.lat} onChange={(e) => set({ lat: e.target.value })} />
          <Field label="Уртраг (lng)" inputMode="decimal" value={form.lng} onChange={(e) => set({ lng: e.target.value })} />
        </div>
        {form.lat !== '' && form.lng !== '' && !coordsOk && (
          <p className="text-sm font-semibold text-alert">Байршил Улаанбаатарын хүрээнээс гадуур байна (47.60–48.10, 106.50–107.30).</p>
        )}
        <label className="flex min-h-12 items-center gap-3 text-sm font-semibold text-slate-200">
          <input type="checkbox" className="h-5 w-5 accent-amber-500" checked={form.is24h} onChange={(e) => set({ is24h: e.target.checked })} />
          24 цаг ажилладаг
        </label>
        <label className="flex min-h-12 items-center gap-3 text-sm font-semibold text-slate-200">
          <input type="checkbox" className="h-5 w-5 accent-amber-500" checked={form.isVerified} onChange={(e) => set({ isVerified: e.target.checked })} />
          Баталгаажсан (админ шалгасан)
        </label>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className={btnGhost} onClick={() => setForm(EMPTY)}>
            Цэвэрлэх
          </button>
          <button type="submit" className={btnPrimary} disabled={!valid || busy}>
            {busy ? 'Хадгалж байна…' : form.id ? 'Хадгалах' : 'Нэмэх'}
          </button>
        </div>
      </form>

      <section className="space-y-2" aria-label="Цэгүүдийн жагсаалт">
        <h2 className="text-base font-bold text-white">Цэгүүд ({shown.length})</h2>
        <div className="no-scrollbar flex gap-2 overflow-x-auto" role="tablist" aria-label="Төрлөөр шүүх">
          {(['all', ...SPOT_CATEGORIES] as const).map((c) => (
            <button
              key={c}
              type="button"
              role="tab"
              aria-selected={filter === c}
              onClick={() => setFilter(c)}
              className={`h-11 shrink-0 whitespace-nowrap rounded-full border px-3 text-sm font-bold ${
                filter === c ? 'border-taxi bg-taxi text-ink' : 'border-line bg-card text-slate-200'
              }`}
            >
              {c === 'all' ? 'Бүгд' : SPOT_CATEGORY_META[c].chip}
            </button>
          ))}
        </div>
        {shown.length === 0 && <p className="text-sm text-slate-400">Хоосон.</p>}
        {shown.map((s) => (
          <article key={s.id} className={`${cardCls} ${s.isActive ? '' : 'opacity-60'}`}>
            <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold">
              <span className="rounded-full bg-ink/60 px-2 py-0.5 text-slate-300">
                {SPOT_CATEGORY_META[s.category].emoji} {SPOT_CATEGORY_META[s.category].label}
              </span>
              <span className={`rounded-full px-2 py-0.5 ${s.isVerified ? 'bg-hot/15 text-hot' : 'bg-taxi/15 text-taxi'}`}>
                {s.isVerified ? 'Баталгаажсан' : 'Жолооч нэмсэн / Урьдчилсан'}
              </span>
              {s.is24h && <span className="rounded-full bg-ink/60 px-2 py-0.5 text-slate-300">24 цаг</span>}
              {isMaybeClosed(s) && <span className="rounded-full bg-alert/15 px-2 py-0.5 text-alert">Хаалттай байж магадгүй</span>}
              {!s.isActive && <span className="rounded-full bg-slate-500/30 px-2 py-0.5 text-slate-200">Нуусан</span>}
            </div>
            <p className="mt-1 text-[15px] font-bold text-white">{s.name}</p>
            {s.note && <p className="text-sm text-slate-300">{s.note}</p>}
            <p className="text-sm tabular-nums text-slate-400">
              ✅ {s.openConfirmations} · 🚫 {s.closedReports} · {s.lat}, {s.lng}
            </p>
            <div className="mt-2 grid grid-cols-3 gap-2">
              <button type="button" className={btnGhost} onClick={() => edit(s)}>
                <Pencil size={16} aria-hidden /> Засах
              </button>
              <button type="button" className={btnGhost} disabled={busy} onClick={() => run(() => adminSetDriverSpot(pin, s.id, { isVerified: !s.isVerified }))}>
                <BadgeCheck size={16} aria-hidden /> {s.isVerified ? 'Цуцлах' : 'Батлах'}
              </button>
              <button type="button" className={btnGhost} disabled={busy} onClick={() => run(() => adminSetDriverSpot(pin, s.id, { isActive: !s.isActive }))}>
                {s.isActive ? <EyeOff size={16} aria-hidden /> : <Eye size={16} aria-hidden />}
                {s.isActive ? 'Нуух' : 'Харуулах'}
              </button>
            </div>
          </article>
        ))}
      </section>
    </div>
  );
}
