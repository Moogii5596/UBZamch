import { Crosshair, ExternalLink, X } from './Icons';
import { fmtEta, routeSummary, type RouteInfo, type RouteProgress } from '../../shared/route';
import { fmtKm } from '../../shared/topBanner';

interface Props {
  name: string;
  /** null = тооцож байна, эсвэл GPS-гүй. */
  route: RouteInfo | null;
  /** Явцын тооцоо (үлдсэн зай, хугацаа) — GPS, зам хоёул байвал. */
  progress: RouteProgress | null;
  /** GPS байхгүй — зөвхөн очих цэг харагдана. */
  noGps: boolean;
  /** Газрын зураг машиныг дагаж байгаа эсэх. */
  following: boolean;
  /** Замыг бүтнээр нь харуулна (дагахыг түр зогсооно). */
  onShow: () => void;
  /** Машин руу буцаж төвлөрнө. */
  onRecenter: () => void;
  onStop: () => void;
  /** Нэмэлт: дуут чиглүүлэг хэрэгтэй бол гадаад апп. */
  externalUrl: string;
}

/** Апп доторх чиглэлийн доод самбар — үлдсэн зай / хугацаа, төвлөрөх, болих. */
export function RouteBar({ name, route, progress, noGps, following, onShow, onRecenter, onStop, externalUrl }: Props) {
  const line = progress && route
    ? `${route.approx ? 'Ойролцоогоор ' : ''}${fmtKm(progress.remainingKm)} · ~${fmtEta(progress.remainingMin)}`
    : route
      ? routeSummary(route)
      : noGps
        ? 'Байршил тогтоогдоогүй — очих цэгийг харууллаа'
        : 'Зам тооцож байна…';
  return (
    <div className="glass pointer-events-auto flex items-center gap-1.5 rounded-2xl p-2 pl-3.5" role="region" aria-label="Чиглэл">
      <button type="button" onClick={onShow} aria-label={`${name} — замыг бүтнээр харах`} className="flex min-h-12 min-w-0 flex-1 flex-col justify-center text-left">
        <span className="block truncate text-[17px] font-extrabold leading-tight tabular-nums text-white">{line}</span>
        <span className="mt-0.5 block truncate text-[13px] leading-tight text-slate-300">{name}</span>
      </button>
      {!following && !noGps && (
        <button
          type="button"
          onClick={onRecenter}
          aria-label="Машин руу төвлөрч, дагах"
          title="Төвлөрөх"
          className="grid h-12 w-11 shrink-0 place-items-center rounded-xl bg-[#1d4ed8] text-white active:brightness-90"
        >
          <Crosshair size={20} strokeWidth={2} aria-hidden />
        </button>
      )}
      <a
        href={externalUrl}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Google Maps-аар нээх"
        title="Google Maps-аар нээх"
        className="grid h-12 w-10 shrink-0 place-items-center rounded-xl text-slate-300 active:bg-ink"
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
