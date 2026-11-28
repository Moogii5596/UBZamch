import { useState } from 'react';
import { Globe, Navigation, Phone, Users } from 'lucide-react';
import { useSocial } from '../lib/social-context';
import { TIER_LABEL, type Pickup, type Tier } from '../services/social';
import { fmtMoney, openDirections } from '../lib/util';
import { btnDanger, btnGhost, btnPrimary } from './ui';

export const TIER_STYLE: Record<Tier, string> = {
  '5k': 'bg-hot/15 text-hot border-hot/40',
  '7k': 'bg-taxi/15 text-taxi border-taxi/40',
  '10k': 'bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-400/40',
};

const STATUS_TEXT: Record<Pickup['status'], string> = {
  open: 'Жолооч хайж байна',
  accepted: 'Жолооч замдаа гарсан',
  arrived: 'Жолооч ирсэн',
  completed: 'Дууссан',
  cancelled: 'Цуцлагдсан',
};

function minutesLeft(iso: string, now: number): number {
  return Math.max(0, Math.ceil((new Date(iso).getTime() - now) / 60_000));
}

function CallButton({ phone, label }: { phone: string; label: string }) {
  return (
    <a href={`tel:${phone}`} className={`${btnGhost} no-underline`}>
      <Phone size={18} aria-hidden /> {label} · <span className="tabular-nums">{phone}</span>
    </a>
  );
}

/** Нэг дуудлага — үзэж буй хүний үүргээс (зорчигч / жолооч / бусад) хамаарч товчнууд өөрчлөгдөнө. */
export function PickupCard({ pickup: p, now }: { pickup: Pickup; now: number }) {
  const { acceptPickup, escalatePickup, setPickupStatus } = useSocial();
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<'cancel' | 'release' | null>(null);

  const act = async (fn: () => Promise<boolean>) => {
    if (busy) return;
    setBusy(true);
    await fn();
    setBusy(false);
    setConfirm(null);
  };

  const expired = p.status === 'open' && new Date(p.expires_at).getTime() <= now;
  const active = p.status === 'accepted' || p.status === 'arrived';

  return (
    <article className={`rounded-2xl border bg-card p-4 ${p.is_mine || p.is_my_job ? 'border-taxi/60' : 'border-line/60'}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className={`rounded-full border px-2.5 py-1 text-sm font-extrabold ${TIER_STYLE[p.tier]}`}>
          {TIER_LABEL[p.tier]} · {fmtMoney(p.price_mnt)}
        </span>
        <span className="flex items-center gap-1 rounded-full bg-ink/60 px-2.5 py-1 text-xs font-semibold text-slate-300">
          {p.scope === 'team' ? <Users size={13} aria-hidden /> : <Globe size={13} aria-hidden />}
          {p.scope === 'team' ? (p.team_name ?? 'Баг') : 'Нийтийн'}
        </span>
        <span className="ml-auto text-xs font-semibold text-slate-400">
          {p.status === 'open'
            ? expired
              ? 'Хугацаа дууссан'
              : `${minutesLeft(p.expires_at, now)} мин үлдлээ`
            : STATUS_TEXT[p.status]}
        </span>
      </div>

      <dl className="mt-3 space-y-1.5 text-[15px]">
        <div className="flex gap-2">
          <dt className="w-14 shrink-0 text-slate-400">Авах</dt>
          <dd className="min-w-0 font-semibold text-white">{p.pickup_label}</dd>
        </div>
        <div className="flex gap-2">
          <dt className="w-14 shrink-0 text-slate-400">Очих</dt>
          <dd className="min-w-0 font-semibold text-white">{p.dropoff_label}</dd>
        </div>
        {p.note && (
          <div className="flex gap-2">
            <dt className="w-14 shrink-0 text-slate-400">Тайлбар</dt>
            <dd className="min-w-0 text-slate-200">{p.note}</dd>
          </div>
        )}
        {!p.is_mine && (
          <div className="flex gap-2">
            <dt className="w-14 shrink-0 text-slate-400">Хэн</dt>
            <dd className="min-w-0 text-slate-200">{p.requester_name}</dd>
          </div>
        )}
      </dl>

      {/* Зорчигч: жолоочийн мэдээлэл */}
      {p.is_mine && active && p.driver && (
        <div className="mt-3 rounded-xl bg-ink/50 p-3 text-sm">
          <p className="font-bold text-white">
            {p.status === 'arrived' ? 'Жолооч ирлээ' : 'Жолооч ирж явна'} — {p.driver.name}
          </p>
          <p className="text-slate-300">
            {[p.driver.car_color, p.driver.car_model].filter(Boolean).join(' ')} ·{' '}
            <span className="font-bold text-taxi">{p.driver.plate_number}</span>
          </p>
        </div>
      )}

      <div className="mt-3 grid gap-2">
        {/* ---------- Зорчигч ---------- */}
        {p.is_mine && p.status === 'open' && !expired && p.scope === 'team' && (
          <button type="button" disabled={busy} className={btnPrimary} onClick={() => act(() => escalatePickup(p.id))}>
            <Globe size={18} aria-hidden /> Нийтэд нээх
          </button>
        )}
        {p.is_mine && active && p.driver && <CallButton phone={p.driver.phone} label="Жолооч руу залгах" />}
        {p.is_mine && active && (
          <button
            type="button"
            disabled={busy}
            className={btnPrimary}
            onClick={() => act(() => setPickupStatus(p.id, 'completed', 'Баярлалаа! Аялал дууслаа'))}
          >
            Хүргэгдлээ
          </button>
        )}
        {p.is_mine && (p.status === 'open' || active) && !expired &&
          (confirm === 'cancel' ? (
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className={btnGhost} onClick={() => setConfirm(null)}>
                Үгүй
              </button>
              <button
                type="button"
                disabled={busy}
                className={btnDanger}
                onClick={() => act(() => setPickupStatus(p.id, 'cancelled', 'Дуудлага цуцлагдлаа'))}
              >
                Тийм, цуцал
              </button>
            </div>
          ) : (
            <button type="button" className={btnDanger} onClick={() => setConfirm('cancel')}>
              Дуудлага цуцлах
            </button>
          ))}

        {/* ---------- Жолооч ---------- */}
        {p.is_my_job && active && (
          <>
            {p.requester_phone && <CallButton phone={p.requester_phone} label="Зорчигч руу залгах" />}
            <button type="button" className={btnGhost} onClick={() => openDirections(p.pickup_lat, p.pickup_lng, { name: 'Хүргэлтийн дуудлага', category: 'pickup' })}>
              <Navigation size={18} aria-hidden /> Авах цэг рүү чиглэх
            </button>
            {p.status === 'accepted' && (
              <button
                type="button"
                disabled={busy}
                className={btnPrimary}
                onClick={() => act(() => setPickupStatus(p.id, 'arrived', 'Зорчигчид мэдэгдлээ'))}
              >
                Ирлээ
              </button>
            )}
            {p.status === 'arrived' && (
              <button
                type="button"
                disabled={busy}
                className={btnPrimary}
                onClick={() => act(() => setPickupStatus(p.id, 'completed', 'Хүргэлт дууслаа'))}
              >
                Хүргэж дууслаа
              </button>
            )}
            {confirm === 'release' ? (
              <div className="grid grid-cols-2 gap-2">
                <button type="button" className={btnGhost} onClick={() => setConfirm(null)}>
                  Үгүй
                </button>
                <button
                  type="button"
                  disabled={busy}
                  className={btnDanger}
                  onClick={() => act(() => setPickupStatus(p.id, 'open', 'Дуудлагыг буцааж нээлээ'))}
                >
                  Тийм, буцаана
                </button>
              </div>
            ) : (
              <button type="button" className={btnDanger} onClick={() => setConfirm('release')}>
                Дуудлагаа буцааж өгөх
              </button>
            )}
          </>
        )}

        {/* ---------- Бусад жолооч ---------- */}
        {!p.is_mine && !p.is_my_job && p.status === 'open' && !expired && (
          <button type="button" disabled={busy} className={btnPrimary} onClick={() => act(() => acceptPickup(p.id))}>
            {busy ? 'Түр хүлээнэ үү…' : `Авах · ${fmtMoney(p.price_mnt)}`}
          </button>
        )}
      </div>
    </article>
  );
}
