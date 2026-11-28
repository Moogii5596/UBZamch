import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BEHAVIOR_RANGES,
  agoText,
  barWidth,
  buildFeed,
  filterLabel,
  fmtSessionDuration,
  fmtSessionShort,
  pct,
  rangeDays,
  tabLabel,
  testerName,
  type BehaviorRangeKey,
  type BehaviorStats,
} from '../../shared/betaEvents';
import { adminBehaviorStats } from '../services/social';
import { ChevronUp, Navigation } from './Icons';
import { Notice, cardCls } from './ui';

function Kpi({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return (
    <div className="rounded-2xl bg-card p-3">
      <p className="text-xs font-semibold text-slate-400">{label}</p>
      <p className="mt-0.5 whitespace-nowrap text-xl font-extrabold tabular-nums text-white">{value}</p>
      {sub && <p className="mt-0.5 truncate text-xs tabular-nums text-slate-400">{sub}</p>}
    </div>
  );
}

/** Эрэмбэлсэн нэг мөр: нэр · багана · тоо. `split` өгвөл баганын тод хэсэг нь «Очих» дарсан хувь. */
function Bar({ label, value, max, sub, split }: { label: string; value: number; max: number; sub?: string; split?: number }) {
  return (
    <li className="grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-2 text-sm">
      <span className="truncate font-semibold text-slate-200" title={label}>
        {label}
      </span>
      <span className="h-2.5 overflow-hidden rounded-full bg-ink/70" aria-hidden>
        <span className="relative block h-full rounded-full bg-slate-500" style={{ width: `${barWidth(value, max)}%` }}>
          {split !== undefined && split > 0 && <span className="absolute inset-y-0 left-0 rounded-full bg-hot" style={{ width: `${Math.min(100, pct(split, value))}%` }} />}
        </span>
      </span>
      <span className="text-right text-xs tabular-nums text-slate-300">
        <span className="text-sm font-bold text-white">{value}</span>
        {sub ? ` ${sub}` : ''}
      </span>
    </li>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className={cardCls} aria-label={title}>
      <h3 className="text-sm font-bold text-white">{title}</h3>
      {hint && <p className="mt-0.5 text-xs text-slate-400">{hint}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

const EMPTY = <p className="text-sm text-slate-400">Энэ хугацаанд бүртгэл алга.</p>;

/**
 * /admin → «Зан төлөв»: хаалттай туршилтын 5–10 жолооч аппыг бодитоор хэрхэн ашиглаж байгааг харуулна —
 * хэн байнга ордог, аль шүүлтүүр / цэг хэрэгтэй, «Очих» хүртэл хэд нь хүрдэг.
 */
export function AdminBehavior({ pin }: { pin: string }) {
  const [range, setRange] = useState<BehaviorRangeKey>('week');
  const [stats, setStats] = useState<BehaviorStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [feedOpen, setFeedOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setStats(await adminBehaviorStats(pin, rangeDays(range)));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ачаалж чадсангүй.');
    }
    setNow(Date.now());
    setLoading(false);
  }, [pin, range]);

  useEffect(() => {
    void load();
  }, [load]);

  const feed = useMemo(() => (stats ? buildFeed(stats.recent_feed, now) : []), [stats, now]);

  const rangeToggle = (
    <div className="flex items-center gap-2">
      <div className="flex gap-1.5" role="tablist" aria-label="Хугацаа">
        {BEHAVIOR_RANGES.map((r) => (
          <button
            key={r.key}
            type="button"
            role="tab"
            aria-selected={range === r.key}
            onClick={() => setRange(r.key)}
            className={`h-9 rounded-full border px-3.5 text-[13px] font-semibold ${range === r.key ? 'border-paper bg-paper text-ink' : 'border-white/[0.08] bg-pill text-slate-200'}`}
          >
            {r.label}
          </button>
        ))}
      </div>
      {loading && <span className="text-xs text-slate-400">Ачаалж байна…</span>}
    </div>
  );

  if (!stats) {
    return (
      <div className="space-y-4">
        {rangeToggle}
        {error && <Notice tone="warn">{error}</Notice>}
      </div>
    );
  }

  const s = stats.summary;
  const tabs = Object.entries(stats.tab_usage).sort((a, b) => b[1] - a[1]);
  const maxTab = Math.max(1, ...tabs.map(([, n]) => n));
  const maxFilter = Math.max(1, ...stats.top_filters.map((f) => f.clicks));
  const pins = stats.top_pins.slice(0, 10);
  const maxPin = Math.max(1, ...pins.map((p) => Math.max(p.opens, p.navigate_clicks)));
  const heatTotal = s.heatmap_on_count + s.heatmap_off_count;

  return (
    <div className="space-y-4">
      {rangeToggle}
      {error && <Notice tone="warn">{error}</Notice>}
      <p className="text-xs text-slate-400">Зөвхөн зөвшөөрсөн жолооч нарын үйлдэл. Координат, утасны дугаар, мөнгөн дүн бүртгэгдэхгүй · /admin тоологдохгүй.</p>

      <div className="grid grid-cols-2 gap-2">
        <Kpi label="Нийт оролт" value={s.total_sessions} sub={`${s.active_devices} туршигч`} />
        <Kpi label="Дундаж хугацаа" value={fmtSessionDuration(s.avg_session_sec)} />
        <Kpi label="«Очих» дарсан" value={s.total_navigate_clicks} sub={`${s.total_pin_opens} пин нээснээс · ${s.pin_to_nav_rate_pct}%`} />
        <Kpi label="Мэдээлэл оруулалт" value={`${s.total_reports_opened} → ${s.total_reports_submitted}`} sub={`нээсэн → илгээсэн · ${pct(s.total_reports_submitted, s.total_reports_opened)}%`} />
      </div>

      <Section title="Туршигч тус бүрээр" hint="Олон өдөр орж, «Очих» дардаг нь апп дээр тулгуурладаг жолооч.">
        {stats.tester_scorecards.length === 0 ? (
          EMPTY
        ) : (
          <ul className="divide-y divide-white/[0.06]">
            {stats.tester_scorecards.map((t) => (
              <li key={t.device_suffix + (t.user_label ?? '')} className="py-2.5 first:pt-0 last:pb-0">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="min-w-0 truncate text-[15px] font-bold text-white">
                    {testerName(t)}
                    {t.user_label && <span className="ml-1.5 font-mono text-xs font-normal text-slate-500">#{t.device_suffix}</span>}
                  </p>
                  <span className="shrink-0 text-xs tabular-nums text-slate-400">{t.last_seen_at ? agoText(t.last_seen_at, now) : ''}</span>
                </div>
                <dl className="mt-1.5 grid grid-cols-4 gap-1.5 text-center">
                  {[
                    ['Өдөр', t.active_days],
                    ['Оролт', t.sessions],
                    ['Дундаж', fmtSessionShort(t.avg_session_sec)],
                    ['Очих', t.navigate_clicks],
                  ].map(([label, value]) => (
                    <div key={label} className="rounded-xl bg-ink/50 px-1 py-1.5">
                      <dd className="truncate text-sm font-extrabold tabular-nums text-white">{value}</dd>
                      <dt className="text-[11px] text-slate-400">{label}</dt>
                    </div>
                  ))}
                </dl>
                <p className="mt-1.5 text-xs tabular-nums text-slate-400">
                  Гол шүүлтүүр: <span className="font-semibold text-slate-200">{filterLabel(t.top_filter)}</span> · Пин {t.pin_opens} · Мэдээлэл {t.reports_submitted}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Хамгийн их ашиглагдсан хэсгүүд">
        <h4 className="text-[11px] font-medium uppercase tracking-wider text-slate-400">Таб</h4>
        {tabs.length === 0 ? EMPTY : <ul className="mt-1.5 space-y-1.5">{tabs.map(([id, n]) => <Bar key={id} label={tabLabel(id)} value={n} max={maxTab} />)}</ul>}

        <h4 className="mt-4 text-[11px] font-medium uppercase tracking-wider text-slate-400">Шүүлтүүр</h4>
        {stats.top_filters.length === 0 ? (
          EMPTY
        ) : (
          <ul className="mt-1.5 space-y-1.5">
            {stats.top_filters.map((f) => (
              <Bar key={f.filter_id} label={filterLabel(f.filter_id)} value={f.clicks} max={maxFilter} sub={`· ${f.unique_devices} хүн`} />
            ))}
          </ul>
        )}

        <h4 className="mt-4 flex items-center gap-2 text-[11px] font-medium uppercase tracking-wider text-slate-400">
          Топ 10 пин
          <span className="flex items-center gap-1 normal-case tracking-normal">
            <span className="h-2 w-2 rounded-full bg-slate-500" aria-hidden /> нээсэн
            <span className="ml-1 h-2 w-2 rounded-full bg-hot" aria-hidden /> Очих
          </span>
        </h4>
        {pins.length === 0 ? (
          EMPTY
        ) : (
          <ul className="mt-1.5 space-y-1.5">
            {pins.map((p) => (
              <Bar key={p.target_id} label={p.target_id} value={Math.max(p.opens, p.navigate_clicks)} max={maxPin} split={p.navigate_clicks} sub={`· Очих ${p.navigate_clicks}`} />
            ))}
          </ul>
        )}

        <h4 className="mt-4 text-[11px] font-medium uppercase tracking-wider text-slate-400">Нягтаршлын давхарга</h4>
        {heatTotal === 0 ? (
          <p className="mt-1.5 text-sm text-slate-400">Хэн ч асааж / унтраагаагүй (анхдагчаар асаалттай).</p>
        ) : (
          <>
            <div className="mt-1.5 flex h-2.5 overflow-hidden rounded-full bg-ink/70" aria-hidden>
              <span className="block h-full bg-taxi" style={{ width: `${pct(s.heatmap_on_count, heatTotal)}%` }} />
            </div>
            <p className="mt-1 text-xs tabular-nums text-slate-300">
              Асаасан {s.heatmap_on_count} ({pct(s.heatmap_on_count, heatTotal)}%) · Унтраасан {s.heatmap_off_count} ({pct(s.heatmap_off_count, heatTotal)}%)
            </p>
          </>
        )}
      </Section>

      <section className={cardCls} aria-label="Сүүлийн үйлдлийн урсгал">
        <button type="button" onClick={() => setFeedOpen((o) => !o)} aria-expanded={feedOpen} className="flex min-h-11 w-full items-center gap-2 text-left">
          <h3 className="flex-1 text-sm font-bold text-white">
            Сүүлийн үйлдлийн урсгал <span className="font-medium tabular-nums text-slate-400">({stats.recent_feed.length})</span>
          </h3>
          <ChevronUp size={18} className={`text-slate-400 transition-transform ${feedOpen ? '' : 'rotate-180'}`} />
        </button>
        {feedOpen &&
          (feed.length === 0 ? (
            EMPTY
          ) : (
            <ol className="mt-2 divide-y divide-white/[0.06]">
              {feed.map((l) => (
                <li key={l.key} className="flex items-baseline gap-2 py-2 text-sm">
                  <span className="shrink-0 font-mono text-xs text-slate-400">{l.who}</span>
                  <span className={`min-w-0 flex-1 ${l.navigated ? 'font-semibold text-hot' : 'text-slate-200'}`}>
                    {l.navigated && <Navigation size={13} className="mr-1 inline-block align-[-1px]" />}
                    {l.text}
                  </span>
                  <span className="shrink-0 text-xs tabular-nums text-slate-400">{l.ago}</span>
                </li>
              ))}
            </ol>
          ))}
      </section>
    </div>
  );
}
