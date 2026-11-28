import type React from 'react';

export const BRAND_NAME = 'TaxiUrtuu';
export const BRAND_SLOGAN = 'Жолооч бүрийн амьд радар';

/**
 * Брэндийн тэмдэг: радарын лугшилт дотор сүлжсэн налуу «T» ба «U» — T-ийн гол нь U-ийн зүүн мөр болно.
 * Царцсан цагаан (#F4F5F7) + дулаан шар (#F59E0B). public/icon.svg-тэй ижил зураг.
 */
export function BrandMark({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} fill="none" strokeLinecap="round" strokeLinejoin="round" className={className} role="img" aria-label={BRAND_NAME}>
      <circle cx="24" cy="24" r="21.5" stroke="#F59E0B" strokeOpacity="0.28" strokeWidth="1.5" />
      <path d="M24 8.5a15.5 15.5 0 0 1 15.5 15.5" stroke="#F59E0B" strokeOpacity="0.7" strokeWidth="1.5" />
      <g transform="translate(5.5 0) skewX(-10)" strokeWidth="3">
        <path d="M12.5 16.5h15" stroke="#F4F5F7" />
        <path d="M20 16.5V27" stroke="#F4F5F7" />
        <path d="M20 27a6.25 6.25 0 0 0 12.5 0v-6" stroke="#F59E0B" />
      </g>
    </svg>
  );
}

/** Налуу, нарийн бичвэрэн тэмдэг: «Taxi» цагаан + «Urtuu» шар. */
export function Wordmark({ className = 'text-[17px]' }: { className?: string }) {
  return (
    <span className={`font-semibold italic tracking-tight text-paper ${className}`}>
      Taxi<span className="text-taxi">Urtuu</span>
    </span>
  );
}

const badgeCls = 'flex items-center gap-1.5 rounded-full border border-white/10 bg-pill px-2 py-0.5 text-[11px] font-semibold text-slate-200';

export function DemoBadge({ onClick }: { onClick?: () => void }) {
  const badge = (
    <span className={badgeCls} title="Жишээ өгөгдөл — бодит эх сурвалж холбогдоогүй">
      <span className="h-1.5 w-1.5 rounded-full bg-taxi" aria-hidden />
      Демо дата
    </span>
  );
  if (!onClick) return badge;
  return (
    <button type="button" onClick={onClick} className="pointer-events-auto -my-3 flex min-h-12 items-center" aria-label="Демо дата — шалтгааныг харах">
      {badge}
    </button>
  );
}

export function LiveBadge({ label = 'Шууд' }: { label?: string }) {
  return (
    <span className={badgeCls} title="Жолооч нарын мэдээлэл шууд шинэчлэгдэж байна">
      <span className="h-1.5 w-1.5 rounded-full bg-hot" aria-hidden />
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
  /** Баруун талд, шууд / демо badge-ийн өмнө харагдах зүйл. Байвал уриа үг нуугдана. */
  right?: React.ReactNode;
  /** Өгвөл «Демо дата» badge товч болж, яагаад демо байгааг харуулна. */
  onDemoClick?: () => void;
  demo?: boolean;
  live?: boolean;
  liveLabel?: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className="flex items-center gap-2">
        <BrandMark size={compact ? 24 : 30} />
        <Wordmark className={compact ? 'text-xl' : 'text-2xl'} />
      </span>
      {!right && !compact && <span className="text-xs font-medium text-slate-400">{BRAND_SLOGAN}</span>}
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
    <header className="pt-safe sticky top-0 z-10 border-b border-white/[0.08] bg-ink/95 backdrop-blur">
      <div className="px-4 pb-3 pt-3">
        <Brand compact demo={demo} live={live} liveLabel={liveLabel} />
        <h1 className="mt-2 text-xl font-bold text-white">{title}</h1>
        <p className="text-sm text-slate-400">{subtitle}</p>
      </div>
    </header>
  );
}
