import { useEffect, useState } from 'react';
import { ExternalLink, Navigation, Plane, TrainFront } from 'lucide-react';
import type { Train } from '../types';
import { getTrains, getTransportSchedules } from '../services/dataService';
import { AIRPORT, VOKZAL, fmtClock, inTime, openDirections, useNow } from '../lib/util';
import { upcomingFlights, type FlightArrival, type TransportSchedule } from '../../shared/transportHubs';
import { ubClock } from '../../shared/venueRadar';
import { UBN_SEASON } from '../../shared/data/ubnSeasonalArrivals';
import { EMPTY_SUMMARY, delayText, type ReportSummary } from '../../shared/crowdReports';
import { fetchReportSummary } from '../services/crowdReports';

/** Нисэх буудлын олон нийтийн ирэх нислэгийн хуудас — эх сурвалжийн холбоос. */
export const UBN_ARRIVALS_URL = 'https://ulaanbaatar-airport.mn/arrival-flights-today';
/** Хэдэн цагийн өмнөх буултыг жагсаах. */
const FLIGHTS_AHEAD_MIN = 12 * 60;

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

function FlightRow({ a, now, delay }: { a: FlightArrival; now: number; delay: string | null }) {
  const s = a.schedule;
  const exiting = now >= a.exitFrom && now < a.exitTo;
  const landed = now >= a.scheduledAt;
  return (
    <li className={`rounded-2xl border bg-card p-4 ${exiting ? 'border-hot' : 'border-transparent'}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-base font-bold text-white">{s.origin ?? s.label}</p>
          <p className="text-sm text-slate-400">
            {s.flightNo ?? ''}
            {s.airline ? ` · ${s.airline}` : ''}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-xl font-extrabold tabular-nums text-white">{ubClock(a.scheduledAt)}</p>
          <p className="text-xs text-slate-400">{landed ? 'Хуваарийн цаг өнгөрсөн' : inTime(a.scheduledAt, now)}</p>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-sky-500/15 px-2.5 py-1 text-xs font-bold text-sky-300">Хуваарийн дагуу</span>
        {s.domestic && <span className="rounded-full bg-ink/60 px-2.5 py-1 text-xs font-semibold text-slate-300">Дотоод</span>}
      </div>
      {delay && <p className="mt-2 text-sm font-semibold tabular-nums text-alert">{delay}</p>}
      <p className={`mt-2 text-sm font-semibold tabular-nums ${exiting ? 'text-hot' : 'text-slate-300'}`}>
        {exiting ? 'Зорчигчид одоо гарч байна' : 'Зорчигч гарах'} · {ubClock(a.exitFrom)}–{ubClock(a.exitTo)}
      </p>
    </li>
  );
}

export function ArrivalsTab() {
  const now = useNow(10_000);
  const [schedules, setSchedules] = useState<TransportSchedule[] | null>(null);
  const [trains, setTrains] = useState<Train[]>([]);
  // Жолооч нарын «Нислэг саатсан» мэдээлэл (Үе шат 4, 60 мин). Алдвал сүүлийнх хэвээр.
  const [reports, setReports] = useState<ReportSummary>(EMPTY_SUMMARY);
  useEffect(() => {
    let alive = true;
    const load = () =>
      fetchReportSummary().then((s) => {
        if (alive && s) setReports(s);
      });
    void load();
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, 60_000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, []);
  const [trainsLive, setTrainsLive] = useState(false);

  useEffect(() => {
    let alive = true;
    Promise.all([getTransportSchedules(), getTrains()]).then(([s, t]) => {
      if (!alive) return;
      setSchedules(s);
      setTrains(t.trains);
      setTrainsLive(t.live);
    });
    return () => {
      alive = false;
    };
  }, []);

  const flights = schedules === null ? null : upcomingFlights(schedules, now, FLIGHTS_AHEAD_MIN);

  return (
    <div>
      <div className="space-y-6 p-4">
        <section aria-labelledby="flights-h">
          <h2 id="flights-h" className="flex items-center gap-2 text-base font-bold text-white">
            <Plane size={20} className="shrink-0 text-taxi" aria-hidden /> Чингис хаан ОУНБ (UBN) — ирэх нислэг
            <SourcePill live label="ОУНБ хуваарь" />
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            Хуваарийн дагуу · Зорчигчид буусны дараа 30–45 минутад гарч ирнэ.
          </p>
          {flights !== null && flights.length === 0 && (
            <p className="mt-3 rounded-2xl bg-card p-4 text-sm text-slate-300">Ойрын 12 цагт хуваарьт нислэг алга.</p>
          )}
          <ul className="mt-3 space-y-2">
            {(flights ?? []).map((a) => (
              <FlightRow
                key={`${a.schedule.id}@${a.scheduledAt}`}
                a={a}
                now={now}
                delay={a.schedule.flightNo ? delayText(reports.delays.get(a.schedule.flightNo), now) : null}
              />
            ))}
          </ul>
          <p className="mt-2 text-xs leading-relaxed text-slate-400">
            Улирлын хуваарь ({UBN_SEASON.from} – {UBN_SEASON.to}). Саатал, цуцлалт энд тусгагдахгүй.{' '}
            <a
              href={UBN_ARRIVALS_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center gap-1 font-semibold text-slate-300 underline underline-offset-2"
            >
              Эх сурвалж: Чингис хаан ОУНБ <ExternalLink size={12} aria-hidden />
            </a>
          </p>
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
          Галт тэрэг УБТЗ-ын албан ёсны хуваариар — хоцролтыг өртөөний самбараас шалгаарай.
        </p>
      </div>
    </div>
  );
}
