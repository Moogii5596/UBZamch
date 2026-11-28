import { Check, Users } from './Icons';
import { headingText } from '../../shared/driverIntents';

/**
 * «N жолооч явж байна» — цэгийн картын нэг мөр (Үе шат 3). Сүлжээ алдсан бол сүүлийн тоо + жижиг
 * «шинэчлэгдээгүй» тэмдэг (алдааны цонх гаргахгүй).
 */
export function DriversHeading({ n, stale, confirmation = null }: { n: number; stale: boolean; confirmation?: string | null }) {
  const negative = confirmation?.startsWith('Хүн байхгүй') ?? false;
  return (
    <div className="mt-3 space-y-1">
      <p className="flex items-center gap-2 text-[14px] font-semibold tabular-nums text-slate-200">
        <Users size={16} strokeWidth={1.75} className="shrink-0 text-slate-400" aria-hidden />
        {headingText(n)}
        {stale && <span className="text-[12px] font-medium text-slate-500">· шинэчлэгдээгүй, дахин оролдоно</span>}
      </p>
      {confirmation && (
        <p className={`flex items-center gap-2 text-[14px] font-semibold tabular-nums ${negative ? 'text-alert' : 'text-hot'}`}>
          <Check size={16} strokeWidth={2} className="shrink-0" aria-hidden />
          {confirmation}
        </p>
      )}
    </div>
  );
}
