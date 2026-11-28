import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, Eye, EyeOff, Pencil, RefreshCw } from 'lucide-react';
import { VENUES } from '../../shared/venues';
import {
  adminListEvents,
  adminToggleEvent,
  adminUpsertEvent,
  triggerSync,
  type SyncEndpoint,
  type AdminEvent,
  type SyncLog,
  type SyncResult,
} from '../services/social';
import { Field, Notice, btnGhost, btnPrimary, cardCls } from './ui';

const CATEGORIES = ['Концерт', 'Жүжиг', 'Бөхийн барилдаан', 'Спорт', 'Цирк', 'Кино', 'Бусад'];
const CUSTOM = '__custom__';
const UB_OFFSET_MS = 8 * 3_600_000;
const pad = (n: number) => String(n).padStart(2, '0');

/** Мөчийг Улаанбаатарын цагаар (төхөөрөмжийн бүсээс үл хамааран) задална. */
function ubParts(iso: string): { date: string; time: string } {
  const d = new Date(new Date(iso).getTime() + UB_OFFSET_MS);
  return {
    date: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`,
    time: `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`,
  };
}

function fmtUb(iso: string | null): string {
  if (!iso) return '—';
  const p = ubParts(iso);
  return `${p.date.replace(/-/g, '.')} ${p.time}`;
}

const STATUS_LABEL: Record<SyncLog['status'], { text: string; cls: string }> = {
  ok: { text: 'Амжилттай', cls: 'text-hot' },
  empty: { text: 'Эвент олдсонгүй', cls: 'text-taxi' },
  error: { text: 'Алдаа', cls: 'text-alert' },
};

interface FormState {
  id: string | null;
  title: string;
  venueKey: string;
  customVenue: string;
  lat: string;
  lng: string;
  date: string;
  time: string;
  hours: string;
  crowd: string;
  category: string;
}

const EMPTY: FormState = {
  id: null,
  title: '',
  venueKey: VENUES[0].name,
  customVenue: '',
  lat: String(VENUES[0].lat),
  lng: String(VENUES[0].lng),
  date: '',
  time: '19:00',
  hours: '2.5',
  crowd: String(VENUES[0].crowd),
  category: 'Концерт',
};

/** Оношилгооны текст: гүйлгэдэг monospace блок + хуулах товч (гар утсаар буцааж илгээхэд). */
function DiagBlock({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Clipboard API хаалттай үед: нуугдмал textarea-аар хуулна.
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }
  return (
    <div className="mt-2 rounded-xl border border-line bg-ink">
      <pre className="max-h-64 select-text overflow-auto whitespace-pre-wrap break-all p-3 font-mono text-[11px] leading-relaxed text-amber-100">
        {text}
      </pre>
      <button
        type="button"
        onClick={copy}
        className="flex min-h-12 w-full items-center justify-center gap-2 border-t border-line text-sm font-bold text-taxi active:bg-card"
      >
        {copied ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
        {copied ? 'Хуулагдлаа' : 'Оношилгоог хуулах'}
      </button>
    </div>
  );
}

interface SyncCardProps {
  title: string;
  buttonLabel: string;
  endpoint: SyncEndpoint;
  /** Энэ эх сурвалжийн сүүлийн синкийн лог (байвал). */
  last: SyncLog | undefined;
  /** Өгөгдлийн санд бичдэггүй шалгалт — синкийн лог харуулахгүй. */
  probeOnly?: boolean;
  pin: string;
  note: string;
  onDone: () => Promise<void>;
}

/** Нэг эх сурвалжийн синкийн карт: товч, үр дүн, хуулж болох оношилгоо, сүүлийн лог. */
function SyncCard({ title, buttonLabel, endpoint, last, probeOnly, pin, note, onDone }: SyncCardProps) {
  const [syncing, setSyncing] = useState(false);
  const [result, setResult] = useState<SyncResult | null>(null);

  async function sync() {
    if (syncing) return;
    setSyncing(true);
    setResult(null);
    setResult(await triggerSync(endpoint, pin));
    if (!probeOnly) await onDone();
    setSyncing(false);
  }

  return (
    <section className={`${cardCls} space-y-3`} aria-label={title}>
      <h2 className="text-base font-bold text-white">{title}</h2>
      <button type="button" className={`${btnPrimary} w-full`} disabled={syncing} onClick={sync}>
        <RefreshCw size={18} className={syncing ? 'animate-spin' : ''} aria-hidden />
        {syncing ? (probeOnly ? 'Шалгаж байна…' : 'Татаж байна…') : buttonLabel}
      </button>
      {result && (
        <div>
          <p role="status" className={`text-sm font-semibold ${result.ok ? 'text-hot' : 'text-alert'}`}>
            {result.summary ?? (result.ok ? `Дууслаа: ${result.upserted ?? 0} мөр хадгаллаа.` : 'Амжилтгүй — дэлгэрэнгүйг доороос харна уу.')}
          </p>
          {result.error && <DiagBlock text={result.error} />}
        </div>
      )}
      {last ? (
        <div className="rounded-xl bg-ink/50 p-3 text-sm">
          <p className="text-slate-300">
            Сүүлийн синк: <span className="font-semibold tabular-nums text-white">{fmtUb(last.ran_at)}</span> ·{' '}
            <span className={`font-bold ${STATUS_LABEL[last.status].cls}`}>{STATUS_LABEL[last.status].text}</span>
          </p>
          <p className="text-slate-400">Хадгалсан мөр: {last.upserted_count}</p>
          {last.error_message && last.error_message !== result?.error && <DiagBlock text={last.error_message} />}
        </div>
      ) : probeOnly ? null : (
        <p className="text-sm text-slate-400">Одоогоор синк хийгээгүй байна.</p>
      )}
      <p className="text-xs text-slate-500">{note}</p>
    </section>
  );
}

const selectCls =
  'h-14 w-full rounded-2xl border border-line bg-ink/60 px-3 text-base font-semibold text-white focus:border-taxi focus:outline-none';

export function AdminEvents({ pin }: { pin: string }) {
  const [events, setEvents] = useState<AdminEvent[]>([]);
  const [logs, setLogs] = useState<SyncLog[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState<FormState>(EMPTY);
  const set = (patch: Partial<FormState>) => setForm((f) => ({ ...f, ...patch }));

  const load = useCallback(async () => {
    try {
      const r = await adminListEvents(pin);
      setEvents(r.events);
      setLogs(r.logs);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Алдаа гарлаа');
    }
  }, [pin]);

  useEffect(() => {
    void load();
  }, [load]);

  function pickVenue(key: string) {
    const v = VENUES.find((x) => x.name === key);
    if (v) set({ venueKey: key, lat: String(v.lat), lng: String(v.lng), crowd: String(v.crowd) });
    else set({ venueKey: CUSTOM });
  }

  function edit(e: AdminEvent) {
    const known = VENUES.find((v) => v.name === e.venue);
    const p = e.starts_at ? ubParts(e.starts_at) : { date: '', time: '19:00' };
    setForm({
      id: e.id,
      title: e.title,
      venueKey: known ? known.name : CUSTOM,
      customVenue: known ? '' : e.venue,
      lat: String(e.lat),
      lng: String(e.lng),
      date: p.date,
      time: p.time,
      hours: String(Math.round(((e.duration_minutes ?? 150) / 60) * 100) / 100),
      crowd: e.crowd_estimate === null ? '' : String(e.crowd_estimate),
      category: e.category ?? 'Бусад',
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  const venueName = form.venueKey === CUSTOM ? form.customVenue.trim() : form.venueKey;
  const hours = Number(form.hours.replace(',', '.'));
  const valid =
    form.title.trim().length >= 2 &&
    venueName.length >= 2 &&
    /^\d{4}-\d{2}-\d{2}$/.test(form.date) &&
    /^\d{2}:\d{2}$/.test(form.time) &&
    hours >= 0.25 &&
    hours <= 24 &&
    Number.isFinite(Number(form.lat)) &&
    Number.isFinite(Number(form.lng));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    try {
      await adminUpsertEvent(pin, {
        id: form.id,
        title: form.title.trim(),
        venue: venueName,
        lat: Number(form.lat),
        lng: Number(form.lng),
        // Оруулсан цагийг үргэлж Улаанбаатарын цаг гэж үзнэ.
        startsAt: `${form.date}T${form.time}:00+08:00`,
        durationMinutes: Math.round(hours * 60),
        crowd: form.crowd.trim() === '' ? null : Number(form.crowd),
        category: form.category,
      });
      setForm(EMPTY);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Алдаа гарлаа');
    }
    setBusy(false);
  }

  async function toggle(ev: AdminEvent) {
    if (busy) return;
    setBusy(true);
    try {
      await adminToggleEvent(pin, ev.id, !ev.is_active);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Алдаа гарлаа');
    }
    setBusy(false);
  }

  const lastOf = (source: string) => logs.find((l) => l.source === source);

  return (
    <div className="space-y-5">
      {error && <Notice tone="warn">{error}</Notice>}

      <SyncCard
        title="Ticket.mn синк"
        buttonLabel="🔄 Ticket.mn-ээс одоо татах"
        endpoint="/api/sync-ticketmn"
        last={lastOf('ticket.mn')}
        pin={pin}
        note="Тоглолт, жүжиг, барилдаан зэрэг эвентүүд. Автомат синк өдөр бүр 09:00 цагт (УБ)."
        onDone={load}
      />
      <SyncCard
        title="Tengis.mn синк (кино)"
        buttonLabel="🎬 Tengis.mn-ээс одоо татах"
        endpoint="/api/sync-tengis"
        last={lastOf('tengis.mn')}
        pin={pin}
        note="Тэнгис кино театрын салбаруудын өнөөдөр, маргаашийн тарах давалгаа. Автомат синк өдөр бүр 09:00 цагт (УБ)."
        onDone={load}
      />
      <SyncCard
        title="Urgoo.mn синк (кино)"
        buttonLabel="🎬 Urgoo.mn-ээс одоо татах"
        endpoint="/api/sync-urgoo"
        last={lastOf('urgoo.mn')}
        pin={pin}
        note="Өргөө кино театрын салбаруудын өнөөдөр, маргаашийн тарах давалгаа. Автомат синк өдөр бүр 09:00 цагт (УБ)."
        onDone={load}
      />
      <SyncCard
        title="Prime Cineplex синк (кино)"
        buttonLabel="🎬 Prime Cineplex-ээс одоо татах"
        endpoint="/api/sync-primecineplex"
        last={lastOf('primecineplex.mn')}
        pin={pin}
        note="Prime Cineplex-ийн салбаруудын өнөөдөр, маргаашийн тарах давалгаа. Одоогоор зөвхөн гараар татна (автомат синкгүй)."
        onDone={load}
      />
      <SyncCard
        title="Хот хоорондын автобус (туршилт)"
        buttonLabel="🚌 Автобусны сайт шалгах"
        endpoint="/api/probe-transport"
        last={undefined}
        probeOnly
        pin={pin}
        note="АТҮТ-ийн тасалбарын сайтыг (eticket.transdep.mn) зөвхөн уншиж танилцана. Өгөгдлийн санд юу ч бичихгүй."
        onDone={load}
      />

      <form onSubmit={save} className={`${cardCls} space-y-3`} aria-label="Эвент нэмэх">
        <h2 className="text-base font-bold text-white">{form.id ? 'Эвент засах' : 'Гараар эвент нэмэх'}</h2>
        <Field label="Эвентийн нэр" value={form.title} maxLength={160} onChange={(e) => set({ title: e.target.value })} />
        <label className="block">
          <span className="mb-1 block text-sm font-semibold text-slate-300">Болох газар</span>
          <select className={selectCls} value={form.venueKey} onChange={(e) => pickVenue(e.target.value)}>
            {VENUES.map((v) => (
              <option key={v.name} value={v.name}>
                {v.name}
              </option>
            ))}
            <option value={CUSTOM}>Өөр газар (гараар оруулах)…</option>
          </select>
        </label>
        {form.venueKey === CUSTOM && (
          <>
            <Field label="Газрын нэр" value={form.customVenue} maxLength={120} onChange={(e) => set({ customVenue: e.target.value })} />
            <div className="grid grid-cols-2 gap-2">
              <Field label="Өргөрөг (lat)" inputMode="decimal" value={form.lat} onChange={(e) => set({ lat: e.target.value })} />
              <Field label="Уртраг (lng)" inputMode="decimal" value={form.lng} onChange={(e) => set({ lng: e.target.value })} />
            </div>
          </>
        )}
        <div className="grid grid-cols-2 gap-2">
          <Field label="Огноо" type="date" value={form.date} onChange={(e) => set({ date: e.target.value })} />
          <Field label="Эхлэх цаг (УБ)" type="time" value={form.time} onChange={(e) => set({ time: e.target.value })} />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Үргэлжлэх (цаг)" inputMode="decimal" value={form.hours} onChange={(e) => set({ hours: e.target.value })} />
          <Field label="Хүний тоо" inputMode="numeric" value={form.crowd} onChange={(e) => set({ crowd: e.target.value.replace(/\D/g, '') })} />
        </div>
        <label className="block">
          <span className="mb-1 block text-sm font-semibold text-slate-300">Төрөл</span>
          <select className={selectCls} value={form.category} onChange={(e) => set({ category: e.target.value })}>
            {CATEGORIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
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

      <section className="space-y-2" aria-label="Эвентийн жагсаалт">
        <h2 className="text-base font-bold text-white">Удахгүй болох эвент ({events.length})</h2>
        {events.length === 0 && <p className="text-sm text-slate-400">Хоосон. Синк хийх эсвэл гараар нэмнэ үү.</p>}
        {events.map((ev) => (
          <article key={ev.id} className={`${cardCls} ${ev.is_active ? '' : 'opacity-60'}`}>
            <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold">
              <span className="rounded-full bg-ink/60 px-2 py-0.5 text-slate-300">{ev.source ?? '—'}</span>
              {ev.is_demo && <span className="rounded-full bg-taxi/15 px-2 py-0.5 text-taxi">демо</span>}
              {!ev.is_active && <span className="rounded-full bg-slate-500/30 px-2 py-0.5 text-slate-200">Нуусан</span>}
              {ev.needs_review && <span className="rounded-full bg-alert/15 px-2 py-0.5 text-alert">Байршил шалгах</span>}
              {ev.admin_edited && <span className="rounded-full bg-hot/15 px-2 py-0.5 text-hot">Гараар зассан</span>}
            </div>
            <p className="mt-1 text-[15px] font-bold text-white">{ev.title}</p>
            <p className="text-sm text-slate-300">{ev.venue}</p>
            <p className="text-sm tabular-nums text-slate-400">
              {fmtUb(ev.starts_at)} → {fmtUb(ev.ends_at).slice(11)} · {ev.crowd_estimate ? `~${ev.crowd_estimate} хүн` : 'хүний тоо ?'}
            </p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button type="button" className={btnGhost} onClick={() => edit(ev)}>
                <Pencil size={16} aria-hidden /> Засах
              </button>
              <button type="button" className={btnGhost} disabled={busy} onClick={() => toggle(ev)}>
                {ev.is_active ? <EyeOff size={16} aria-hidden /> : <Eye size={16} aria-hidden />}
                {ev.is_active ? 'Нуух' : 'Харуулах'}
              </button>
            </div>
          </article>
        ))}
      </section>
    </div>
  );
}
