import { useEffect, useRef, useState } from 'react';
import { MessagesSquare, Send, WifiOff } from 'lucide-react';
import { useSocial } from '../lib/social-context';
import { listMessages, type ChatMessage, type ChatScope } from '../services/social';
import { fmtClock, useNow } from '../lib/util';
import type { TabKey } from '../types';
import { AuthCard } from './AuthCard';
import { Brand } from './Brand';
import { PickupCard } from './PickupCard';
import { TeamManager } from './TeamManager';
import { EmptyState, Segmented, SkeletonList, cardCls } from './ui';

export function ChatTab({ onGoTab }: { onGoTab: (t: TabKey) => void }) {
  const now = useNow(15_000);
  const { enabled, ready, token, profile, teams, pickups, messageTick, sendMessage } = useSocial();
  const [scope, setScope] = useState<ChatScope>('public');
  const [teamId, setTeamId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);

  const activeTeam = teams.find((t) => t.id === teamId) ?? teams[0] ?? null;
  const canLoad = enabled && (scope === 'public' || (profile !== null && activeTeam !== null));
  const roomKey = scope === 'public' ? 'public' : `team:${activeTeam?.id ?? ''}`;
  const poll = Math.floor(now / 15_000);

  useEffect(() => {
    setMessages(null);
  }, [roomKey]);

  useEffect(() => {
    if (!canLoad) return;
    let alive = true;
    listMessages(scope === 'team' ? token : null, scope, scope === 'team' ? (activeTeam?.id ?? null) : null)
      .then((list) => {
        if (!alive) return;
        setMessages(list);
        setFailed(false);
      })
      .catch(() => {
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
    };
    // messageTick: Realtime дохио; poll: 15 секундын нөөц шинэчлэл.
  }, [canLoad, roomKey, token, messageTick, poll]); // eslint-disable-line react-hooks/exhaustive-deps

  const lastId = messages?.[messages.length - 1]?.id;
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lastId, roomKey]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    const ok = await sendMessage(scope, scope === 'team' ? (activeTeam?.id ?? null) : null, body);
    setSending(false);
    if (ok) setText('');
  }

  const needsLogin = scope === 'team' && !profile;
  const needsTeam = scope === 'team' && profile !== null && !activeTeam;

  return (
    <div className="flex h-full flex-col">
      <header className="pt-safe shrink-0 border-b border-line/60 bg-ink px-4 pb-3 pt-3">
        <Brand compact />
        <h1 className="sr-only">Чат</h1>
        <div className="mt-3">
          <Segmented<ChatScope>
            label="Чат"
            value={scope}
            onChange={setScope}
            options={[
              { key: 'public', label: '🌐 Нийтийн чат' },
              { key: 'team', label: '👥 Багийн чат' },
            ]}
          />
        </div>
        {scope === 'team' && teams.length > 1 && (
          <div className="no-scrollbar mt-2 flex gap-2 overflow-x-auto">
            {teams.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTeamId(t.id)}
                className={`min-h-12 shrink-0 rounded-full border px-4 text-sm font-bold ${
                  activeTeam?.id === t.id ? 'border-taxi bg-taxi/15 text-taxi' : 'border-line bg-card text-slate-200'
                }`}
              >
                {t.name}
              </button>
            ))}
          </div>
        )}
      </header>

      <div ref={listRef} className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain p-4" aria-live="polite">
        {!enabled ? (
          <EmptyState
            icon={<MessagesSquare size={30} />}
            title="Чат одоогоор холбогдоогүй"
            text="Холбогдмогц бусад жолооч нартай эндээс шууд мэдээлэл солилцоно."
          />
        ) : !ready ? (
          <SkeletonList />
        ) : needsLogin ? (
          <AuthCard reason="Багийн чат зөвхөн гишүүдэд харагдана. Нэвтэрнэ үү." />
        ) : needsTeam ? (
          <div className={`${cardCls} space-y-3`}>
            <div>
              <h2 className="text-base font-bold text-white">Та багт нэгдээгүй байна</h2>
              <p className="text-sm text-slate-400">
                Найз жолооч нартайгаа баг үүсгээд дуудлагаа эхлээд хоорондоо хуваалцаарай.
              </p>
            </div>
            <TeamManager showList={false} />
          </div>
        ) : messages === null ? (
          failed ? (
            <EmptyState icon={<WifiOff size={30} />} title="Мессеж ачаалж чадсангүй" text="Сүлжээгээ шалгана уу. Холбогдмогц автоматаар дахин оролдоно." />
          ) : (
            <SkeletonList />
          )
        ) : messages.length === 0 ? (
          <EmptyState icon={<MessagesSquare size={30} />} title="Одоогоор мессеж алга" text="Эхний мессежийг та бичээрэй!" />
        ) : (
          messages.map((m) => {
            const mine = m.sender_id === profile?.id;
            const pickup = m.pickup_id ? pickups.find((p) => p.id === m.pickup_id) : null;
            return (
              <div key={m.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                <p className="mb-0.5 px-1 text-xs text-slate-400">
                  {mine ? 'Та' : m.sender_name} · {fmtClock(new Date(m.created_at).getTime())}
                </p>
                <div
                  className={`max-w-[88%] whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2.5 text-[15px] leading-snug ${
                    mine ? 'rounded-br-md bg-taxi/20 text-amber-50' : 'rounded-bl-md bg-card text-slate-100'
                  }`}
                >
                  {m.body}
                </div>
                {m.pickup_id && (
                  <div className="mt-1.5 w-full">
                    {pickup ? (
                      <PickupCard pickup={pickup} now={now} />
                    ) : (
                      <p className="rounded-xl border border-line/60 px-3 py-2 text-xs text-slate-400">
                        Энэ дуудлага хаагдсан эсвэл өөр жолооч авсан.
                      </p>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {enabled && ready && !needsLogin && !needsTeam && (
        <div className="shrink-0 border-t border-line/60 bg-ink p-3">
          {profile ? (
            <form onSubmit={submit} className="flex gap-2">
              <input
                aria-label="Мессеж"
                value={text}
                maxLength={500}
                onChange={(e) => setText(e.target.value)}
                placeholder={scope === 'public' ? 'Бүх жолоочид бичих…' : `${activeTeam?.name ?? 'Баг'} руу бичих…`}
                className="h-14 min-w-0 flex-1 rounded-2xl border border-line bg-card px-4 text-base text-white placeholder:text-slate-500 focus:border-taxi focus:outline-none"
              />
              <button
                type="submit"
                disabled={!text.trim() || sending}
                aria-label="Илгээх"
                className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-taxi text-ink active:brightness-90 disabled:opacity-50"
              >
                <Send size={22} aria-hidden />
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => onGoTab('shift')}
              className="min-h-14 w-full rounded-2xl border border-taxi/50 bg-taxi/10 text-[15px] font-bold text-taxi"
            >
              Бичихийн тулд нэвтэрнэ үү
            </button>
          )}
        </div>
      )}
    </div>
  );
}
