import { useEffect, useState } from 'react';
import { Clock, ExternalLink, Map as MapIcon, MapPin, Navigation, Users } from 'lucide-react';
import type { UBEvent } from '../types';
import { getEvents, isEventsLive } from '../services/dataService';
import { demandLevel, type DemandLevel } from '../../api/_seats';
import { eventCountdown, fmtClock, openDirections, useNow } from '../lib/util';

const DEMAND_TEXT: Record<DemandLevel, string> = { high: 'Эрэлт өндөр', medium: 'Эрэлт дунд', low: 'Эрэлт бага' };
const DEMAND_STYLE: Record<DemandLevel, string> = {
  high: 'bg-hot/15 text-hot',
  medium: 'bg-taxi/15 text-taxi',
  low: 'bg-slate-500/20 text-slate-300',
};

interface Props {
  onShowOnMap: (event: UBEvent) => void;
  /** Бодит (ticket.mn / админ) өгөгдөл харуулж байгаа эсэхийг дээш мэдэгдэнэ. */
  onLiveChange?: (live: boolean) => void;
}

function fmtDurationLabel(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (!h) return `${m} мин`;
  return m ? `${h} цаг ${m} мин` : `${h} цаг`;
}

const dayStart = (ms: number) => {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

const WEEKDAYS = ['Ням', 'Даваа', 'Мягмар', 'Лхагва', 'Пүрэв', 'Баасан', 'Бямба'];

function dayLabel(ms: number): string {
  const d = new Date(ms);
  return `${d.getMonth() + 1}-р сарын ${d.getDate()}, ${WEEKDAYS[d.getDay()]}`;
}

function EventCard({ e, now, showDate, onShowOnMap }: { e: UBEvent; now: number; showDate: boolean; onShowOnMap: (e: UBEvent) => void }) {
  const c = eventCountdown(e.endsAt, now);
  const started = e.startsAt !== undefined && e.startsAt <= now;
  return (
    <article
      className={`rounded-2xl border bg-card p-4 ${
        c.exiting ? 'border-hot' : c.soon ? 'border-taxi/70' : 'border-transparent'
      }`}
    >
      <p className={`text-[15px] font-extrabold ${c.exiting ? 'text-hot' : c.soon ? 'text-taxi' : 'text-slate-300'}`}>
        {c.text}
      </p>
      <h3 className="mt-1 text-lg font-bold leading-snug text-white">{e.name}</h3>

      <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
        <span className="flex items-center gap-1.5 rounded-full bg-ink/60 px-2.5 py-1 font-semibold tabular-nums text-slate-100">
          <Clock size={14} aria-hidden />
          {e.startsAt !== undefined ? `${fmtClock(e.startsAt)}–${fmtClock(e.endsAt)}` : `Тарах: ${fmtClock(e.endsAt)}`}
          {e.durationMin ? ` • ${fmtDurationLabel(e.durationMin)}` : ''}
        </span>
        {e.category && (
          <span className="rounded-full bg-taxi/10 px-2.5 py-1 text-xs font-semibold text-taxi">{e.category}</span>
        )}
        {started && !c.exiting && (
          <span className="rounded-full bg-hot/10 px-2.5 py-1 text-xs font-semibold text-hot">Үргэлжилж байна</span>
        )}
      </div>

      <dl className="mt-2 space-y-1 text-sm text-slate-300">
        {showDate && (
          <div className="flex items-center gap-2">
            <dt className="sr-only">Өдөр</dt>
            <dd className="font-semibold text-slate-200">{dayLabel(e.startsAt ?? e.endsAt)}</dd>
          </div>
        )}
        <div className="flex items-center gap-2">
          <MapPin size={16} className="shrink-0 text-slate-400" aria-hidden />
          <dt className="sr-only">Газар</dt>
          <dd>{e.venue}</dd>
        </div>
        {e.fillPct != null ? (
          <div className="flex items-center gap-2">
            <Users size={16} className="shrink-0 text-slate-400" aria-hidden />
            <dt className="sr-only">Дүүргэлт</dt>
            <dd className="flex flex-wrap items-center gap-2">
              <span>
                Дүүргэлт: ~{e.fillPct}%{e.crowd ? ` · ~${e.crowd.toLocaleString('en-US')} хүн` : ''}
              </span>
              <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${DEMAND_STYLE[demandLevel(e.fillPct, e.crowd)]}`}>
                {DEMAND_TEXT[demandLevel(e.fillPct, e.crowd)]}
              </span>
            </dd>
          </div>
        ) : (
          e.crowd !== null &&
          e.crowd > 0 && (
            <div className="flex items-center gap-2">
              <Users size={16} className="shrink-0 text-slate-400" aria-hidden />
              <dt className="sr-only">Хүний тоо</dt>
              <dd>~{e.crowd.toLocaleString('en-US')} хүн</dd>
            </div>
          )
        )}
      </dl>

      <div className="mt-3 grid grid-cols-[1fr_auto] gap-2">
        <button
          type="button"
          onClick={() => onShowOnMap(e)}
          className="flex min-h-12 items-center justify-center gap-2 rounded-xl border border-line bg-ink/50 px-3 text-[15px] font-bold text-white active:bg-ink"
        >
          <MapIcon size={19} aria-hidden /> Газрын зурагт харах
        </button>
        <button
          type="button"
          onClick={() => openDirections(e.lat, e.lng)}
          className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-taxi px-5 text-[15px] font-extrabold text-ink active:brightness-90"
        >
          <Navigation size={19} aria-hidden /> Очих
        </button>
      </div>

      {e.ticketUrl && (
        <a
          href={e.ticketUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-1 inline-flex min-h-11 items-center gap-1 text-xs font-semibold text-slate-400 underline-offset-2 hover:underline"
        >
          ticket.mn дээр харах <ExternalLink size={12} aria-hidden />
        </a>
      )}
    </article>
  );
}

export function EventsTab({ onShowOnMap, onLiveChange }: Props) {
  const now = useNow(5000);
  const [events, setEvents] = useState<UBEvent[] | null>(null);
  const [live, setLive] = useState(false);

  // 30 секунд тутам дахин ачаалж, тарж дууссан эвентийг жагсаалтаас хасна.
  const bucket = Math.floor(now / 30_000);
  useEffect(() => {
    let alive = true;
    getEvents().then((list) => {
      if (!alive) return;
      setEvents(list);
      setLive(isEventsLive());
    });
    return () => {
      alive = false;
    };
  }, [bucket]);

  useEffect(() => {
    onLiveChange?.(live);
  }, [live, onLiveChange]);

  const today = dayStart(now);
  const DAY = 86_400_000;
  // Өдрийг «тарах цаг»-аар бус эхлэх цагаар нь тодорхойлно; шөнө дундыг давж тарах эвент өнөөдөрт орно.
  const dayOf = (e: UBEvent) => dayStart(Math.min(e.startsAt ?? e.endsAt, e.endsAt));
  const groups = [
    { key: 'today', title: 'Өнөөдөр', list: (events ?? []).filter((e) => dayOf(e) <= today) },
    { key: 'tomorrow', title: 'Маргааш', list: (events ?? []).filter((e) => dayOf(e) === today + DAY) },
    { key: 'later', title: 'Удахгүй', list: (events ?? []).filter((e) => dayOf(e) > today + DAY) },
  ];

  return (
    <div className="space-y-5 p-4">
      {events === null && <p className="py-8 text-center text-slate-400">Ачаалж байна…</p>}
      {events?.length === 0 && (
        <p className="rounded-2xl bg-card p-6 text-center text-slate-300">Одоогоор удахгүй тарах эвент алга байна.</p>
      )}
      {events !== null &&
        events.length > 0 &&
        groups.map((g) =>
          g.key !== 'today' && g.list.length === 0 ? null : (
            <section key={g.key} aria-label={g.title} className="space-y-3">
              <h2 className="flex items-baseline gap-2 text-base font-bold text-white">
                {g.title}
                <span className="text-sm font-semibold text-slate-400">({g.list.length})</span>
              </h2>
              {g.list.length === 0 && (
                <p className="rounded-2xl bg-card p-4 text-sm text-slate-300">Өнөөдөр тарах эвент алга.</p>
              )}
              {g.list.map((e) => (
                <EventCard key={e.id} e={e} now={now} showDate={g.key === 'later'} onShowOnMap={onShowOnMap} />
              ))}
            </section>
          ),
        )}
      <p className="px-2 pt-1 text-center text-xs text-slate-500">
        {live
          ? 'Эх сурвалж: ticket.mn болон админы оруулсан эвент. Тарах цаг нь тооцоолол — бодит байдлаас зөрж болно.'
          : 'Туршилтын хувилбар — эвентийн мэдээлэл жишээ өгөгдөл болно.'}
      </p>
    </div>
  );
}
