import { useCallback, useEffect, useState } from 'react';
import { PRESENCE_TABS, PRESENCE_TAB_LABEL, isOnline, percent, seenAgo, type UserStats } from '../../shared/presence';
import { adminUserStats } from '../services/social';
import { AdminDailyActive } from './AdminDailyActive';
import { AdminZoneHistory } from './AdminZoneHistory';
import { Notice, cardCls } from './ui';

const REFRESH_MS = 15_000;

function Stat({ label, value, sub, tone = 'calm' }: { label: string; value: number | string; sub?: string; tone?: 'calm' | 'hot' }) {
  return (
    <div className={`rounded-2xl p-3 ${tone === 'hot' ? 'border border-hot/40 bg-hot/10' : 'bg-card'}`}>
      <p className="text-xs font-semibold text-slate-400">{label}</p>
      <p className={`mt-0.5 text-3xl font-extrabold tabular-nums ${tone === 'hot' ? 'text-hot' : 'text-white'}`}>{value}</p>
      {sub && <p className="mt-0.5 text-xs text-slate-400">{sub}</p>}
    </div>
  );
}

/** Нэвтэрсэн / зочин гэсэн хоёр хэсэгтэй мөр. */
function Split({ title, total, loggedIn, guest }: { title: string; total: number; loggedIn: number; guest: number }) {
  const p = percent(loggedIn, total);
  return (
    <div className={cardCls}>
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-sm font-bold text-white">{title}</h3>
        <span className="text-2xl font-extrabold tabular-nums text-white">{total}</span>
      </div>
      <div className="mt-2 flex h-2.5 overflow-hidden rounded-full bg-ink/70" aria-hidden>
        <div className="bg-hot" style={{ width: `${p}%` }} />
        <div className="bg-slate-500" style={{ width: `${total > 0 ? 100 - p : 0}%` }} />
      </div>
      <p className="mt-1.5 flex justify-between text-xs font-semibold">
        <span className="text-hot">Нэвтэрсэн: {loggedIn}</span>
        <span className="text-slate-300">Зочин: {guest}</span>
      </p>
    </div>
  );
}

/** /admin → Хэрэглэгчид: яг одоо онлайн, нэвтэрсэн / зочин, өдөр / 7 хоногийн идэвх, аль дэлгэц дээр байгаа. */
export function AdminUsers({ pin }: { pin: string }) {
  const [stats, setStats] = useState<UserStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(async () => {
    try {
      setStats(await adminUserStats(pin));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Алдаа гарлаа');
    }
    setNow(Date.now());
  }, [pin]);

  // 15 секунд тутам шинэчилнэ — зөвхөн энэ таб харагдаж байх үед.
  useEffect(() => {
    void load();
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, REFRESH_MS);
    return () => window.clearInterval(id);
  }, [load]);

  if (!stats) return error ? <Notice tone="warn">{error}</Notice> : <p className="text-sm text-slate-400">Ачаалж байна…</p>;

  const maxTab = Math.max(1, ...PRESENCE_TABS.map((t) => stats.online_by_tab[t] ?? 0));

  return (
    <div className="space-y-4">
      {error && <Notice tone="warn">{error}</Notice>}
      <p className="text-xs text-slate-400">
        15 секунд тутам шинэчлэгдэнэ · Онлайн = сүүлийн 3 минутад идэвхтэй · /admin-ий зочлолт тоологдохгүй
      </p>

      <div className="grid grid-cols-2 gap-2">
        <Stat tone="hot" label="Яг одоо онлайн" value={stats.online_total} sub={`Нэвтэрсэн ${stats.online_logged_in} · Зочин ${stats.online_guest}`} />
        <Stat label="Сүүлийн 15 минут" value={stats.active_15m_total} />
        <Stat label="Нийт төхөөрөмж" value={stats.total_known_devices} />
        <Stat label="Бүртгэлтэй хэрэглэгч" value={stats.total_registered_users ?? '—'} />
      </div>

      <Split title="Өнөөдөр (УБ-ын цагаар)" total={stats.today_total} loggedIn={stats.today_logged_in} guest={stats.today_guest} />
      <Split title="Сүүлийн 7 хоног" total={stats.week_total} loggedIn={stats.week_logged_in} guest={stats.week_guest} />

      <section className={cardCls} aria-label="Онлайн хэрэглэгчид аль дэлгэц дээр байна">
        <h3 className="text-sm font-bold text-white">Одоо аль дэлгэц дээр</h3>
        <ul className="mt-2 space-y-1.5">
          {PRESENCE_TABS.map((t) => {
            const n = stats.online_by_tab[t] ?? 0;
            return (
              <li key={t} className="grid grid-cols-[6.5rem_1fr_2rem] items-center gap-2 text-sm">
                <span className="font-semibold text-slate-200">{PRESENCE_TAB_LABEL[t]}</span>
                <span className="h-2.5 overflow-hidden rounded-full bg-ink/70" aria-hidden>
                  <span className="block h-full rounded-full bg-taxi" style={{ width: `${(n / maxTab) * 100}%` }} />
                </span>
                <span className="text-right font-bold tabular-nums text-white">{n}</span>
              </li>
            );
          })}
        </ul>
        <div className="mt-3 grid grid-cols-4 gap-1.5 text-center text-xs">
          {[
            ['GPS', stats.online_with_gps],
            ['PWA', stats.online_pwa],
            ['Утас', stats.online_mobile],
            ['Компьютер', stats.online_desktop],
          ].map(([label, n]) => (
            <div key={label} className="rounded-xl bg-ink/50 px-1 py-2">
              <p className="text-base font-extrabold tabular-nums text-white">{n}</p>
              <p className="text-slate-400">{label}</p>
            </div>
          ))}
        </div>
      </section>

      <AdminDailyActive pin={pin} />

      <AdminZoneHistory pin={pin} onlineByZone={stats.online_by_zone ?? []} />

      <section className="space-y-1.5" aria-label="Сүүлийн 24 цагийн төхөөрөмжүүд">
        <h3 className="text-sm font-bold text-white">Сүүлийн 24 цаг ({stats.recent_sessions.length})</h3>
        {stats.recent_sessions.length === 0 && <p className="text-sm text-slate-400">Одоогоор хэн ч ороогүй.</p>}
        {stats.recent_sessions.map((s, i) => {
          const online = isOnline(s.last_seen_at, now);
          return (
            <article key={`${s.device}-${i}`} className="flex items-center gap-3 rounded-2xl bg-card px-3 py-2.5">
              <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${online ? 'bg-hot' : 'bg-slate-600'}`} title={online ? 'Онлайн' : 'Офлайн'} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-white">
                  {s.is_logged_in ? (s.user_label ?? 'Нэвтэрсэн') : 'Зочин'} <span className="font-mono text-xs font-normal text-slate-500">{s.device}</span>
                </p>
                <p className="truncate text-xs text-slate-400">
                  {PRESENCE_TAB_LABEL[s.current_tab] ?? s.current_tab} · {s.device_type === 'desktop' ? 'Компьютер' : 'Утас'}
                  {s.is_pwa ? ' · PWA' : ''}
                  {s.has_gps ? ' · GPS' : ''} · {s.session_pings} ping
                </p>
                {s.last_zone_label && <p className="mt-0.5 truncate text-xs font-semibold text-sky-300">{s.last_zone_label}</p>}
              </div>
              <span className="shrink-0 text-xs tabular-nums text-slate-400">{seenAgo(s.last_seen_at, now)}</span>
            </article>
          );
        })}
      </section>
    </div>
  );
}
