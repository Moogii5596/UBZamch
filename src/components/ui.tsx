import type { InputHTMLAttributes, ReactNode } from 'react';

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
