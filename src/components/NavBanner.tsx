import { fmtTurnDistance, stepView, type RouteProgress } from '../../shared/route';

interface Props {
  /** null = зам тооцож байна / GPS-гүй. */
  progress: RouteProgress | null;
  /** Шулуун шугамын ойролцоолол — эргэлтийн заавар байхгүй. */
  approx: boolean;
  destName: string;
}

function Arrow({ arrow }: { arrow: number | 'roundabout' | 'arrive' }) {
  const common = { viewBox: '0 0 24 24', width: 34, height: 34, fill: 'none', stroke: 'currentColor', strokeWidth: 2.4, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const;
  if (arrow === 'arrive') {
    return (
      <svg {...common}>
        <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" />
        <circle cx="12" cy="10" r="2.3" />
      </svg>
    );
  }
  if (arrow === 'roundabout') {
    return (
      <svg {...common}>
        <path d="M12 22v-5" />
        <circle cx="12" cy="12" r="5" />
        <path d="M16 8l4-4" />
        <path d="M15.5 4H20v4.5" />
      </svg>
    );
  }
  if (arrow === 180) {
    return (
      <svg {...common}>
        <path d="M17 21V9a5 5 0 0 0-10 0v6" />
        <path d="M3 11l4 4 4-4" />
      </svg>
    );
  }
  if (arrow === 0) {
    return (
      <svg {...common}>
        <path d="M12 21V4" />
        <path d="M6 10l6-6 6 6" />
      </svg>
    );
  }
  // Зүүн / баруун эргэлт: баруун эргэлтийн сумыг толин тусгалаар эргүүлнэ; хазайлт, огцом эргэлтэд үзүүрийг налуулна.
  const left = arrow < 0;
  const tilt = Math.abs(arrow) === 45 ? -40 : Math.abs(arrow) === 135 ? 40 : 0;
  return (
    <svg {...common} style={{ transform: left ? 'scaleX(-1)' : undefined }}>
      <g transform={`rotate(${tilt} 12 12)`}>
        <path d="M7 21v-8a3 3 0 0 1 3-3h9" />
        <path d="M14.5 5.5L19 10l-4.5 4.5" />
      </g>
    </svg>
  );
}

/** Дээд талын заавар: дараагийн эргэлт, түүн хүртэлх зай, орох гудамж — Google Maps-ийн чиглүүлэг шиг. */
export function NavBanner({ progress, approx, destName }: Props) {
  const step = progress?.next ?? null;
  const view = step ? stepView(step) : null;
  return (
    <div className="pointer-events-auto mx-3 mt-2 flex min-h-[68px] items-center gap-3 rounded-2xl bg-[#1d4ed8] px-3.5 py-2.5 text-white shadow-[0_4px_14px_rgba(0,0,0,0.5)]" role="status" aria-live="polite">
      {view && progress ? (
        <>
          <span className="grid h-12 w-12 shrink-0 place-items-center">
            <Arrow arrow={view.arrow} />
          </span>
          <span className="min-w-0">
            <span className="block text-[22px] font-extrabold leading-none tabular-nums">{fmtTurnDistance(progress.nextInKm)}</span>
            <span className="mt-1 block truncate text-[15px] font-semibold leading-tight text-white/95">
              {view.text}
              {step!.type === 'arrive' ? ` — ${destName}` : step!.name ? ` — ${step!.name}` : ''}
            </span>
          </span>
        </>
      ) : (
        <span className="text-[15px] font-semibold leading-snug">
          {progress && approx
            ? `Замын заавар авч чадсангүй — ${destName} рүү шулуун чиглэлийг харууллаа`
            : `${destName} рүү зам тооцож байна…`}
        </span>
      )}
    </div>
  );
}
