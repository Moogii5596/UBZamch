import { useCallback, useEffect, useState } from 'react';
import type { OnlineZone } from '../../shared/zoneHistory';
import { HISTORY_DAYS, HISTORY_PERIODS, fmtHour, hourStrip, peakSummary, zoneBars, type HistoryDays, type HistoryPeriod, type ZoneHistory } from '../../shared/zoneHistory';
import { adminZoneHistory } from '../services/social';
import { AdminZoneMap } from './AdminZoneMap';
import { Notice, cardCls } from './ui';

const pill = (active: boolean) =>
  `h-10 shrink-0 whitespace-nowrap rounded-full border px-3 text-xs font-bold ${
    active ? 'border-taxi bg-taxi text-ink' : 'border-line bg-ink/50 text-slate-200 active:bg-ink'
  }`;

const LEVEL = ['bg-ink/70', 'bg-taxi/25', 'bg-taxi/50', 'bg-taxi/75', 'bg-taxi'] as const;

/** «📍 Бүсийн түүх ба тархалт»: одоо онлайн бүсээр + сонгосон хугацаа / цагийн үеийн бүсийн эрэмбэ, цагийн зурвас. */
export function AdminZoneHistory({ pin, onlineByZone }: { pin: string; onlineByZone: OnlineZone[] }) {
  const [days, setDays] = useState<HistoryDays>(1);
  const [period, setPeriod] = useState<HistoryPeriod>('all');
  const [onlyLoggedIn, setOnlyLoggedIn] = useState(false);
  const [data, setData] = useState<ZoneHistory | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await adminZoneHistory(pin, days, period, onlyLoggedIn));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Алдаа гарлаа');
    }
    setLoading(false);
  }, [pin, days, period, onlyLoggedIn]);

  // Шүүлтүүр солигдоход, мөн минут тутам (таб харагдаж байх үед) шинэчилнэ.
  useEffect(() => {
    void load();
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, 60_000);
    return () => window.clearInterval(id);
  }, [load]);

  const bars = data ? zoneBars(data.zones) : [];
  const cells = data ? hourStrip(data.hourly_totals, period) : [];
  const summary = peakSummary(cells);

  return (
    <section className="space-y-3" aria-label="Бүсийн түүх ба тархалт">
      <h3 className="text-base font-bold text-white">📍 Бүсийн түүх ба тархалт</h3>
      <p className="text-xs text-slate-400">Зөвхөн ерөнхий бүс — яг байршил (GPS координат) хэзээ ч хадгалагдахгүй.</p>

      <div className={cardCls}>
        <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-400">Одоо онлайн бүсээр</h4>
        {onlineByZone.length === 0 ? (
          <p className="mt-1.5 text-sm text-slate-400">Одоогоор GPS-тэй онлайн хэрэглэгч алга.</p>
        ) : (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {onlineByZone.map((z) => (
              <span key={z.zone_id} className="rounded-full border border-hot/40 bg-hot/10 px-2.5 py-1 text-xs font-bold text-hot">
                {z.zone_label} · {z.count}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="space-y-2">
        <div className="no-scrollbar flex gap-1.5 overflow-x-auto" role="tablist" aria-label="Хугацаа">
          {HISTORY_DAYS.map((d) => (
            <button key={d.key} type="button" role="tab" aria-selected={days === d.key} className={pill(days === d.key)} onClick={() => setDays(d.key)}>
              {d.label}
            </button>
          ))}
          <button type="button" aria-pressed={onlyLoggedIn} className={pill(onlyLoggedIn)} onClick={() => setOnlyLoggedIn((v) => !v)}>
            {onlyLoggedIn ? '✓ ' : ''}Зөвхөн нэвтэрсэн
          </button>
        </div>
        <div className="no-scrollbar flex gap-1.5 overflow-x-auto" role="tablist" aria-label="Цагийн үе">
          {HISTORY_PERIODS.map((p) => (
            <button key={p.key} type="button" role="tab" aria-selected={period === p.key} className={pill(period === p.key)} onClick={() => setPeriod(p.key)}>
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {error && <Notice tone="warn">{error}</Notice>}
      {!data && !error && <p className="text-sm text-slate-400">Ачаалж байна…</p>}

      {data && (
        <div className={`space-y-3 ${loading ? 'opacity-70' : ''}`}>
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-2xl bg-card p-3">
              <p className="text-xs font-semibold text-slate-400">Давхардаагүй жолооч</p>
              <p className="text-2xl font-extrabold tabular-nums text-white">{data.total_unique_devices}</p>
            </div>
            <div className="rounded-2xl bg-card p-3">
              <p className="text-xs font-semibold text-slate-400">Нийт ping</p>
              <p className="text-2xl font-extrabold tabular-nums text-white">{data.total_pings}</p>
            </div>
          </div>

          <div className={cardCls}>
            <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-400">Цагийн идэвх (УБ-ын цаг)</h4>
            <div className="mt-2 grid gap-1" style={{ gridTemplateColumns: `repeat(${Math.min(cells.length, 12)}, minmax(0, 1fr))` }}>
              {cells.map((c) => (
                <div
                  key={c.hour}
                  title={`${fmtHour(c.hour)} · ${c.unique_devices} жолооч${c.top_zone_label ? ` · ${c.top_zone_label}` : ''}`}
                  className={`rounded-lg px-0.5 py-1.5 text-center ${LEVEL[c.level]} ${c.isPeak ? 'ring-2 ring-white' : ''}`}
                >
                  <p className={`text-[11px] font-bold tabular-nums ${c.level >= 3 ? 'text-ink' : 'text-slate-200'}`}>{c.label}</p>
                  <p className={`text-[11px] tabular-nums ${c.level >= 3 ? 'text-ink' : 'text-slate-400'}`}>{c.unique_devices}</p>
                </div>
              ))}
            </div>
            <p className="mt-2 text-xs text-slate-300">{summary ?? 'Энэ хугацаанд бүртгэл алга.'}</p>
          </div>

          <AdminZoneMap zones={data.zones} onlineByZone={onlineByZone} />

          <div className="space-y-1.5">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-400">Бүсийн эрэмбэ</h4>
            {bars.length === 0 && <p className="text-sm text-slate-400">Энэ шүүлтүүрт таарах бүртгэл алга. GPS зөвшөөрсөн жолооч нар орж ирэхэд дүүрнэ.</p>}
            {bars.map((z) => (
              <article key={z.zone_id} className="rounded-2xl bg-card px-3 py-2.5">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="min-w-0 truncate text-sm font-bold text-white">
                    <span className="mr-1.5 tabular-nums text-slate-500">{z.rank}.</span>
                    {z.zone_label}
                  </p>
                  <span className="shrink-0 text-lg font-extrabold tabular-nums text-white">{z.unique_devices}</span>
                </div>
                <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-ink/70" aria-hidden>
                  <div className="flex h-full overflow-hidden rounded-full" style={{ width: `${z.widthPct}%` }}>
                    <div className="bg-hot" style={{ width: `${z.loggedInPct}%` }} />
                    <div className="flex-1 bg-slate-500" />
                  </div>
                </div>
                <p className="mt-1.5 flex flex-wrap gap-x-3 text-xs">
                  <span className="font-semibold text-hot">Нэвтэрсэн {z.logged_in_devices}</span>
                  <span className="font-semibold text-slate-300">Зочин {z.guest_devices}</span>
                  <span className="text-slate-400">{z.total_pings} ping</span>
                  {z.peakText && <span className="text-taxi">{z.peakText}</span>}
                </p>
              </article>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
