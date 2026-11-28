import { useState } from 'react';
import { ChevronUp, Navigation } from './Icons';
import { fmtKm } from '../../shared/topBanner';
import { pickReason, type TopPick } from '../../shared/topPicks';
import { TONE_TEXT } from './ui';

const OPEN_KEY = 'ubz.top3.open.v1';

function readOpen(): boolean {
  try {
    return localStorage.getItem(OPEN_KEY) === '1';
  } catch {
    return false;
  }
}

function writeOpen(open: boolean): void {
  try {
    localStorage.setItem(OPEN_KEY, open ? '1' : '0');
  } catch {
    /* хадгалах боломжгүй — зөвхөн энэ удаад */
  }
}

interface Props {
  picks: TopPick[];
  hasGps: boolean;
  /** Мөрийг дарахад: газрын зураг дээр харуулж, дэлгэрэнгүйг нээнэ. */
  onOpen: (pick: TopPick) => void;
  /** «Очих». */
  onGo: (pick: TopPick) => void;
}

/**
 * «Одоо очих шилдэг 3» — Радарын доод самбарын яг дээрх эвхэгддэг карт (эрхий хурууны бүс).
 * Эвхсэн үед нэг мөр: гарчиг + №1 газрын нэр. Нээлттэй/хаалттай төлөв энэ төхөөрөмжид хадгалагдана.
 */
export function TopPicksCard({ picks, hasGps, onOpen, onGo }: Props) {
  const [open, setOpen] = useState(readOpen);
  const toggle = () => {
    setOpen((v) => {
      writeOpen(!v);
      return !v;
    });
  };

  return (
    <section className="glass pointer-events-auto overflow-hidden rounded-2xl" aria-label="Одоо очих шилдэг 3">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className="flex min-h-12 w-full items-center gap-2 px-3.5 text-left"
      >
        <span className="shrink-0 text-[14px] font-bold text-white">Одоо очих шилдэг 3</span>
        {!open && picks[0] && <span className="min-w-0 truncate text-[13px] text-slate-400">· {picks[0].candidate.name}</span>}
        <ChevronUp size={18} strokeWidth={2} aria-hidden className={`ml-auto shrink-0 text-slate-300 transition-transform ${open ? '' : 'rotate-180'}`} />
      </button>

      {open && (
        <div className="border-t border-white/[0.06]">
          {!hasGps && <p className="px-3.5 pt-2 text-[12px] text-slate-400">Байршил асаагүй тул зайг тооцолгүй эрэмбэлэв.</p>}
          {picks.length === 0 ? (
            <p className="px-3.5 py-3 text-[13px] text-slate-300">Ойрын 60 минутад тод эрэлт алга.</p>
          ) : (
            <ol className="divide-y divide-white/[0.06]">
              {picks.map((p, i) => {
                const c = p.candidate;
                const now = c.minutesToExit <= 0;
                const heading = c.driversHeading ?? 0;
                const details = [p.distanceKm !== null ? fmtKm(p.distanceKm) : null, heading > 0 ? `${heading} жолооч явж байна` : null].filter(Boolean);
                return (
                  <li key={c.id} className="flex items-center gap-2 py-1.5 pl-3.5 pr-2">
                    <button type="button" onClick={() => onOpen(p)} className="flex min-h-12 min-w-0 flex-1 items-center gap-3 text-left">
                      <span className="w-4 shrink-0 text-center text-[13px] font-bold tabular-nums text-slate-400">{i + 1}</span>
                      <span className="min-w-0">
                        <span className="block truncate text-[15px] font-bold leading-tight text-white">{c.name}</span>
                        <span className={`mt-0.5 block text-[13px] font-semibold leading-snug tabular-nums ${TONE_TEXT[c.kind === 'signal' ? 'live' : now || c.confirmed ? 'peak' : 'surge']}`}>
                          {pickReason(c)}
                        </span>
                        {details.length > 0 && <span className="mt-0.5 block truncate text-[12px] leading-tight tabular-nums text-slate-400">{details.join(' · ')}</span>}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onGo(p)}
                      aria-label={`${c.name} руу очих`}
                      className="flex h-12 shrink-0 items-center gap-1.5 rounded-xl bg-paper pl-3 pr-3.5 text-[15px] font-bold text-ink active:brightness-90"
                    >
                      <Navigation size={17} strokeWidth={2} aria-hidden />
                      Очих
                    </button>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      )}
    </section>
  );
}
