import type React from 'react';
export function DemoBadge({ onClick }: { onClick?: () => void }) {
  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="pointer-events-auto -my-3 flex min-h-12 items-center"
        aria-label="Демо дата — шалтгааныг харах"
      >
        <span className="rounded-full border border-taxi/40 bg-taxi/10 px-2 py-0.5 text-[11px] font-semibold text-taxi">
          Демо дата ⓘ
        </span>
      </button>
    );
  }
  return (
    <span
      className="rounded-full border border-taxi/40 bg-taxi/10 px-2 py-0.5 text-[11px] font-semibold text-taxi"
      title="Жишээ өгөгдөл — бодит эх сурвалж холбогдоогүй"
    >
      Демо дата
    </span>
  );
}

export function LiveBadge({ label = '🟢 Шууд' }: { label?: string }) {
  return (
    <span
      className="rounded-full border border-hot/40 bg-hot/10 px-2 py-0.5 text-[11px] font-semibold text-hot"
      title="Жолооч нарын мэдээлэл шууд шинэчлэгдэж байна"
    >
      {label}
    </span>
  );
}

export function Brand({
  compact = false,
  demo = false,
  live = false,
  liveLabel,
  onDemoClick,
  right,
}: {
  compact?: boolean;
  /** Баруун талд, шууд / демо badge-ийн өмнө харагдах зүйл (цаг агаарын badge). Байвал уриа үг нуугдана. */
  right?: React.ReactNode;
  /** Өгвөл «Демо дата» badge товч болж, яагаад демо байгааг харуулна. */
  onDemoClick?: () => void;
  demo?: boolean;
  live?: boolean;
  liveLabel?: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className={`font-extrabold tracking-tight ${compact ? 'text-xl' : 'text-2xl'}`}>
        <span className="text-taxi">Taxi</span>
        <span className="text-white">Urtuu</span>
      </span>
      {!right && <span className="text-xs font-medium text-slate-400">Хий явахаар Өртөө рүү ор</span>}
      {(live || demo || right) && (
        <span className="ml-auto flex items-center gap-2 whitespace-nowrap">
          {right}
          {live ? <LiveBadge label={liveLabel} /> : demo ? <DemoBadge onClick={onDemoClick} /> : null}
        </span>
      )}
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  demo = false,
  live = false,
  liveLabel,
}: {
  title: string;
  subtitle: string;
  demo?: boolean;
  live?: boolean;
  liveLabel?: string;
}) {
  return (
    <header className="pt-safe sticky top-0 z-10 border-b border-line/60 bg-ink/95 backdrop-blur">
      <div className="px-4 pb-3 pt-3">
        <Brand compact demo={demo} live={live} liveLabel={liveLabel} />
        <h1 className="mt-2 text-xl font-bold text-white">{title}</h1>
        <p className="text-sm text-slate-400">{subtitle}</p>
      </div>
    </header>
  );
}
