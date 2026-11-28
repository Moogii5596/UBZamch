import { useEffect, useRef } from 'react';
import { supabase } from '../lib/supabase';
import { getOrCreateDeviceHash, isAutomatedBrowser } from '../lib/deviceId';
import { getUsageStats, useUsageStats } from '../lib/usageStats';
import { classifyUbZone } from '../../shared/ubZones';
import { HEARTBEAT_DEBOUNCE_MS, HEARTBEAT_INTERVAL_MS, buildHeartbeat, shouldPingOnResume, shouldSendHeartbeat } from '../../shared/presence';

interface Args {
  /** Аппын идэвхтэй таб ('map' | 'pickup' | 'chat' | 'schedule' | 'shift'). */
  tab: string;
  /** Утас + PIN-ээр нэвтэрсэн профайл, эсвэл зочин бол null. */
  profile: { id: string; full_name: string; phone: string } | null;
  /** Амьд GPS. Зөвхөн browser дотор бүдүүн бүс тодорхойлоход хэрэглэгдэнэ — координат серверт очихгүй. */
  gps: [number, number] | null;
}

function isStandalone(): boolean {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/**
 * Идэвхтэй хэрэглэгчийн heartbeat. Анх нээхэд, таб / нэвтрэлт өөрчлөгдөхөд (~2 с хүлээгээд), дэлгэц харагдаж
 * байх үед 60 секунд тутам, мөн 30 секундээс удаан нуугдаад буцаж ирэхэд илгээнэ. /admin дээр хэзээ ч биш.
 * Сүлжээний алдааг чимээгүй өнгөрөөнө — аппын ажиллагаанд огт нөлөөлөхгүй.
 */
export function usePresenceHeartbeat({ tab, profile, gps }: Args): void {
  const latest = useRef({ tab, profile, gps });
  latest.current = { tab, profile, gps };
  const sendRef = useRef<() => void>(() => {});

  useEffect(() => {
    const client = supabase;
    // Автомат browser (deploy-ийн зураг авагч, холбоосны preview) идэвхтэй хэрэглэгчид тоологдохгүй.
    if (!client || isAutomatedBrowser()) return;

    const send = () => {
      if (!shouldSendHeartbeat(window.location.pathname, document.visibilityState)) return;
      const s = latest.current;
      try {
        const payload = buildHeartbeat({
          deviceHash: getOrCreateDeviceHash(),
          profile: s.profile,
          appTab: s.tab,
          gps: s.gps ? { lat: s.gps[0], lng: s.gps[1] } : null,
          isPwa: isStandalone(),
          userAgent: navigator.userAgent,
          viewportWidth: window.innerWidth,
          shareZone: getUsageStats(),
        });
        void Promise.resolve(client.rpc('ubzamch_heartbeat', payload)).catch(() => {});
      } catch {
        /* heartbeat хэзээ ч аппыг унагахгүй */
      }
    };
    sendRef.current = send;

    send();
    const timer = window.setInterval(send, HEARTBEAT_INTERVAL_MS);
    let hiddenAt: number | null = null;
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
      } else {
        if (shouldPingOnResume(hiddenAt, Date.now())) send();
        hiddenAt = null;
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      sendRef.current = () => {};
    };
  }, []);

  // Таб, нэвтрэлт, бүс өөрчлөгдөхөд — хурдан сэлгэлтийг нэгтгэхийн тулд ~2 с хүлээнэ.
  const profileId = profile?.id ?? null;
  // Бүс солигдоход (эсвэл GPS асах / унтрахад) л дахин илгээнэ — координат бүрийн өөрчлөлтөд биш.
  const shareZone = useUsageStats();
  // Тохиргоо унтраалттай бол бүс солигдох нь дахин илгээлт өдөөхгүй; унтраах / асаах нь нэг удаа илгээнэ.
  const zoneId = gps && shareZone ? (classifyUbZone(gps[0], gps[1])?.id ?? 'outside') : shareZone ? null : 'off';
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const t = window.setTimeout(() => sendRef.current(), HEARTBEAT_DEBOUNCE_MS);
    return () => window.clearTimeout(t);
  }, [tab, profileId, zoneId]);
}
