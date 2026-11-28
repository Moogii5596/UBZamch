import { useCallback, useEffect, useState } from 'react';
import { Eye, EyeOff, Pencil, Trash2 } from 'lucide-react';
import {
  FLIGHT_BUFFER_MIN,
  TRANSPORT_HUBS,
  TRANSPORT_TYPES,
  TRANSPORT_TYPE_LABEL,
  hubById,
  rowToSchedule,
  type HubId,
  type TransportSchedule,
  type TransportType,
} from '../../shared/transportHubs';
import { DOW_SHORT, parseHHMM } from '../../shared/ubTime';
import { adminDeleteTransport, adminListTransport, adminToggleTransport, adminUpsertTransport } from '../services/social';
import { Field, Notice, btnDanger, btnGhost, btnPrimary, cardCls } from './ui';

const selectCls =
  'h-14 w-full rounded-2xl border border-line bg-ink/60 px-3 text-base font-semibold text-white focus:border-taxi focus:outline-none';
const DAYS = [1, 2, 3, 4, 5, 6, 7];

interface FormState {
  id: string | null;
  hubId: HubId;
  transportType: TransportType;
  label: string;
  startTime: string;
  endTime: string;
  days: number[];
  crowd: string;
  demand: 'high' | 'medium';
  isEstimated: boolean;
  notes: string;
}

const EMPTY: FormState = {
  id: null,
  hubId: 'airport',
  transportType: 'flight',
  label: '',
  startTime: '',
  endTime: '',
  days: DAYS,
  crowd: '300',
  demand: 'high',
  isEstimated: true,
  notes: '',
};

/** /admin → Буудал: вокзал, автобусны буудал, нисэх буудлын ирэх цагийн хуваарийг гараар засна. */
export function AdminTransport({ pin }: { pin: string }) {
  const [rows, setRows] = useState<TransportSchedule[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState<FormState>(EMPTY);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const set = (patch: Partial<FormState>) => setForm((f) => ({ ...f, ...patch }));

  const load = useCallback(async () => {
    try {
      const list = await adminListTransport(pin);
      setRows(list.map(rowToSchedule).filter((s): s is TransportSchedule => s !== null));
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

  function edit(s: TransportSchedule) {
    setForm({
      id: s.id,
      hubId: s.hubId,
      transportType: s.transportType,
      label: s.label,
      startTime: s.startTime,
      endTime: s.endTime ?? '',
      days: s.daysOfWeek,
      crowd: String(s.crowd),
      demand: s.demand,
      isEstimated: s.isEstimated,
      notes: s.notes ?? '',
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  const crowd = Number(form.crowd);
  const valid =
    form.label.trim().length >= 2 &&
    parseHHMM(form.startTime) !== null &&
    (form.endTime === '' || parseHHMM(form.endTime) !== null) &&
    form.days.length > 0 &&
    form.crowd.trim() !== '' &&
    crowd >= 0 &&
    crowd <= 20000;

  function save(e: React.FormEvent) {
    e.preventDefault();
    if (!valid) return;
    void run(async () => {
      await adminUpsertTransport(pin, {
        id: form.id,
        hubId: form.hubId,
        transportType: form.transportType,
        label: form.label.trim(),
        startTime: form.startTime,
        endTime: form.endTime || null,
        daysOfWeek: [...form.days].sort((a, b) => a - b),
        crowd,
        demand: form.demand,
        isEstimated: form.isEstimated,
        notes: form.notes.trim() || null,
      });
      setForm(EMPTY);
    });
  }

  return (
    <div className="space-y-5">
      {error && <Notice tone="warn">{error}</Notice>}
      <Notice>
        Радар эдгээр мөрийг Улаанбаатарын цагаар уншина. Нислэгт буух цагийг оруулна — гааль, тээшний ~{FLIGHT_BUFFER_MIN} минутыг апп
        өөрөө нэмж тооцно (буухаас 5 мин өмнө улбар шар, +{FLIGHT_BUFFER_MIN} минутаас +75 хүртэл ногоон).
      </Notice>

      <form onSubmit={save} className={`${cardCls} space-y-3`} aria-label="Хуваарь нэмэх">
        <h2 className="text-base font-bold text-white">{form.id ? 'Хуваарь засах' : 'Хуваарь нэмэх'}</h2>
        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <span className="mb-1 block text-sm font-semibold text-slate-300">Буудал</span>
            <select
              className={selectCls}
              value={form.hubId}
              onChange={(e) => {
                const hub = hubById(e.target.value);
                if (hub) set({ hubId: hub.id, transportType: hub.defaultType });
              }}
            >
              {TRANSPORT_HUBS.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.emoji} {h.shortName}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-semibold text-slate-300">Төрөл</span>
            <select className={selectCls} value={form.transportType} onChange={(e) => set({ transportType: e.target.value as TransportType })}>
              {TRANSPORT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {TRANSPORT_TYPE_LABEL[t]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <Field label="Нэр (чиглэл)" value={form.label} maxLength={120} onChange={(e) => set({ label: e.target.value })} />
        <div className="grid grid-cols-2 gap-2">
          <Field
            label={form.transportType === 'flight' ? 'Буух цаг (УБ)' : 'Ирэх цаг (УБ)'}
            type="time"
            value={form.startTime}
            onChange={(e) => set({ startTime: e.target.value })}
          />
          <Field label="Дуусах цаг" hint="Хоосон = яг ирэх цаг" type="time" value={form.endTime} onChange={(e) => set({ endTime: e.target.value })} />
        </div>
        <div>
          <span className="mb-1 block text-sm font-semibold text-slate-300">Гараг</span>
          <div className="grid grid-cols-7 gap-1" role="group" aria-label="Гараг">
            {DAYS.map((d) => {
              const on = form.days.includes(d);
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={on}
                  onClick={() => set({ days: on ? form.days.filter((x) => x !== d) : [...form.days, d] })}
                  className={`min-h-12 rounded-xl text-sm font-bold ${on ? 'bg-taxi text-ink' : 'border border-line bg-ink/50 text-slate-400'}`}
                >
                  {DOW_SHORT[d]}
                </button>
              );
            })}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Хүний тоо" inputMode="numeric" value={form.crowd} onChange={(e) => set({ crowd: e.target.value.replace(/\D/g, '').slice(0, 5) })} />
          <label className="block">
            <span className="mb-1 block text-sm font-semibold text-slate-300">Эрэлт</span>
            <select className={selectCls} value={form.demand} onChange={(e) => set({ demand: e.target.value as 'high' | 'medium' })}>
              <option value="high">Өндөр</option>
              <option value="medium">Дунд</option>
            </select>
          </label>
        </div>
        <Field label="Тэмдэглэл" value={form.notes} maxLength={300} onChange={(e) => set({ notes: e.target.value })} />
        <label className="flex min-h-12 items-center gap-3 text-sm font-semibold text-slate-200">
          <input type="checkbox" className="h-5 w-5 accent-amber-500" checked={form.isEstimated} onChange={(e) => set({ isEstimated: e.target.checked })} />
          Тооцоолсон цаг (албан ёсны хуваарь биш)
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

      {TRANSPORT_HUBS.map((hub) => {
        const list = rows.filter((r) => r.hubId === hub.id).sort((a, b) => a.startTime.localeCompare(b.startTime));
        return (
          <section key={hub.id} className="space-y-2" aria-label={hub.name}>
            <h2 className="text-base font-bold text-white">
              {hub.emoji} {hub.name} ({list.length})
            </h2>
            <p className="text-xs tabular-nums text-slate-500">
              {hub.lat}, {hub.lng}
            </p>
            {list.length === 0 && <p className="text-sm text-slate-400">Хуваарьгүй — газрын зурагт харагдахгүй.</p>}
            {list.map((s) => (
              <article key={s.id} className={`${cardCls} ${s.isActive ? '' : 'opacity-60'}`}>
                <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold">
                  <span className="rounded-full bg-ink/60 px-2 py-0.5 text-slate-300">{TRANSPORT_TYPE_LABEL[s.transportType]}</span>
                  <span className={`rounded-full px-2 py-0.5 ${s.demand === 'high' ? 'bg-hot/15 text-hot' : 'bg-ink/60 text-slate-300'}`}>
                    {s.demand === 'high' ? 'Өндөр' : 'Дунд'}
                  </span>
                  {s.isEstimated && <span className="rounded-full bg-taxi/15 px-2 py-0.5 text-taxi">Тооцоолсон</span>}
                  {!s.isActive && <span className="rounded-full bg-slate-500/30 px-2 py-0.5 text-slate-200">Нуусан</span>}
                </div>
                <p className="mt-1 text-[15px] font-bold text-white">
                  <span className="tabular-nums">
                    {s.startTime}
                    {s.endTime ? `–${s.endTime}` : ''}
                  </span>{' '}
                  · {s.label}
                </p>
                <p className="text-sm text-slate-400">
                  ~{s.crowd} хүн · {s.daysOfWeek.length === 7 ? 'Өдөр бүр' : s.daysOfWeek.map((d) => DOW_SHORT[d]).join(' ')}
                  {s.notes ? ` · ${s.notes}` : ''}
                </p>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  <button type="button" className={btnGhost} onClick={() => edit(s)}>
                    <Pencil size={16} aria-hidden /> Засах
                  </button>
                  <button type="button" className={btnGhost} disabled={busy} onClick={() => run(() => adminToggleTransport(pin, s.id, !s.isActive))}>
                    {s.isActive ? <EyeOff size={16} aria-hidden /> : <Eye size={16} aria-hidden />}
                    {s.isActive ? 'Нуух' : 'Харуулах'}
                  </button>
                  {confirmDelete === s.id ? (
                    <button
                      type="button"
                      className={btnDanger}
                      disabled={busy}
                      onClick={() => {
                        setConfirmDelete(null);
                        void run(() => adminDeleteTransport(pin, s.id));
                      }}
                    >
                      Тийм, устга
                    </button>
                  ) : (
                    <button type="button" className={btnDanger} disabled={busy} onClick={() => setConfirmDelete(s.id)}>
                      <Trash2 size={16} aria-hidden /> Устгах
                    </button>
                  )}
                </div>
              </article>
            ))}
          </section>
        );
      })}
    </div>
  );
}
