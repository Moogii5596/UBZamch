import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { adminListDrivers, adminSetDriverStatus, type AdminDriver, type DriverStatus } from '../services/social';
import { AdminEvents } from './AdminEvents';
import { AdminTransport } from './AdminTransport';
import { AdminSpots } from './AdminSpots';
import { AdminUsers } from './AdminUsers';
import { AdminPins } from './AdminPins';
import { AdminBehavior } from './AdminBehavior';
import { AdminCrowdAccuracy } from './AdminCrowdAccuracy';
import { Brand } from './Brand';
import { Field, Notice, Segmented, btnDanger, btnGhost, btnPrimary, cardCls } from './ui';

const GROUPS: { key: DriverStatus; title: string }[] = [
  { key: 'pending', title: 'Хүлээгдэж буй' },
  { key: 'approved', title: 'Баталгаажсан' },
  { key: 'rejected', title: 'Татгалзсан' },
];

const PIN_KEY = 'ubzamch.adminPin';

function storedPin(): string | null {
  try {
    return sessionStorage.getItem(PIN_KEY);
  } catch {
    return null;
  }
}

function storePin(pin: string | null) {
  try {
    if (pin) sessionStorage.setItem(PIN_KEY, pin);
    else sessionStorage.removeItem(PIN_KEY);
  } catch {
    /* хадгалах боломжгүй бол зөвхөн санах ойд */
  }
}

/**
 * /admin — жолоочийн хүсэлтийг батлах хуудас. PIN нь sessionStorage-д хадгалагдана:
 * refresh хийхэд дахин асуухгүй, таб хаах эсвэл «Гарах» дарахад арилна.
 */
export function AdminPage() {
  const [pinInput, setPinInput] = useState('');
  const [pin, setPin] = useState<string | null>(null);
  const [drivers, setDrivers] = useState<AdminDriver[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [restoring, setRestoring] = useState(() => storedPin() !== null);
  const [view, setView] = useState<'drivers' | 'events' | 'transport' | 'spots' | 'pins' | 'users' | 'behavior' | 'accuracy'>('drivers');

  const load = useCallback(async (p: string) => {
    setBusy(true);
    setError(null);
    try {
      setDrivers(await adminListDrivers(p));
      setPin(p);
      storePin(p);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Алдаа гарлаа');
      setPin(null);
      storePin(null);
    }
    setBusy(false);
  }, []);

  // Refresh-ийн дараа хадгалсан PIN-ээр автоматаар нэвтэрнэ.
  useEffect(() => {
    const saved = storedPin();
    if (!saved) return;
    void load(saved).finally(() => setRestoring(false));
  }, [load]);

  async function setStatus(id: string, status: 'approved' | 'rejected' | 'pending') {
    if (!pin || busy) return;
    setBusy(true);
    try {
      await adminSetDriverStatus(pin, id, status);
      setDrivers(await adminListDrivers(pin));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Алдаа гарлаа');
    }
    setBusy(false);
  }

  return (
    <div className={`mx-auto min-h-dvh bg-ink p-4 ${pin !== null && view === 'pins' ? 'max-w-6xl' : 'max-w-xl'}`}>
      <header className="pt-safe pb-4">
        <Brand />
        <h1 className="mt-3 text-xl font-bold text-white">Админ</h1>
      </header>

      {restoring ? (
        <p className="text-sm text-slate-400">Шалгаж байна…</p>
      ) : pin === null ? (
        <form
          className={`${cardCls} space-y-3`}
          onSubmit={(e) => {
            e.preventDefault();
            if (pinInput.length >= 4) void load(pinInput);
          }}
        >
          <Field
            label="Админ PIN"
            type="password"
            inputMode="numeric"
            autoComplete="off"
            value={pinInput}
            onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 12))}
          />
          {error && (
            <p role="alert" className="whitespace-pre-line break-words text-sm font-semibold text-alert">
              {error}
            </p>
          )}
          <button type="submit" disabled={busy || pinInput.length < 4} className={`${btnPrimary} w-full`}>
            {busy ? 'Шалгаж байна…' : 'Нэвтрэх'}
          </button>
        </form>
      ) : (
        <div className="space-y-5">
          <Segmented<'drivers' | 'events' | 'transport' | 'spots' | 'pins' | 'users' | 'behavior' | 'accuracy'>
            label="Админ хэсэг"
            scrollable
            value={view}
            onChange={setView}
            options={[
              { key: 'drivers', label: `Жолооч (${drivers.filter((d) => d.driver_status === 'pending').length})` },
              { key: 'events', label: 'Эвент' },
              { key: 'transport', label: 'Буудал' },
              { key: 'spots', label: '24ц' },
              { key: 'pins', label: 'Байршил' },
              { key: 'users', label: 'Хэрэглэгчид' },
              { key: 'behavior', label: 'Зан төлөв' },
              { key: 'accuracy', label: 'Таамаг' },
            ]}
          />
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className={btnGhost} disabled={busy} onClick={() => load(pin)}>
              <RefreshCw size={18} aria-hidden /> Шинэчлэх
            </button>
            <button
              type="button"
              className={btnGhost}
              onClick={() => {
                setPin(null);
                storePin(null);
                setPinInput('');
                setDrivers([]);
              }}
            >
              Гарах
            </button>
          </div>
          {view === 'events' && <AdminEvents pin={pin} />}
          {view === 'transport' && <AdminTransport pin={pin} />}
          {view === 'spots' && <AdminSpots pin={pin} />}
          {view === 'users' && <AdminUsers pin={pin} />}
          {view === 'pins' && <AdminPins pin={pin} />}
          {view === 'behavior' && <AdminBehavior pin={pin} />}
          {view === 'accuracy' && <AdminCrowdAccuracy pin={pin} />}
          {view === 'drivers' && error && <Notice tone="warn">{error}</Notice>}
          {view === 'drivers' && GROUPS.map((g) => {
            const list = drivers.filter((d) => d.driver_status === g.key);
            return (
              <section key={g.key} className="space-y-2">
                <h2 className="text-base font-bold text-white">
                  {g.title} ({list.length})
                </h2>
                {list.length === 0 && <p className="text-sm text-slate-400">Хоосон.</p>}
                {list.map((d) => (
                  <article key={d.id} className={cardCls}>
                    <p className="text-[15px] font-bold text-white">{d.full_name}</p>
                    <p className="text-sm tabular-nums text-slate-300">
                      <a href={`tel:${d.phone}`} className="text-taxi">
                        {d.phone}
                      </a>
                    </p>
                    <p className="text-sm text-slate-300">
                      {[d.car_color, d.car_model].filter(Boolean).join(' ')} ·{' '}
                      <span className="font-bold text-white">{d.plate_number}</span>
                    </p>
                    <div className="mt-3 grid grid-cols-2 gap-2">
                      {g.key !== 'approved' && (
                        <button type="button" disabled={busy} className={btnPrimary} onClick={() => setStatus(d.id, 'approved')}>
                          Батлах
                        </button>
                      )}
                      {g.key !== 'rejected' && (
                        <button type="button" disabled={busy} className={btnDanger} onClick={() => setStatus(d.id, 'rejected')}>
                          {g.key === 'approved' ? 'Эрх цуцлах' : 'Татгалзах'}
                        </button>
                      )}
                    </div>
                  </article>
                ))}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
