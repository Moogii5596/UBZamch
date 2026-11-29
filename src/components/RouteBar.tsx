import { ExternalLink, Navigation, X } from './Icons';
import { routeSummary, type RouteInfo } from '../../shared/route';

interface Props {
  name: string;
  /** null = тооцож байна, эсвэл GPS-гүй. */
  route: RouteInfo | null;
  /** GPS байхгүй — зөвхөн очих цэг харагдана. */
  noGps: boolean;
  /** Замыг бүтнээр нь дахин харуулна. */
  onShow: () => void;
  onStop: () => void;
  /** Нэмэлт: дуут чиглүүлэг хэрэгтэй бол гадаад апп. */
  externalUrl: string;
}

/** Апп доторх чиглэлийн самбар — DriverDock-ийн оронд, доод цэсний яг дээр. */
export function RouteBar({ name, route, noGps, onShow, onStop, externalUrl }: Props) {
  const line = route ? routeSummary(route) : noGps ? 'Байршил тогтоогдоогүй — очих цэгийг харууллаа' : 'Зам тооцож байна…';
  return (
    <div className="glass pointer-events-auto flex items-center gap-1.5 rounded-2xl p-2 pl-3.5" role="region" aria-label="Чиглэл">
      <button type="button" onClick={onShow} aria-label={`${name} — замыг бүтнээр харах`} className="flex min-h-12 min-w-0 flex-1 items-center gap-3 text-left">
        <Navigation size={18} strokeWidth={2} className="shrink-0 text-[#60a5fa]" aria-hidden />
        <span className="min-w-0">
          <span className="block truncate text-[15px] font-bold leading-tight text-white">{name}</span>
          <span className="mt-0.5 block truncate text-[13px] leading-tight tabular-nums text-slate-300" aria-live="polite">
            {line}
          </span>
        </span>
      </button>
      <a
        href={externalUrl}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Google Maps-аар нээх"
        title="Google Maps-аар нээх"
        className="grid h-12 w-11 shrink-0 place-items-center rounded-xl text-slate-300 active:bg-ink"
      >
        <ExternalLink size={18} strokeWidth={1.75} aria-hidden />
      </a>
      <button
        type="button"
        onClick={onStop}
        className="flex h-12 shrink-0 items-center gap-1 rounded-xl bg-paper pl-3 pr-3.5 text-[15px] font-bold text-ink active:brightness-90"
      >
        <X size={17} strokeWidth={2} aria-hidden />
        Болих
      </button>
    </div>
  );
}
