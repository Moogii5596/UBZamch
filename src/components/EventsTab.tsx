import { useEffect, useState } from 'react';
import { Clock, Map as MapIcon, MapPin, Navigation, Users } from 'lucide-react';
import type { UBEvent } from '../types';
import { getEvents } from '../services/dataService';
import { eventCountdown, fmtClock, openDirections, useNow } from '../lib/util';
import { PageHeader } from './Brand';

interface Props {
  onShowOnMap: (event: UBEvent) => void;
}

export function EventsTab({ onShowOnMap }: Props) {
  const now = useNow(5000);
  const [events, setEvents] = useState<UBEvent[] | null>(null);

  // 30 секунд тутам дахин ачаалж, тарж дууссан эвентийг жагсаалтаас хасна.
  const bucket = Math.floor(now / 30_000);
  useEffect(() => {
    let alive = true;
    getEvents().then((list) => {
      if (alive) setEvents(list);
    });
    return () => {
      alive = false;
    };
  }, [bucket]);

  return (
    <div className="min-h-full">
      <PageHeader demo title="Эвент тарах цаг" subtitle="Үзэгчид гарах мөчид дуудлага огцом өснө" />
      <div className="space-y-3 p-4">
        {events === null && <p className="py-8 text-center text-slate-400">Ачаалж байна…</p>}
        {events?.length === 0 && (
          <p className="rounded-2xl bg-card p-6 text-center text-slate-300">
            Одоогоор удахгүй тарах эвент алга байна.
          </p>
        )}
        {events?.map((e) => {
          const c = eventCountdown(e.endsAt, now);
          return (
            <article
              key={e.id}
              className={`rounded-2xl border bg-card p-4 ${
                c.exiting ? 'border-hot' : c.soon ? 'border-taxi/70' : 'border-transparent'
              }`}
            >
              <p
                className={`text-[15px] font-extrabold ${
                  c.exiting ? 'text-hot' : c.soon ? 'text-taxi' : 'text-slate-300'
                }`}
              >
                {c.text}
              </p>
              <h2 className="mt-1 text-lg font-bold leading-snug text-white">{e.name}</h2>
              <dl className="mt-2 space-y-1 text-sm text-slate-300">
                <div className="flex items-center gap-2">
                  <MapPin size={16} className="shrink-0 text-slate-400" aria-hidden />
                  <dt className="sr-only">Газар</dt>
                  <dd>{e.venue}</dd>
                </div>
                <div className="flex items-center gap-4">
                  <span className="flex items-center gap-2">
                    <Users size={16} className="shrink-0 text-slate-400" aria-hidden />
                    <dt className="sr-only">Хүний тоо</dt>
                    <dd>~{e.crowd.toLocaleString('en-US')} хүн</dd>
                  </span>
                  <span className="flex items-center gap-2">
                    <Clock size={16} className="shrink-0 text-slate-400" aria-hidden />
                    <dt className="sr-only">Дуусах цаг</dt>
                    <dd>Дуусах: {fmtClock(e.endsAt)}</dd>
                  </span>
                </div>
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
            </article>
          );
        })}
        <p className="px-2 pt-1 text-center text-xs text-slate-500">
          Туршилтын хувилбар — эвентийн мэдээлэл жишээ өгөгдөл болно.
        </p>
      </div>
    </div>
  );
}
