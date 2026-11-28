import { useEffect, type InputHTMLAttributes, type ReactNode } from 'react';

/** Нээлттэй хуудас / цонхыг Escape товчоор хаана (гар, гадаад гартай таблет). */
export function useEscape(onClose: () => void, active = true) {
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, active]);
}

export const btnPrimary =
  'flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-taxi px-4 text-[15px] font-extrabold text-ink active:brightness-90 disabled:opacity-50';
export const btnGhost =
  'flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-line bg-ink/50 px-4 text-[15px] font-bold text-white active:bg-ink disabled:opacity-50';
export const btnDanger =
  'flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-alert/50 bg-alert/10 px-4 text-[15px] font-bold text-alert active:bg-alert/20 disabled:opacity-50';
export const cardCls = 'rounded-2xl bg-card p-4';

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  scrollable = false,
}: {
  /** Олон сонголттой үед: нэг мөрөнд хажуу тийш гүйлгэнэ (нягтарч шахагдахгүй). */
  scrollable?: boolean;
  value: T;
  options: { key: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className={`gap-1 rounded-2xl bg-card p-1 ${scrollable ? 'no-scrollbar flex overflow-x-auto' : 'grid auto-cols-fr grid-flow-col'}`}
    >
      {options.map((o) => {
        const active = o.key === value;
        return (
          <button
            key={o.key}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(o.key)}
            className={`min-h-12 rounded-xl text-sm font-bold leading-tight ${scrollable ? 'shrink-0 whitespace-nowrap px-3' : 'px-2'} ${
              active ? 'bg-taxi text-ink' : 'text-slate-300 active:bg-ink/60'
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function Field({
  label,
  hint,
  ...input
}: { label: string; hint?: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-semibold text-slate-300">{label}</span>
      <input
        {...input}
        className="h-14 w-full rounded-2xl border border-line bg-ink/60 px-4 text-base font-semibold text-white placeholder:font-normal placeholder:text-slate-500 focus:border-taxi focus:outline-none"
      />
      {hint && <span className="mt-1 block text-xs text-slate-400">{hint}</span>}
    </label>
  );
}

export function Notice({ children, tone = 'calm' }: { children: ReactNode; tone?: 'calm' | 'warn' }) {
  return (
    <p
      className={`whitespace-pre-line break-words rounded-2xl border px-4 py-3 text-sm leading-relaxed ${
        tone === 'warn' ? 'border-taxi/40 bg-taxi/10 text-amber-100' : 'border-line bg-card text-slate-300'
      }`}
    >
      {children}
    </p>
  );
}

/** Хоосон / холбогдоогүй төлөв: дүрс, гарчиг, тайлбар, (байвал) үйлдэл. */
export function EmptyState({
  icon,
  title,
  text,
  children,
}: {
  icon: ReactNode;
  title: string;
  text?: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center px-6 py-10 text-center">
      <div className="grid h-16 w-16 place-items-center rounded-full bg-card text-slate-300" aria-hidden>
        {icon}
      </div>
      <h2 className="mt-4 text-base font-bold text-white">{title}</h2>
      {text && <p className="mt-1 max-w-xs text-sm leading-relaxed text-slate-400">{text}</p>}
      {children && <div className="mt-4 w-full max-w-xs">{children}</div>}
    </div>
  );
}

/** Ачаалах үеийн араг яс — агуулгын хэлбэрийг урьдчилан харуулж, үсрэлтийг багасгана. */
export function SkeletonList({ count = 3 }: { count?: number }) {
  return (
    <div className="space-y-3" role="status" aria-label="Ачаалж байна">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="skeleton rounded-2xl bg-card p-4">
          <div className="h-3.5 w-1/3 rounded-full bg-line/70" />
          <div className="mt-3 h-5 w-4/5 rounded-full bg-line/70" />
          <div className="mt-3 h-3.5 w-1/2 rounded-full bg-line/50" />
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Доод хуудас (Радар): бариул, хэмжүүрийн мөр, эрхий хурууны бүсийн үйлдлүүд
// ---------------------------------------------------------------------------

export const sheetCls = 'sheet-up glass-sheet pointer-events-auto max-h-[72dvh] overflow-y-auto rounded-t-[20px] px-5 pb-5 pt-2.5';
/** Үндсэн үйлдэл: өндөр ялгаралтай цагаан — «Чиглэх». */
export const sheetCta =
  'flex h-14 items-center justify-center gap-2 rounded-2xl bg-paper px-4 text-base font-bold text-ink active:brightness-90 disabled:opacity-50';
/** Хоёрдогч үйлдэл: «Үнэн байна (N)». */
export const sheetSecondary =
  'flex h-14 items-center justify-center gap-2 whitespace-nowrap rounded-2xl border border-white/10 bg-pill px-4 text-[15px] font-semibold text-slate-100 tabular-nums active:bg-ink disabled:border-hot/30 disabled:bg-hot/10 disabled:text-hot';
export const sheetChip = 'rounded-md border border-white/[0.08] bg-pill px-2 py-0.5 text-xs font-medium text-slate-300';

export function SheetGrabber() {
  return <div className="mx-auto mb-3 h-1 w-9 rounded-full bg-white/20" aria-hidden />;
}

export function SheetClose({ onClose }: { onClose: () => void }) {
  return (
    <button
      type="button"
      onClick={onClose}
      aria-label="Хаах"
      className="-mr-1.5 -mt-1 grid h-11 w-11 shrink-0 place-items-center rounded-full text-slate-400 active:bg-white/10"
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M18 6 6 18" />
        <path d="m6 6 12 12" />
      </svg>
    </button>
  );
}

export type Tone = 'peak' | 'surge' | 'live' | 'idle';
export const TONE_TEXT: Record<Tone, string> = { peak: 'text-hot', surge: 'text-taxi', live: 'text-alert', idle: 'text-white' };
export const TONE_DOT: Record<Tone, string> = { peak: 'bg-hot', surge: 'bg-taxi', live: 'bg-alert', idle: 'bg-slate-500' };

export interface Metric {
  label: string;
  value: string;
  tone?: Tone;
}

/** 2–3 баганатай хэмжүүрийн мөр: Төлөв / Зай / Хүмүүс. Тоо тогтвортой өргөнтэй (tabular-nums). */
export function MetricRow({ items }: { items: Metric[] }) {
  return (
    <dl className="mt-4 grid auto-cols-fr grid-flow-col divide-x divide-white/[0.08] border-y border-white/[0.08] py-3">
      {items.map((m) => (
        <div key={m.label} className="min-w-0 px-3 first:pl-0 last:pr-0">
          <dt className="text-[11px] font-medium uppercase tracking-wider text-slate-400">{m.label}</dt>
          <dd className={`mt-0.5 truncate text-[17px] font-bold tabular-nums ${TONE_TEXT[m.tone ?? 'idle']}`}>{m.value}</dd>
        </div>
      ))}
    </dl>
  );
}
