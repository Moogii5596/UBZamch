/**
 * Хаалттай туршилтын зан төлөвийн бүртгэл (browser тал). Логик нь shared/betaEvents.ts-д.
 *
 *  — /admin дээр хэзээ ч ажиллахгүй. Зөвшөөрлийн цонх асаалттай (SHOW_BETA_CONSENT) үед зөвхөн «Зөвшөөрөөд эхлэх»
 *    дарсан төхөөрөмж; унтраалттай үед анхдагчаар асаалттай (өмнө нь «Бүртгэлгүйгээр үзэх» сонгосноос бусад).
 *  — `track()` зөвхөн санах ойд нэмнэ; сүлжээ рүү 15 секунд тутам, эсвэл дэлгэц нуугдах / хаагдахад
 *    keepalive fetch-ээр багцлан илгээнэ — газрын зургийн товшилтыг удаашруулахгүй, батарей идэхгүй.
 *  — Координат, утасны дугаар, мөнгөн дүн хэзээ ч илгээхгүй. Сүлжээний алдааг чимээгүй өнгөрөөнө.
 */
import {
  CONSENT_KEY,
  FLUSH_INTERVAL_MS,
  createTelemetry,
  parseConsent,
  telemetryEnabled,
  type BetaConsent,
  type BetaEvent,
  type BetaEventName,
} from '../../shared/betaEvents';
import { API_SCHEMA, supabaseRest } from './supabase';
import { SHOW_BETA_CONSENT } from './features';
import { getOrCreateDeviceHash, isAutomatedBrowser } from './deviceId';
import { getUsageStats } from './usageStats';

export function getConsent(): BetaConsent | null {
  try {
    return parseConsent(localStorage.getItem(CONSENT_KEY));
  } catch {
    return null;
  }
}

export function setConsent(value: BetaConsent): void {
  try {
    localStorage.setItem(CONSENT_KEY, value);
  } catch {
    /* хадгалах боломжгүй бол зөвхөн энэ удаад */
  }
  consent = value;
  if (value === 'accepted') startTelemetry();
}

let consent: BetaConsent | null = getConsent();
let userLabel: string | null = null;

/** Нэвтэрсэн жолоочийн эхний нэр (эсвэл null) — туршигчийг /admin дээр танихад. */
export function setTelemetryUser(label: string | null): void {
  userLabel = label;
}

function send(events: BetaEvent[], urgent: boolean): Promise<boolean> | boolean {
  if (!supabaseRest) return false;
  try {
    return fetch(`${supabaseRest.url}/rest/v1/rpc/ubzamch_track_events`, {
      method: 'POST',
      // keepalive: хуудас хаагдаж байсан ч хүсэлт дуустлаа явна (sendBeacon шиг, гэхдээ header тавьж болно).
      keepalive: urgent,
      headers: {
        'Content-Type': 'application/json',
        'Content-Profile': API_SCHEMA,
        apikey: supabaseRest.key,
        Authorization: `Bearer ${supabaseRest.key}`,
      },
      body: JSON.stringify({ p_device_hash: getOrCreateDeviceHash(), p_user_label: userLabel, p_events: events }),
    })
      .then((res) => res.ok)
      .catch(() => false);
  } catch {
    return false;
  }
}

const telemetry = createTelemetry({
  // «Хэрэглээний статистик илгээх» унтраалттай бол юу ч бүртгэхгүй (дараалалд байсныг ч хаяна — flush цэвэрлэнэ).
  enabled: () => supabaseRest !== null && !isAutomatedBrowser() && getUsageStats() && telemetryEnabled(consent, window.location.pathname, SHOW_BETA_CONSENT),
  send,
  now: () => Date.now(),
});

/** Үйлдэл бүртгэнэ (зөвшөөрөлгүй бол юу ч хийхгүй). */
export function track(event: BetaEventName, targetId?: string | number | null, targetCategory?: string | null): void {
  try {
    telemetry.track(event, targetId, targetCategory);
  } catch {
    /* бүртгэл хэзээ ч аппыг унагахгүй */
  }
}

let started = false;

/** Нэг л удаа: 15 секундийн flush, харагдах / нуугдах үеийн session бүртгэл. */
export function startTelemetry(): void {
  if (started || typeof window === 'undefined') return;
  if (!telemetryEnabled(consent, window.location.pathname, SHOW_BETA_CONSENT)) return;
  started = true;
  if (document.visibilityState === 'visible') telemetry.visible();
  window.setInterval(() => {
    if (document.visibilityState === 'visible') void telemetry.flush();
  }, FLUSH_INTERVAL_MS);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') telemetry.hidden();
    else telemetry.visible();
  });
  // iOS Safari: апп солих / таб хаахад visibilitychange үргэлж ирдэггүй.
  window.addEventListener('pagehide', () => telemetry.hidden());
}
