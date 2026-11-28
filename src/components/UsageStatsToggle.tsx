import { setUsageStats, useUsageStats } from '../lib/usageStats';
import { TERMS_PATH, TERMS_TITLE } from '../../shared/terms';

/**
 * «Хэрэглээний статистик илгээх» (анхдагч: асаалттай). Унтраавал товчны бүртгэл ба ерөнхий бүс илгээгдэхгүй;
 * «хэдэн жолооч ашиглаж байна» гэсэн өдөр тутмын тоо хэвээр тоологдоно.
 */
export function UsageStatsToggle() {
  const on = useUsageStats();
  return (
    <section aria-label="Тохиргоо" className="rounded-2xl bg-card p-4">
      <h2 className="text-base font-bold text-white">Тохиргоо</h2>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        onClick={() => setUsageStats(!on)}
        className="mt-2 flex min-h-14 w-full items-center gap-3 text-left"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold text-white">Хэрэглээний статистик илгээх</span>
          <span className="mt-0.5 block text-[13px] leading-snug text-slate-400">
            Аль товч дарсан, ерөнхий бүс (жишээ нь «Сансар»). Унтраасан ч апп хэвийн ажиллана.
          </span>
        </span>
        <span className={`relative h-8 w-14 shrink-0 rounded-full transition-colors ${on ? 'bg-hot' : 'bg-slate-600'}`} aria-hidden>
          <span className={`absolute top-1 h-6 w-6 rounded-full bg-white transition-transform ${on ? 'translate-x-7' : 'translate-x-1'}`} />
        </span>
      </button>
      <a href={TERMS_PATH} className="mt-1 inline-flex min-h-11 items-center text-[14px] font-semibold text-slate-300 underline underline-offset-2">
        {TERMS_TITLE}
      </a>
    </section>
  );
}
