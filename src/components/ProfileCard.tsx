import { useState } from 'react';
import { BadgeCheck, CarFront, Clock, LogOut, ShieldAlert, UserRound } from 'lucide-react';
import { useSocial } from '../lib/social-context';
import type { DriverStatus } from '../services/social';
import { AuthCard } from './AuthCard';
import { TeamManager } from './TeamManager';
import { Field, Notice, btnGhost, btnPrimary, cardCls } from './ui';

const STATUS: Record<DriverStatus, { label: string; cls: string; Icon: typeof BadgeCheck }> = {
  none: { label: 'Зорчигч', cls: 'bg-slate-500/20 text-slate-200', Icon: UserRound },
  pending: { label: 'Жолоочийн эрх хүлээгдэж байна', cls: 'bg-taxi/15 text-taxi', Icon: Clock },
  approved: { label: 'Баталгаажсан жолооч', cls: 'bg-hot/15 text-hot', Icon: BadgeCheck },
  rejected: { label: 'Хүсэлт татгалзсан', cls: 'bg-alert/15 text-alert', Icon: ShieldAlert },
};

function DriverForm({ onDone }: { onDone: () => void }) {
  const { profile, applyDriver } = useSocial();
  const [fullName, setFullName] = useState(profile?.full_name ?? '');
  const [carModel, setCarModel] = useState(profile?.car_model ?? '');
  const [carColor, setCarColor] = useState(profile?.car_color ?? '');
  const [plate, setPlate] = useState(profile?.plate_number ?? '');
  const [busy, setBusy] = useState(false);
  const valid =
    fullName.trim().length >= 2 && carModel.trim().length >= 2 && carColor.trim().length >= 2 && plate.trim().length >= 4;

  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!valid || busy) return;
        setBusy(true);
        const ok = await applyDriver({ fullName, carModel, carColor, plate });
        setBusy(false);
        if (ok) onDone();
      }}
    >
      <Field label="Овог нэр" value={fullName} maxLength={40} onChange={(e) => setFullName(e.target.value)} />
      <Field
        label="Машины марк"
        placeholder="Жишээ: Toyota Prius 30"
        value={carModel}
        maxLength={40}
        onChange={(e) => setCarModel(e.target.value)}
      />
      <div className="grid grid-cols-2 gap-2">
        <Field
          label="Өнгө"
          placeholder="Цагаан"
          value={carColor}
          maxLength={30}
          onChange={(e) => setCarColor(e.target.value)}
        />
        <Field
          label="Улсын дугаар"
          placeholder="1234 УБА"
          value={plate}
          maxLength={12}
          onChange={(e) => setPlate(e.target.value.toUpperCase())}
        />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className={btnGhost} onClick={onDone}>
          Болих
        </button>
        <button type="submit" disabled={!valid || busy} className={btnPrimary}>
          {busy ? 'Илгээж байна…' : 'Хүсэлт илгээх'}
        </button>
      </div>
    </form>
  );
}

/** «Ээлж» табын дээд хэсэг: нэвтрэлт, жолоочийн эрх, багууд. */
export function ProfileCard() {
  const { enabled, ready, profile, teams, signOut } = useSocial();
  const [applying, setApplying] = useState(false);
  const [showTeams, setShowTeams] = useState(false);
  const [confirmOut, setConfirmOut] = useState(false);

  if (!enabled) {
    return <Notice>Профайл, хүргэлт, чат одоогоор холбогдоогүй байна. Ээлжийн тооцоо хэвийн ажиллана.</Notice>;
  }
  if (!ready) return <div className={`${cardCls} text-sm text-slate-400`}>Профайл ачаалж байна…</div>;
  if (!profile) {
    return (
      <AuthCard
        title="Профайл & Жолоочийн эрх"
        reason="Унаа дуудах, дуудлага авах, чатлахын тулд утасны дугаар, 4 оронтой PIN-ээр нэвтэрнэ үү."
      />
    );
  }

  const st = STATUS[profile.driver_status];

  return (
    <section className={`${cardCls} space-y-4`} aria-label="Профайл">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate text-lg font-bold text-white">{profile.full_name}</h2>
          <p className="text-sm tabular-nums text-slate-400">{profile.phone}</p>
        </div>
        <span className={`flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold ${st.cls}`}>
          <st.Icon size={14} aria-hidden /> {st.label}
        </span>
      </div>

      {applying ? (
        <DriverForm onDone={() => setApplying(false)} />
      ) : (
        <>
          {profile.driver_status === 'approved' && (
            <p className="flex items-center gap-2 text-sm text-slate-300">
              <CarFront size={16} className="text-hot" aria-hidden />
              {profile.car_color} {profile.car_model} · {profile.plate_number}
            </p>
          )}
          {profile.driver_status === 'pending' && (
            <Notice tone="warn">
              Таны хүсэлтийг админ шалгаж байна. Баталгаажмагц «Дуудлага авах» хэсэг нээгдэнэ.
            </Notice>
          )}
          {profile.driver_status === 'rejected' && (
            <Notice tone="warn">Хүсэлт татгалзсан. Мэдээллээ засаад дахин илгээж болно.</Notice>
          )}
          {profile.driver_status !== 'pending' && (
            <button type="button" className={`${btnGhost} w-full`} onClick={() => setApplying(true)}>
              <CarFront size={18} aria-hidden />
              {profile.driver_status === 'approved'
                ? 'Машины мэдээлэл өөрчлөх'
                : profile.driver_status === 'rejected'
                  ? 'Дахин хүсэлт илгээх'
                  : 'Жолоочийн эрх хүсэх'}
            </button>
          )}
          {profile.driver_status === 'approved' && (
            <p className="text-xs text-slate-400">Машины мэдээллээ өөрчилбөл дахин баталгаажуулалт шаардана.</p>
          )}
        </>
      )}

      <div className="border-t border-line/60 pt-3">
        <button
          type="button"
          onClick={() => setShowTeams((v) => !v)}
          aria-expanded={showTeams}
          className="flex min-h-12 w-full items-center justify-between text-left text-[15px] font-bold text-white"
        >
          <span>Миний багууд ({teams.length})</span>
          <span className="text-sm font-semibold text-taxi">{showTeams ? 'Хаах' : 'Удирдах'}</span>
        </button>
        {showTeams && (
          <div className="mt-2">
            <TeamManager />
          </div>
        )}
      </div>

      {confirmOut ? (
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className={btnGhost} onClick={() => setConfirmOut(false)}>
            Болих
          </button>
          <button type="button" className={`${btnGhost} border-alert/50 text-alert`} onClick={signOut}>
            Тийм, гарах
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setConfirmOut(true)}
          className="flex min-h-12 items-center gap-2 text-sm font-semibold text-slate-400"
        >
          <LogOut size={16} aria-hidden /> Гарах
        </button>
      )}
    </section>
  );
}
