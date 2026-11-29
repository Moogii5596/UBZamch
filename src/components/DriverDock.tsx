import { Navigation } from './Icons';
import { dockParts, type TopPick } from '../../shared/topPicks';
import { TONE_DOT, TONE_TEXT, type Tone } from './ui';

interface Props {
  /** «Одоо очих шилдэг 3»-ын №1 (нэг эрэмбэ — shared/topPicks.ts); байхгүй бол нэг мөрт төлөв. */
  pick: TopPick | null;
  /** Давалгаагүй үеийн тайван төлөв: «Оройн цэнгээний цаг». */
  calmTitle: string;
  /** Нягтаршлын тойм асаалттай үед: «Нягтаршил: Амралтын өдөр · Зах ба молл». */
  heatCaption: string | null;
  /** Картын биеийг дарахад: цэг рүү очиж, дэлгэрэнгүйг нээнэ. */
  onOpen: () => void;
  /** «Очих»: газрын зураг дээр зам зурж чиглүүлнэ. */
  onGo: () => void;
  /** Тайван мөрийг дарахад: тухайн цагийн зөвлөмж. */
  onCalm: () => void;
}

/**
 * Эрхий хурууны бүсийн самбар — доод цэсний яг дээр.
 * Идэвхтэй давалгаа: төлөвийн цэг · нэр · нэг мөр мэдээлэл · «Очих».
 * Давалгаагүй: газрын зураг эзлэхгүй нарийн нэг мөр.
 */
export function DriverDock({ pick, calmTitle, heatCaption, onOpen, onGo, onCalm }: Props) {
  if (!pick) {
    return (
      <button
        type="button"
        onClick={onCalm}
        aria-label={`Одоо: ${calmTitle}. Зөвлөмж харах`}
        className="glass hit-44 pointer-events-auto flex h-9 w-full items-center gap-2.5 rounded-xl px-3.5 text-left"
      >
        <span className="h-2 w-2 shrink-0 rounded-full bg-slate-500" aria-hidden />
        <span className="shrink-0 text-[13px] font-semibold text-slate-100">{calmTitle}</span>
        {heatCaption && <span className="ml-auto min-w-0 truncate text-[11px] text-slate-400">{heatCaption}</span>}
      </button>
    );
  }

  const c = pick.candidate;
  const tone: Tone = c.kind === 'signal' ? 'live' : c.confirmed || c.minutesToExit <= 0 ? 'peak' : 'surge';
  const parts = dockParts(pick);

  return (
    <div className="glass pointer-events-auto overflow-hidden rounded-2xl" role="region" aria-label="Одоогийн зөвлөмж">
      <div className="flex items-center gap-2 p-2 pl-3.5">
        <button type="button" onClick={onOpen} aria-label={`${parts.title} — газрын зураг дээр харах`} className="flex min-h-12 min-w-0 flex-1 items-center gap-3 text-left">
          {/* Жижиг лугшдаг цэг: ногоон / улаан — яг одоо, улбар шар — удахгүй. */}
          <span className="relative grid h-2.5 w-2.5 shrink-0 place-items-center" aria-hidden>
            <span className={`dock-pulse absolute inset-0 rounded-full ${TONE_DOT[tone]}`} />
            <span className={`relative h-2.5 w-2.5 rounded-full ${TONE_DOT[tone]}`} />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-[15px] font-bold leading-tight text-white">{parts.title}</span>
            <span className="mt-0.5 block truncate text-[13px] leading-tight tabular-nums text-slate-300">
              <span className={`font-semibold ${TONE_TEXT[tone]}`}>{parts.status}</span>
              {parts.details.map((d) => (
                <span key={d}> · {d}</span>
              ))}
            </span>
          </span>
        </button>
        <button
          type="button"
          onClick={onGo}
          aria-label={`${parts.title} руу очих замыг харуулах`}
          className="flex h-12 shrink-0 items-center gap-1.5 rounded-xl bg-paper pl-3.5 pr-4 text-[15px] font-bold text-ink active:brightness-90"
        >
          <Navigation size={17} strokeWidth={2} aria-hidden />
          Очих
        </button>
      </div>
      {heatCaption && <p className="truncate border-t border-white/[0.06] px-3.5 py-1 text-[11px] text-slate-400">{heatCaption}</p>}
    </div>
  );
}
