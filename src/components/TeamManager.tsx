import { useState } from 'react';
import { Copy, LogOut, Users } from 'lucide-react';
import { useSocial } from '../lib/social-context';
import { Field, btnGhost, btnPrimary } from './ui';

/** Багийн жагсаалт, шинээр үүсгэх, кодоор нэгдэх. */
export function TeamManager({ showList = true }: { showList?: boolean }) {
  const { teams, createTeam, joinTeam, leaveTeam, notify } = useSocial();
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState<string | null>(null);

  async function wrap(fn: () => Promise<boolean>, done: () => void) {
    if (busy) return;
    setBusy(true);
    if (await fn()) done();
    setBusy(false);
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      notify('Код хуулагдлаа');
    } catch {
      notify(`Багийн код: ${text}`);
    }
  }

  return (
    <div className="space-y-4">
      {showList && teams.length > 0 && (
        <ul className="space-y-2">
          {teams.map((t) => (
            <li key={t.id} className="rounded-2xl border border-line bg-ink/40 p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-[15px] font-bold text-white">{t.name}</p>
                  <p className="flex items-center gap-1 text-xs text-slate-400">
                    <Users size={13} aria-hidden /> {t.member_count} гишүүн
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => copy(t.join_code)}
                  aria-label={`${t.name} багийн кодыг хуулах`}
                  className="flex min-h-12 items-center gap-2 rounded-xl border border-taxi/40 bg-taxi/10 px-3 font-mono text-base font-bold tracking-widest text-taxi"
                >
                  {t.join_code} <Copy size={16} aria-hidden />
                </button>
              </div>
              {leaving === t.id ? (
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <button type="button" className={btnGhost} onClick={() => setLeaving(null)}>
                    Болих
                  </button>
                  <button
                    type="button"
                    className={`${btnGhost} border-alert/50 text-alert`}
                    onClick={() => wrap(() => leaveTeam(t.id), () => setLeaving(null))}
                  >
                    Тийм, гарна
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setLeaving(t.id)}
                  className="mt-1 flex min-h-12 items-center gap-1 text-sm font-semibold text-slate-400"
                >
                  <LogOut size={15} aria-hidden /> Багаас гарах
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (code.length === 6) void wrap(() => joinTeam(code), () => setCode(''));
        }}
      >
        <Field
          label="Кодоор багт нэгдэх"
          placeholder="Жишээ: UB4821"
          autoCapitalize="characters"
          autoComplete="off"
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
        />
        <button type="submit" disabled={busy || code.length !== 6} className={`${btnPrimary} w-full`}>
          Нэгдэх
        </button>
      </form>

      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim().length >= 2) void wrap(() => createTeam(name), () => setName(''));
        }}
      >
        <Field
          label="Шинэ баг үүсгэх"
          placeholder="Багийн нэр"
          maxLength={30}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <button type="submit" disabled={busy || name.trim().length < 2} className={`${btnGhost} w-full`}>
          Баг үүсгэх
        </button>
      </form>
    </div>
  );
}
