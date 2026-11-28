import { track } from '../lib/telemetry';
import { useEffect, useState } from 'react';
import { Fuel, Play, Square, Undo2 } from 'lucide-react';
import type { Shift } from '../types';
import {
  addShiftEntry,
  endShift,
  getShift,
  removeLastShiftEntry,
  startShift,
} from '../services/dataService';
import { fmtClock, fmtDuration, fmtMoney, useNow } from '../lib/util';
import { PageHeader } from './Brand';
import { ProfileCard } from './ProfileCard';

const QUICK = [5000, 10000, 15000];

function AmountForm({
  label,
  placeholder,
  buttonLabel,
  onAdd,
}: {
  label: string;
  placeholder: string;
  buttonLabel: string;
  onAdd: (amount: number) => void;
}) {
  const [value, setValue] = useState('');
  const amount = Number(value);
  const valid = Number.isFinite(amount) && amount > 0;
  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!valid) return;
        onAdd(Math.round(amount));
        setValue('');
      }}
    >
      <input
        aria-label={label}
        inputMode="numeric"
        pattern="[0-9]*"
        value={value}
        onChange={(e) => setValue(e.target.value.replace(/\D/g, '').slice(0, 8))}
        placeholder={placeholder}
        className="h-14 min-w-0 flex-1 rounded-2xl border border-line bg-ink/60 px-4 text-lg font-semibold text-white placeholder:text-base placeholder:font-normal placeholder:text-slate-500 focus:border-taxi focus:outline-none"
      />
      <button
        type="submit"
        disabled={!valid}
        className="h-14 shrink-0 rounded-2xl border border-line bg-ink/60 px-5 text-[15px] font-bold text-white active:bg-ink disabled:opacity-40"
      >
        {buttonLabel}
      </button>
    </form>
  );
}

export function ShiftTab() {
  const now = useNow(1000);
  const [shift, setShift] = useState<Shift | null>(null);

  useEffect(() => {
    getShift().then(setShift);
  }, []);

  if (!shift) return <div className="min-h-full bg-ink" />;

  const active = shift.startedAt !== null && shift.endedAt === null;
  const ended = shift.startedAt !== null && shift.endedAt !== null;
  const elapsed = shift.startedAt ? (shift.endedAt ?? now) - shift.startedAt : 0;
  const trips = shift.entries.filter((e) => e.type === 'trip');
  const income = trips.reduce((s, e) => s + e.amount, 0);
  const fuel = shift.entries.filter((e) => e.type === 'fuel').reduce((s, e) => s + e.amount, 0);
  const net = income - fuel;
  const hourly = elapsed >= 60_000 ? net / (elapsed / 3_600_000) : null;
  const last = shift.entries[shift.entries.length - 1];

  return (
    <div className="min-h-full">
      <PageHeader title="Ээлж & Профайл" subtitle="Орлогын тооцоо, жолоочийн эрх, багууд" />
      <div className="space-y-4 p-4">
        <ProfileCard />
        <h2 className="pt-1 text-base font-bold text-white">Ээлжийн тооцоо</h2>
        <section className="rounded-3xl bg-card p-5 text-center">
          <p className="text-sm font-semibold text-slate-400">
            {active
              ? `Ээлж ${fmtClock(shift.startedAt!)}-д эхэлсэн`
              : ended
                ? 'Ээлж дууссан'
                : 'Ээлж эхлээгүй байна'}
          </p>
          <p
            className={`mt-1 text-5xl font-extrabold tabular-nums ${active ? 'text-white' : 'text-slate-400'}`}
            aria-live="off"
          >
            {fmtDuration(elapsed)}
          </p>
          {active ? (
            <button
              type="button"
              onClick={() => {
                track('shift_action', 'end');
                void endShift().then(setShift);
              }}
              className="mt-4 flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-alert text-base font-extrabold text-white active:brightness-90"
            >
              <Square size={20} aria-hidden /> Ээлж дуусгах
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                track('shift_action', 'start');
                void startShift().then(setShift);
              }}
              className="mt-4 flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-taxi text-base font-extrabold text-ink active:brightness-90"
            >
              <Play size={20} aria-hidden /> {ended ? 'Шинэ ээлж эхлүүлэх' : 'Ээлж эхлүүлэх'}
            </button>
          )}
        </section>

        <section className="grid grid-cols-2 gap-3" aria-label="Ээлжийн дүн">
          <div className="col-span-2 rounded-2xl bg-card p-4">
            <p className="text-sm font-semibold text-slate-400">Цэвэр ашиг</p>
            <p className={`text-4xl font-extrabold tabular-nums ${net < 0 ? 'text-alert' : 'text-hot'}`}>
              {fmtMoney(net)}
            </p>
          </div>
          <div className="rounded-2xl bg-card p-4">
            <p className="text-sm font-semibold text-slate-400">Цагт</p>
            <p className="text-xl font-extrabold tabular-nums text-taxi">
              {hourly === null ? '—' : `${fmtMoney(hourly)}/цаг`}
            </p>
          </div>
          <div className="rounded-2xl bg-card p-4">
            <p className="text-sm font-semibold text-slate-400">Аялал</p>
            <p className="text-xl font-extrabold tabular-nums text-white">{trips.length}</p>
          </div>
          <div className="rounded-2xl bg-card p-4">
            <p className="text-sm font-semibold text-slate-400">Орлого</p>
            <p className="text-xl font-extrabold tabular-nums text-white">{fmtMoney(income)}</p>
          </div>
          <div className="rounded-2xl bg-card p-4">
            <p className="text-sm font-semibold text-slate-400">Шатахуун</p>
            <p className="text-xl font-extrabold tabular-nums text-white">{fmtMoney(fuel)}</p>
          </div>
        </section>

        {active ? (
          <>
            <section className="rounded-2xl bg-card p-4">
              <h2 className="text-base font-bold text-white">Аяллын орлого нэмэх</h2>
              <div className="mt-3 grid grid-cols-3 gap-2">
                {QUICK.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => {
                      track('shift_action', 'trip');
                      void addShiftEntry('trip', q).then(setShift);
                    }}
                    className="h-16 rounded-2xl bg-hot/15 text-base font-extrabold text-hot active:bg-hot/30"
                  >
                    +{fmtMoney(q)}
                  </button>
                ))}
              </div>
              <div className="mt-2">
                <AmountForm
                  label="Өөр дүн"
                  placeholder="Өөр дүн (₮)"
                  buttonLabel="Нэмэх"
                  onAdd={(a) => {
                    track('shift_action', 'trip');
                    return addShiftEntry('trip', a).then(setShift);
                  }}
                />
              </div>
            </section>

            <section className="rounded-2xl bg-card p-4">
              <h2 className="flex items-center gap-2 text-base font-bold text-white">
                <Fuel size={18} className="text-alert" aria-hidden /> Шатахууны зардал
              </h2>
              <div className="mt-3">
                <AmountForm
                  label="Шатахууны зардал"
                  placeholder="Дүн (₮)"
                  buttonLabel="Хасах"
                  onAdd={(a) => {
                    track('shift_action', 'fuel');
                    return addShiftEntry('fuel', a).then(setShift);
                  }}
                />
              </div>
            </section>

            {last && (
              <button
                type="button"
                onClick={() => {
                  track('shift_action', 'undo');
                  void removeLastShiftEntry().then(setShift);
                }}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl border border-line text-sm font-semibold text-slate-300 active:bg-card"
              >
                <Undo2 size={18} aria-hidden /> Сүүлийн бичилтийг буцаах (
                {last.type === 'trip' ? '+' : '−'}
                {fmtMoney(last.amount)})
              </button>
            )}
          </>
        ) : (
          <p className="px-2 text-center text-sm text-slate-400">
            {ended
              ? 'Дээрх нь дууссан ээлжийн дүн. Шинэ ээлж эхлүүлэхэд тооцоо тэглэгдэнэ.'
              : 'Ээлжээ эхлүүлээд аялал бүрийн орлогоо нэг товшилтоор бүртгээрэй.'}
          </p>
        )}
      </div>
    </div>
  );
}
