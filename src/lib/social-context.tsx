import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import * as api from '../services/social';
import type { NewPickup, Pickup, Profile, Team } from '../services/social';

interface SocialValue {
  enabled: boolean;
  /** Эхний session сэргээх оролдлого дууссан эсэх. */
  ready: boolean;
  token: string | null;
  profile: Profile | null;
  teams: Team[];
  pickups: Pickup[];
  /** Чатын шинэ мессеж ирэх бүрд нэмэгдэнэ — ChatTab үүгээр дахин татна. */
  messageTick: number;
  toast: string | null;
  notify: (text: string) => void;
  signIn: (phone: string, pin: string, name: string) => Promise<api.AuthResult>;
  signOut: () => void;
  refreshMe: () => Promise<void>;
  refreshPickups: () => Promise<void>;
  /** Үйлдэл ажиллуулж, алдааг toast-оор харуулна. Амжилттай бол true. */
  run: (action: (token: string) => Promise<unknown>, successText?: string) => Promise<boolean>;
  applyDriver: (form: Parameters<typeof api.applyDriver>[1]) => Promise<boolean>;
  createTeam: (name: string) => Promise<boolean>;
  joinTeam: (code: string) => Promise<boolean>;
  leaveTeam: (teamId: string) => Promise<boolean>;
  createPickup: (p: NewPickup) => Promise<boolean>;
  acceptPickup: (id: string) => Promise<boolean>;
  escalatePickup: (id: string) => Promise<boolean>;
  setPickupStatus: (
    id: string,
    status: 'arrived' | 'completed' | 'open' | 'cancelled',
    successText: string,
  ) => Promise<boolean>;
  sendMessage: (scope: api.ChatScope, teamId: string | null, body: string) => Promise<boolean>;
}

const Ctx = createContext<SocialValue | null>(null);

export function useSocial(): SocialValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('SocialProvider is missing');
  return v;
}

export function SocialProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() => api.loadToken());
  const [profile, setProfile] = useState<Profile | null>(null);
  const [teams, setTeams] = useState<Team[]>([]);
  const [pickups, setPickups] = useState<Pickup[]>([]);
  const [ready, setReady] = useState(!api.socialEnabled || !api.loadToken());
  const [messageTick, setMessageTick] = useState(0);
  const [toast, setToast] = useState<string | null>(null);

  const tokenRef = useRef(token);
  tokenRef.current = token;
  const teamsRef = useRef(teams);
  teamsRef.current = teams;

  const notify = useCallback((text: string) => setToast(text), []);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 3600);
    return () => window.clearTimeout(id);
  }, [toast]);

  const signOut = useCallback(() => {
    api.signOut();
    setToken(null);
    setProfile(null);
    setTeams([]);
  }, []);

  const handleError = useCallback(
    (err: unknown) => {
      if (err instanceof api.AuthError) signOut();
      setToast(err instanceof Error ? err.message : 'Алдаа гарлаа. Дахин оролдоно уу.');
    },
    [signOut],
  );

  const refreshMe = useCallback(async () => {
    const t = tokenRef.current;
    if (!t || !api.socialEnabled) return;
    try {
      const state = await api.getMyState(t);
      setProfile(state.profile);
      setTeams(state.teams);
    } catch (err) {
      // Token хүчингүй бол гаргана; сүлжээний алдаанд session-ийг хэвээр үлдээнэ.
      if (err instanceof api.AuthError) signOut();
    }
  }, [signOut]);

  const refreshPickups = useCallback(async () => {
    if (!api.socialEnabled) return;
    try {
      setPickups(await api.listPickups(tokenRef.current));
    } catch (err) {
      if (err instanceof api.AuthError) signOut();
    }
  }, [signOut]);

  // Session сэргээх + тогтмол шинэчлэл (Realtime тасарсан үед нөөц болно).
  useEffect(() => {
    if (!api.socialEnabled) return;
    let alive = true;
    void (async () => {
      await refreshMe();
      await refreshPickups();
      if (alive) setReady(true);
    })();
    const fast = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refreshPickups();
    }, 20_000);
    const slow = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refreshMe();
    }, 60_000);
    return () => {
      alive = false;
      window.clearInterval(fast);
      window.clearInterval(slow);
    };
  }, [token, refreshMe, refreshPickups]);

  const teamKey = teams.map((t) => t.id).join(',');
  useEffect(() => {
    if (!api.socialEnabled) return;
    return api.subscribeSocial(teamKey ? teamKey.split(',') : [], (e) => {
      if (e === 'pickups') void refreshPickups();
      else setMessageTick((n) => n + 1);
    });
  }, [teamKey, refreshPickups]);

  const run = useCallback<SocialValue['run']>(
    async (action, successText) => {
      const t = tokenRef.current;
      if (!t) {
        setToast('Эхлээд нэвтэрнэ үү');
        return false;
      }
      try {
        await action(t);
        if (successText) setToast(successText);
        return true;
      } catch (err) {
        handleError(err);
        return false;
      }
    },
    [handleError],
  );

  const allTeamIds = () => teamsRef.current.map((t) => t.id);

  const value = useMemo<SocialValue>(
    () => ({
      enabled: api.socialEnabled,
      ready,
      token,
      profile,
      teams,
      pickups,
      messageTick,
      toast,
      notify,
      signIn: async (phone, pin, name) => {
        try {
          const res = await api.signIn(phone, pin, name);
          if (res.ok) {
            setProfile(res.profile);
            setToken(res.token);
          }
          return res;
        } catch (err) {
          return {
            ok: false,
            code: 'network',
            error: err instanceof Error ? err.message : 'Алдаа гарлаа',
          };
        }
      },
      signOut,
      refreshMe,
      refreshPickups,
      run,
      applyDriver: async (form) => {
        const ok = await run(async (t) => setProfile(await api.applyDriver(t, form)), 'Хүсэлт илгээгдлээ');
        return ok;
      },
      createTeam: async (name) => {
        const ok = await run((t) => api.createTeam(t, name), 'Баг үүслээ');
        if (ok) await refreshMe();
        return ok;
      },
      joinTeam: async (code) => {
        const ok = await run((t) => api.joinTeam(t, code), 'Багт нэгдлээ');
        if (ok) {
          await refreshMe();
          await refreshPickups();
        }
        return ok;
      },
      leaveTeam: async (teamId) => {
        const ok = await run((t) => api.leaveTeam(t, teamId), 'Багаас гарлаа');
        if (ok) {
          await refreshMe();
          await refreshPickups();
        }
        return ok;
      },
      createPickup: async (p) => {
        const ok = await run((t) => api.createPickup(t, p), 'Дуудлага илгээгдлээ');
        if (ok) {
          await refreshPickups();
          if (p.scope === 'team') {
            api.pingTeams([p.teamId], 'both');
            setMessageTick((n) => n + 1);
          }
        }
        return ok;
      },
      acceptPickup: async (id) => {
        const ok = await run((t) => api.acceptPickup(t, id), 'Дуудлагыг авлаа 🚕');
        await refreshPickups();
        if (ok) api.pingTeams(allTeamIds(), 'pickups');
        return ok;
      },
      escalatePickup: async (id) => {
        const ok = await run((t) => api.escalatePickup(t, id), 'Нийтэд нээлээ');
        await refreshPickups();
        if (ok) api.pingTeams(allTeamIds(), 'pickups');
        return ok;
      },
      setPickupStatus: async (id, status, successText) => {
        const ok = await run((t) => api.updatePickupStatus(t, id, status), successText);
        await refreshPickups();
        if (ok) api.pingTeams(allTeamIds(), 'pickups');
        return ok;
      },
      sendMessage: async (scope, teamId, body) => {
        const ok = await run((t) => api.sendMessage(t, scope, teamId, body));
        if (ok) {
          setMessageTick((n) => n + 1);
          if (scope === 'team') api.pingTeams([teamId], 'messages');
        }
        return ok;
      },
    }),
    [ready, token, profile, teams, pickups, messageTick, toast, notify, signOut, refreshMe, refreshPickups, run],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
