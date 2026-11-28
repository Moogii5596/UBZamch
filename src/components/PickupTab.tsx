import { useState } from 'react';
import { CarTaxiFront, LocateFixed } from 'lucide-react';
import { useSocial } from '../lib/social-context';
import { TIER_LABEL, type PickupScope, type Tier } from '../services/social';
import { fmtMoney, getPosition, useNow } from '../lib/util';
import type { TabKey } from '../types';
import { AuthCard } from './AuthCard';
import { PageHeader } from './Brand';
import { PickupCard, TIER_STYLE } from './PickupCard';
import { DISTRICTS } from './ReportModal';
import { EmptyState, Field, Notice, Segmented, SkeletonList, btnGhost, btnPrimary, cardCls } from './ui';

type Mode = 'request' | 'drive';

const TIERS: { key: Tier; price: number; hint: string }[] = [
  { key: '5k', price: 5000, hint: 'Ойрын зай' },
  { key: '7k', price: 7000, hint: 'Дунд зай' },
  { key: '10k', price: 10000, hint: 'Холын зай' },
];

function RequestForm() {
  const { teams, createPickup, notify } = useSocial();
  const [tier, setTier] = useState<Tier>('7k');
  const [scope, setScope] = useState<PickupScope>(teams.length ? 'team' : 'public');
  const [teamId, setTeamId] = useState<string | null>(teams[0]?.id ?? null);
  const [loc, setLoc] = useState<number | 'gps'>('gps');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const district = typeof loc === 'number' ? DISTRICTS[loc] : null;
  const fromLabel = from.trim() || district?.name || '';
  const valid = fromLabel.length >= 2 && to.trim().length >= 2 && (scope === 'public' || teamId);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    let pos = district?.pos ?? null;
    if (!pos) {
      pos = await getPosition();
      if (!pos) {
        setBusy(false);
        notify('Байршил тогтоож чадсангүй. Доорх бүсээс сонгоно уу.');
        return;
      }
    }
    await createPickup({
      tier,
      scope,
      teamId: scope === 'team' ? teamId : null,
      pickupLabel: fromLabel,
      lat: pos[0],
      lng: pos[1],
      dropoffLabel: to.trim(),
      note: note.trim(),
    });
    setBusy(false);
  }

  const chip = (active: boolean) =>
    `min-h-12 rounded-xl border px-3 text-sm font-semibold ${
      active ? 'border-taxi bg-taxi/15 text-taxi' : 'border-line bg-ink/50 text-slate-100 active:bg-ink'
    }`;

  return (
    <form onSubmit={submit} className="space-y-4">
      <section className={cardCls}>
        <h2 className="text-base font-bold text-white">1. Үнийн ангилал</h2>
        <div className="mt-3 grid grid-cols-3 gap-2" role="radiogroup" aria-label="Үнийн ангилал">
          {TIERS.map((t) => {
            const active = tier === t.key;
            return (
              <button
                key={t.key}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setTier(t.key)}
                className={`flex h-24 flex-col items-center justify-center rounded-2xl border-2 ${
                  active ? TIER_STYLE[t.key] : 'border-line bg-ink/50 text-slate-300'
                }`}
              >
                <span className="text-2xl font-extrabold">{TIER_LABEL[t.key]}</span>
                <span className="text-xs font-semibold">{fmtMoney(t.price)}</span>
                <span className="text-[11px] opacity-80">{t.hint}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section className={`${cardCls} space-y-3`}>
        <h2 className="text-base font-bold text-white">2. Хаанаас хаашаа</h2>
        <div>
          <p className="mb-1 text-sm font-semibold text-slate-300">Авах байршил</p>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className={`${chip(loc === 'gps')} col-span-2 flex items-center justify-center gap-2`} onClick={() => setLoc('gps')}>
              <LocateFixed size={18} aria-hidden /> Миний одоогийн байршил (GPS)
            </button>
            {DISTRICTS.map((d, i) => (
              <button key={d.name} type="button" className={chip(loc === i)} onClick={() => setLoc(i)}>
                {d.name}
              </button>
            ))}
          </div>
        </div>
        <Field
          label="Авах газрын нэр"
          placeholder={district ? `${district.name} — тодруулж бичнэ үү` : 'Жишээ: Сөүлийн гудамж, Гранд Айриш паб'}
          value={from}
          maxLength={80}
          onChange={(e) => setFrom(e.target.value)}
        />
        <Field
          label="Очих газар"
          placeholder="Жишээ: Зайсан, Хан-Уул"
          value={to}
          maxLength={80}
          onChange={(e) => setTo(e.target.value)}
        />
        <Field
          label="Нэмэлт тайлбар (заавал биш)"
          placeholder="Жишээ: Автомат хурдны хайрцагтай"
          value={note}
          maxLength={200}
          onChange={(e) => setNote(e.target.value)}
        />
      </section>

      <section className={`${cardCls} space-y-3`}>
        <h2 className="text-base font-bold text-white">3. Хэнд илгээх</h2>
        <Segmented<PickupScope>
          label="Хэнд илгээх"
          value={scope}
          onChange={setScope}
          options={[
            { key: 'team', label: '👥 Багтаа' },
            { key: 'public', label: '🌐 Бүх жолоочид' },
          ]}
        />
        {scope === 'team' &&
          (teams.length === 0 ? (
            <Notice tone="warn">Та одоогоор багт нэгдээгүй байна. «Ээлж» таб дээрээс баг үүсгэх эсвэл кодоор нэгдэнэ үү.</Notice>
          ) : (
            <div className="flex flex-wrap gap-2">
              {teams.map((t) => (
                <button key={t.id} type="button" className={chip(teamId === t.id)} onClick={() => setTeamId(t.id)}>
                  {t.name}
                </button>
              ))}
            </div>
          ))}
        {scope === 'team' && teams.length > 0 && (
          <p className="text-xs text-slate-400">Багаас хэн ч аваагүй бол нэг товшилтоор нийтэд нээж болно.</p>
        )}
      </section>

      <button type="submit" disabled={!valid || busy} className={`${btnPrimary} w-full text-base`}>
        {busy ? 'Илгээж байна…' : `${TIER_LABEL[tier]} дуудлага илгээх · ${fmtMoney(TIERS.find((t) => t.key === tier)!.price)}`}
      </button>
    </form>
  );
}

export function PickupTab({ onGoTab }: { onGoTab: (t: TabKey) => void }) {
  const now = useNow(15_000);
  const { enabled, ready, profile, pickups } = useSocial();
  const [mode, setMode] = useState<Mode>('request');

  const isLive = (s: string, exp: string) =>
    s === 'accepted' || s === 'arrived' || (s === 'open' && new Date(exp).getTime() > now);
  const myRequest = pickups.find((p) => p.is_mine && isLive(p.status, p.expires_at));
  const myJobs = pickups.filter((p) => p.is_my_job && (p.status === 'accepted' || p.status === 'arrived'));
  const open = pickups.filter((p) => !p.is_mine && !p.is_my_job && p.status === 'open' && isLive(p.status, p.expires_at));
  const teamOpen = open.filter((p) => p.scope === 'team');
  const publicOpen = open.filter((p) => p.scope === 'public');

  return (
    <div className="min-h-full">
      <PageHeader title="Хүргэлт" subtitle="5К · 7К · 10К дуудлагын жолооч" />
      <div className="space-y-4 p-4">
        <Segmented<Mode>
          label="Горим"
          value={mode}
          onChange={setMode}
          options={[
            { key: 'request', label: '🙋 Унаа дуудах' },
            { key: 'drive', label: `🚕 Дуудлага авах${open.length ? ` (${open.length})` : ''}` },
          ]}
        />

        {!enabled ? (
          <EmptyState
            icon={<CarTaxiFront size={30} />}
            title="Хүргэлт одоогоор холбогдоогүй"
            text="Үйлчилгээ холбогдмогц эндээс унаа дуудаж, дуудлага авах боломжтой болно. Радар, хуваарь хэвийн ажиллаж байна."
          >
            <button type="button" className={`${btnGhost} w-full`} onClick={() => onGoTab('map')}>
              Радар руу буцах
            </button>
          </EmptyState>
        ) : !ready ? (
          <SkeletonList />
        ) : !profile ? (
          <AuthCard
            reason={
              mode === 'request'
                ? 'Унаа дуудахын тулд утасны дугаар, 4 оронтой PIN-ээр нэвтэрнэ үү.'
                : 'Дуудлага авахын тулд нэвтэрч, жолоочийн эрхээ баталгаажуулна уу.'
            }
          />
        ) : mode === 'request' ? (
          myRequest ? (
            <>
              <h2 className="text-base font-bold text-white">Таны дуудлага</h2>
              <PickupCard pickup={myRequest} now={now} />
            </>
          ) : (
            <RequestForm />
          )
        ) : (
          <>
            {profile.driver_status !== 'approved' && (
              <div className="space-y-2">
                <Notice tone="warn">
                  {profile.driver_status === 'pending'
                    ? 'Жолоочийн эрхийн хүсэлтийг тань админ шалгаж байна. Баталгаажсаны дараа дуудлага авах боломжтой.'
                    : 'Дуудлага авахын тулд жолоочийн эрхээ баталгаажуулна уу.'}
                </Notice>
                {profile.driver_status !== 'pending' && (
                  <button type="button" className={`${btnGhost} w-full`} onClick={() => onGoTab('shift')}>
                    Жолоочийн эрх хүсэх
                  </button>
                )}
              </div>
            )}

            {myJobs.length > 0 && (
              <section className="space-y-2">
                <h2 className="text-base font-bold text-white">Миний авсан дуудлага ({myJobs.length})</h2>
                {myJobs.map((p) => (
                  <PickupCard key={p.id} pickup={p} now={now} />
                ))}
              </section>
            )}

            <section className="space-y-2">
              <h2 className="text-base font-bold text-white">👥 Багийн дуудлага ({teamOpen.length})</h2>
              {teamOpen.length === 0 && <p className="rounded-2xl border border-dashed border-line px-4 py-3 text-sm text-slate-400">Багаас нээлттэй дуудлага алга.</p>}
              {teamOpen.map((p) => (
                <PickupCard key={p.id} pickup={p} now={now} />
              ))}
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-bold text-white">🌐 Нийтийн дуудлага ({publicOpen.length})</h2>
              {publicOpen.length === 0 && <p className="rounded-2xl border border-dashed border-line px-4 py-3 text-sm text-slate-400">Одоогоор нээлттэй дуудлага алга.</p>}
              {publicOpen.map((p) => (
                <PickupCard key={p.id} pickup={p} now={now} />
              ))}
            </section>

            <p className="px-2 text-center text-xs text-slate-400">
              7К/10К дуудлагыг нэг дор ганцыг, 5К дуудлагыг нэг дор 3 хүртэлхийг авна.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
