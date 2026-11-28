import { useCallback, useEffect, useState } from 'react';
import { RETENTION_LABEL, barPct, retentionStatus, shortDate, week1RetentionText, type DailyActiveStats, type RetentionStatus } from '../../shared/pilotStats';
import { adminDailyActive } from '../services/social';
import { Notice, cardCls } from './ui';

const STATUS_CLS: Record<RetentionStatus, string> = { new: 'text-sky-300', kept: 'text-hot', dropped: 'text-alert', quiet: 'text-taxi' };

/**
 * Туршилтын хяналт: өдөр бүр хэдэн төхөөрөмж орсон (шинэ / буцаж ирсэн), эхний долоо хоногийн дараа хэн үргэлжлүүлж
 * байгаа. Төхөөрөмжийг зөвхөн 4 тэмдэгтийн дагавраар (••ab12) харуулна.
 */
export function AdminDailyActive({ pin }: { pin: string }) {
  const [stats, setStats] = useState<DailyActiveStats | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setStats(await adminDailyActive(pin, 28));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Алдаа гарлаа');
    }
  }, [pin]);

  useEffect(() => {
    void load();
  }, [load]);

  if (error) return <Notice tone="warn">Өдөр тутмын идэвх: {error}</Notice>;
  if (!stats) return null;
  const retention = week1RetentionText(stats.summary);

  return (
    <section className="space-y-3" aria-label="Өдөр тутмын идэвхтэй төхөөрөмж">
      <h3 className="text-base font-bold text-white">Өдөр тутмын идэвхтэй төхөөрөмж (28 хоног)</h3>
      <div className="grid grid-cols-3 gap-2 text-center text-xs">
        {[
          ['Өнөөдөр', stats.summary.active_today],
          ['7 хоногт', stats.summary.active_7d],
          ['Нийт', stats.summary.devices_total],
        ].map(([label, n]) => (
          <div key={label} className="rounded-xl bg-card px-1 py-2">
            <p className="text-lg font-extrabold tabular-nums text-white">{n}</p>
            <p className="text-slate-400">{label}</p>
          </div>
        ))}
      </div>
      <p className={`${cardCls} text-sm font-semibold text-slate-200`}>{retention ?? 'Эхний 7 хоногийн хадгалалт: 7 хоног болсон төхөөрөмж хараахан алга.'}</p>

      <div className={cardCls}>
        <div className="flex h-24 items-end gap-[3px]" role="img" aria-label="Өдөр бүрийн идэвхтэй төхөөрөмж">
          {stats.days.map((d) => (
            <div key={d.ub_date} className="flex h-full flex-1 flex-col justify-end" title={`${shortDate(d.ub_date)}: ${d.active} (шинэ ${d.new})`}>
              <div className="w-full rounded-t bg-slate-500" style={{ height: `${barPct(d.returning, stats.days)}%` }} />
              <div className="w-full bg-hot" style={{ height: `${barPct(d.new, stats.days)}%` }} />
            </div>
          ))}
        </div>
        <div className="mt-1 flex justify-between text-[10px] tabular-nums text-slate-500">
          <span>{stats.days[0] ? shortDate(stats.days[0].ub_date) : ''}</span>
          <span>
            <span className="text-hot">■</span> шинэ · <span className="text-slate-400">■</span> буцаж ирсэн
          </span>
          <span>{shortDate(stats.today)}</span>
        </div>
      </div>

      <ul className="space-y-1.5">
        {stats.devices.map((d) => {
          const st = retentionStatus(d, stats.today);
          return (
            <li key={d.device + d.first_day} className="rounded-2xl bg-card px-3 py-2.5">
              <p className="flex items-baseline justify-between gap-2 text-sm font-bold text-white">
                <span className="truncate">
                  {d.label ?? 'Зочин'} <span className="font-mono text-xs font-normal text-slate-500">{d.device}</span>
                </span>
                <span className="shrink-0 text-xs tabular-nums text-slate-400">
                  {shortDate(d.first_day)} → {shortDate(d.last_day)}
                </span>
              </p>
              <p className="mt-0.5 text-xs tabular-nums text-slate-400">
                {d.active_days} өдөр идэвхтэй · сүүлийн 7 хоногт {d.active_last_7} өдөр{d.pwa ? ' · PWA' : ''}
              </p>
              <p className={`mt-0.5 text-xs font-semibold ${STATUS_CLS[st]}`}>{RETENTION_LABEL[st]}</p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
