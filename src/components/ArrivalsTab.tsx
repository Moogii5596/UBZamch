import { Lightbulb } from './Icons';
import { useEffect, useState } from 'react';
import { Navigation, Plane, TrainFront } from 'lucide-react';
import type { Flight, FlightStatus, Train } from '../types';
import { getFlights, getTrains } from '../services/dataService';
import { AIRPORT, VOKZAL, fmtClock, inTime, openDirections, useNow } from '../lib/util';

const STATUS: Record<FlightStatus, { label: string; cls: string }> = {
  landing: { label: 'Газардах дөхсөн', cls: 'bg-hot/15 text-hot' },
  ontime: { label: 'Хуваарийн дагуу', cls: 'bg-sky-500/15 text-sky-300' },
  delayed: { label: 'Хоцорсон', cls: 'bg-alert/15 text-alert' },
};

const WEEKDAYS = ['Ням', 'Даваа', 'Мягмар', 'Лхагва', 'Пүрэв', 'Баасан', 'Бямба'];

/** 24 цагаас хол ирэлтийг «Ням гараг · 6 хоногийн дараа» гэж, ойрыг нь цаг минутаар. */
function trainWhen(eta: number, now: number): string {
  const days = Math.floor((eta - now) / 86_400_000);
  if (days < 1) return inTime(eta, now);
  return `${WEEKDAYS[new Date(eta).getDay()]} гараг · ${days} хоногийн дараа`;
}

/** Хэсэг бүрийн өгөгдлийн эх сурвалж: бодит (ногоон цэг) эсвэл жишээ (шар цэг). */
function SourcePill({ live, label }: { live: boolean; label: string }) {
  return (
    <span className="ml-auto flex shrink-0 items-center gap-1.5 rounded-full border border-white/10 bg-pill px-2 py-0.5 text-[11px] font-semibold text-slate-200">
      <span className={`h-1.5 w-1.5 rounded-full ${live ? 'bg-hot' : 'bg-taxi'}`} aria-hidden />
      {label}
    </span>
  );
}

function NavButton({ label, pos }: { label: string; pos: [number, number] }) {
  return (
    <button
      type="button"
      onClick={() => openDirections(pos[0], pos[1], { name: label, category: 'hub' })}
      className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-taxi px-3 text-[15px] font-extrabold text-ink active:brightness-90"
    >
      <Navigation size={20} aria-hidden /> {label}
    </button>
  );
}

export function ArrivalsTab() {
  const now = useNow(10_000);
  const [flights, setFlights] = useState<Flight[]>([]);
  const [trains, setTrains] = useState<Train[]>([]);
  const [trainsLive, setTrainsLive] = useState(false);

  useEffect(() => {
    let alive = true;
    Promise.all([getFlights(), getTrains()]).then(([f, t]) => {
      if (!alive) return;
      setFlights(f);
      setTrains(t.trains);
      setTrainsLive(t.live);
    });
    return () => {
      alive = false;
    };
  }, []);

  return (
    <div>
      <div className="space-y-6 p-4">
        <section aria-labelledby="flights-h">
          <h2 id="flights-h" className="flex items-center gap-2 text-base font-bold text-white">
            <Plane size={20} className="shrink-0 text-taxi" aria-hidden /> Чингис хаан ОУНБ (UBN) — ирэх нислэг
            <SourcePill live={false} label="Жишээ" />
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            Зорчигчид газардсанаас хойш 30–45 минутын дараа гарч ирдэг.
          </p>
          <ul className="mt-3 space-y-2">
            {flights.map((f) => {
              const st = STATUS[f.status];
              return (
                <li key={f.id} className="rounded-2xl bg-card p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-base font-bold text-white">{f.from}</p>
                      <p className="text-sm text-slate-400">
                        {f.flightNo} · {f.airline}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-xl font-extrabold tabular-nums text-white">{fmtClock(f.eta)}</p>
                      <p className="text-xs text-slate-400">{inTime(f.eta, now)}</p>
                    </div>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${st.cls}`}>
                      {st.label}
                      {f.delayMin ? ` · +${f.delayMin} мин` : ''}
                    </span>
                  </div>
                  <p className="mt-2 flex gap-1.5 text-sm leading-relaxed text-slate-300">
                    <Lightbulb size={16} className="mt-0.5 shrink-0 text-slate-400" />
                    {f.tip}
                  </p>
                </li>
              );
            })}
          </ul>
          <div className="mt-3">
            <NavButton label="Нисэх буудал руу чиглэх" pos={AIRPORT} />
          </div>
        </section>

        <section aria-labelledby="trains-h">
          <h2 id="trains-h" className="flex items-center gap-2 text-base font-bold text-white">
            <TrainFront size={20} className="shrink-0 text-taxi" aria-hidden /> Улаанбаатар өртөө (Вокзал) — ирэх галт тэрэг
            <SourcePill live label={trainsLive ? 'УБТЗ' : 'УБТЗ · офлайн'} />
          </h2>
          <p className="mt-1 text-sm text-slate-400">Дотоодын галт тэрэг өдөр бүр, олон улсынх тодорхой гарагт ирнэ. Хоцролтыг харуулахгүй.</p>
          <ul className="mt-3 space-y-2">
            {trains.map((t) => (
              <li key={t.id} className="rounded-2xl bg-card p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-base font-bold text-white">{t.from} → Улаанбаатар</p>
                    <p className="text-sm text-slate-400">Галт тэрэг {t.trainNo}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-xl font-extrabold tabular-nums text-white">{fmtClock(t.eta)}</p>
                    <p className="text-xs text-slate-400">{trainWhen(t.eta, now)}</p>
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <div className="mt-3">
            <NavButton label="Вокзал руу чиглэх" pos={VOKZAL} />
          </div>
        </section>

        <p className="px-2 text-center text-xs text-slate-400">
          Нислэг одоогоор жишээ өгөгдөл. Галт тэрэг УБТЗ-ын албан ёсны хуваариар — хоцролтыг өртөөний самбараас шалгаарай.
        </p>
      </div>
    </div>
  );
}
