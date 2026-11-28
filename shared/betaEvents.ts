/**
 * Хаалттай туршилтын (beta) зан төлөвийн бүртгэл — цэвэр логик: зөвшөөрөл, үйлдлийн цагаан жагсаалт,
 * илгээх дараалал, /admin → «Зан төлөв»-ийн тооцоо, уншигдахуйц бичвэр.
 *
 * Нууцлал: координат, утасны дугаар, мөнгөн дүн ХЭЗЭЭ Ч орохгүй. Зөвхөн аль товч / шүүлтүүр / цэг
 * дарсан, апп нээлттэй байсан хугацаа. Жолооч зөвшөөрөөгүй бол, эсвэл /admin дээр нэг ч үйлдэл илгээгдэхгүй.
 */

// ---------------------------------------------------------------------------
// Зөвшөөрөл
// ---------------------------------------------------------------------------

export const CONSENT_KEY = 'taxiurtuu_beta_consent';
/** accepted = бүртгэл асаалттай · minimal = «Бүртгэлгүйгээр үзэх». */
export type BetaConsent = 'accepted' | 'minimal';

export function parseConsent(raw: string | null | undefined): BetaConsent | null {
  return raw === 'accepted' || raw === 'minimal' ? raw : null;
}

export function isAdminPath(pathname: string): boolean {
  return pathname.replace(/\/+$/, '') === '/admin';
}

/**
 * Бүртгэл ажиллах эсэх. /admin дээр хэзээ ч биш.
 *  requireConsent = true  — зөвхөн «Зөвшөөрөөд эхлэх» дарсан төхөөрөмж (зөвшөөрлийн цонхтой горим).
 *  requireConsent = false — анхдагчаар асаалттай; зөвхөн өмнө нь «Бүртгэлгүйгээр үзэх» сонгосон төхөөрөмж хасагдана.
 */
export function telemetryEnabled(consent: BetaConsent | null, pathname: string, requireConsent = true): boolean {
  if (isAdminPath(pathname)) return false;
  return requireConsent ? consent === 'accepted' : consent !== 'minimal';
}

/** Зөвшөөрлийн цонх: анхны удаа, /admin-аас бусад газар. */
export function shouldAskConsent(consent: BetaConsent | null, pathname: string): boolean {
  return consent === null && !isAdminPath(pathname);
}

/** Туршигчийн шошго: зөвхөн эхний нэр. Утасны дугаар (сүүлийн 4 орон ч) орохгүй. */
export function betaUserLabel(fullName: string | null | undefined): string | null {
  const name = (fullName ?? '').trim().split(/\s+/)[0]?.slice(0, 24) ?? '';
  return name || null;
}

// ---------------------------------------------------------------------------
// Үйлдлүүд
// ---------------------------------------------------------------------------

/** Серверийн check-тэй яг ижил цагаан жагсаалт (migration 0019). */
export const BETA_EVENT_NAMES = [
  'session_start',
  'session_end',
  'tab_view',
  'filter_click',
  'pin_open',
  'navigate_click',
  'heatmap_toggle',
  'report_open',
  'report_submit',
  'verify_click',
  'shift_action',
] as const;
export type BetaEventName = (typeof BETA_EVENT_NAMES)[number];

export function isBetaEventName(name: unknown): name is BetaEventName {
  return typeof name === 'string' && (BETA_EVENT_NAMES as readonly string[]).includes(name);
}

export const MAX_BATCH = 20;
export const MAX_QUEUE = 200;
export const FLUSH_INTERVAL_MS = 15_000;
export const TARGET_ID_MAX = 80;
export const TARGET_CATEGORY_MAX = 40;
export const SESSION_MAX_SEC = 14_400;

export interface BetaEvent {
  event_name: BetaEventName;
  target_id: string | null;
  target_category: string | null;
  duration_sec: number | null;
}

function clip(value: unknown, max: number): string | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const s = String(value).trim().slice(0, max);
  return s === '' ? null : s;
}

/** Үргэлжилсэн хугацаа: 1..14400 сек (4 цаг) хооронд; тоо биш бол null. */
export function clampDuration(sec: unknown): number | null {
  if (typeof sec !== 'number' || !Number.isFinite(sec)) return null;
  return Math.min(SESSION_MAX_SEC, Math.max(1, Math.round(sec)));
}

/** Нэг үйлдлийг шалгаж цэвэрлэнэ. Цагаан жагсаалтад байхгүй нэр → null (хэзээ ч илгээгдэхгүй). */
export function sanitizeEvent(input: { event_name: unknown; target_id?: unknown; target_category?: unknown; duration_sec?: unknown }): BetaEvent | null {
  if (!isBetaEventName(input.event_name)) return null;
  return {
    event_name: input.event_name,
    target_id: clip(input.target_id, TARGET_ID_MAX),
    target_category: clip(input.target_category, TARGET_CATEGORY_MAX),
    // Хугацаа зөвхөн session_end-д утгатай.
    duration_sec: input.event_name === 'session_end' ? clampDuration(input.duration_sec) : null,
  };
}

// ---------------------------------------------------------------------------
// Илгээх дараалал
// ---------------------------------------------------------------------------

export interface TelemetryDeps {
  /** Дуудах бүрд шалгана: зөвшөөрөл дундаас нь өөрчлөгдөж болно. */
  enabled: () => boolean;
  /**
   * Нэг багцыг (≤ 20) илгээнэ. `urgent` = хуудас нуугдаж / хаагдаж байна (keepalive).
   * false буцаавал эсвэл алдаа шидвэл — чимээгүй; яаралтай биш бол дараагийн удаа дахин оролдоно.
   */
  send: (events: BetaEvent[], urgent: boolean) => boolean | Promise<boolean>;
  now: () => number;
}

export interface Telemetry {
  track: (event_name: BetaEventName, target_id?: string | number | null, target_category?: string | null) => void;
  /** Дарааллыг багцлан илгээнэ. */
  flush: (urgent?: boolean) => Promise<void>;
  /** Дэлгэц харагдах болсон: session_start. */
  visible: () => void;
  /** Дэлгэц нуугдсан / хаагдсан: session_end (хугацаатай) + шууд илгээнэ. */
  hidden: () => void;
  size: () => number;
}

/**
 * Санах ой дахь дараалал. Газрын зургийн товшилтыг хэзээ ч удаашруулахгүй: `track` зөвхөн массивт нэмнэ,
 * сүлжээ рүү 15 секунд тутам (эсвэл дэлгэц нуугдахад) багцаар явна.
 */
export function createTelemetry(deps: TelemetryDeps): Telemetry {
  let queue: BetaEvent[] = [];
  let sessionStartedAt: number | null = null;
  let flushing = false;

  function push(input: Parameters<typeof sanitizeEvent>[0]) {
    if (!deps.enabled()) return;
    const event = sanitizeEvent(input);
    if (!event) return;
    queue.push(event);
    // Удаан офлайн үед санах ой дүүрэхгүй: хамгийн хуучныг хаяна.
    if (queue.length > MAX_QUEUE) queue = queue.slice(queue.length - MAX_QUEUE);
  }

  async function flush(urgent = false): Promise<void> {
    if (!deps.enabled()) {
      // Зөвшөөрлөө буцаасан бол хүлээгдэж буйг ч илгээхгүй.
      queue = [];
      return;
    }
    if (flushing && !urgent) return;
    flushing = true;
    try {
      while (queue.length > 0) {
        const batch = queue.slice(0, MAX_BATCH);
        queue = queue.slice(batch.length);
        let ok = false;
        try {
          ok = await deps.send(batch, urgent);
        } catch {
          ok = false;
        }
        if (!ok) {
          // Яаралтай үед (хуудас хаагдаж байна) дахин оролдох боломжгүй; бусад үед дараагийн ээлжид.
          if (!urgent) queue = [...batch, ...queue].slice(0, MAX_QUEUE);
          break;
        }
      }
    } finally {
      flushing = false;
    }
  }

  return {
    track: (event_name, target_id = null, target_category = null) => push({ event_name, target_id, target_category }),
    flush,
    visible: () => {
      if (!deps.enabled() || sessionStartedAt !== null) return;
      sessionStartedAt = deps.now();
      push({ event_name: 'session_start' });
    },
    hidden: () => {
      if (sessionStartedAt !== null) {
        const sec = (deps.now() - sessionStartedAt) / 1000;
        sessionStartedAt = null;
        push({ event_name: 'session_end', duration_sec: sec });
      }
      void flush(true);
    },
    size: () => queue.length,
  };
}

// ---------------------------------------------------------------------------
// /admin → «Зан төлөв»
// ---------------------------------------------------------------------------

export const BEHAVIOR_RANGES = [
  { key: 'today', label: 'Өнөөдөр', days: 1 },
  { key: 'week', label: '7 хоног', days: 7 },
  { key: 'month', label: '30 хоног', days: 30 },
] as const;
export type BehaviorRangeKey = (typeof BEHAVIOR_RANGES)[number]['key'];

export function rangeDays(key: BehaviorRangeKey): number {
  return BEHAVIOR_RANGES.find((r) => r.key === key)?.days ?? 7;
}

export interface BehaviorSummary {
  total_sessions: number;
  avg_session_sec: number;
  total_pin_opens: number;
  total_navigate_clicks: number;
  pin_to_nav_rate_pct: number;
  total_reports_opened: number;
  total_reports_submitted: number;
  heatmap_off_count: number;
  heatmap_on_count: number;
  active_devices: number;
}

export interface TesterScorecard {
  device_suffix: string;
  user_label: string | null;
  active_days: number;
  sessions: number;
  avg_session_sec: number;
  navigate_clicks: number;
  pin_opens: number;
  reports_submitted: number;
  top_filter: string | null;
  last_seen_at: string | null;
}

export interface FeedEvent {
  device_suffix: string;
  user_label: string | null;
  event_name: string;
  target_id: string | null;
  target_category?: string | null;
  duration_sec: number | null;
  created_at: string;
}

export interface BehaviorStats {
  summary: BehaviorSummary;
  top_filters: { filter_id: string; clicks: number; unique_devices: number }[];
  top_pins: { target_id: string; target_category: string | null; opens: number; navigate_clicks: number }[];
  tab_usage: Record<string, number>;
  tester_scorecards: TesterScorecard[];
  recent_feed: FeedEvent[];
}

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : 0);
const str = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);
const list = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object') : []);

/** RPC-ийн JSON-ыг найдвартай хэлбэрт оруулна: дутуу талбар 0 / хоосон болно — UI хэзээ ч унахгүй. */
export function normalizeBehaviorStats(json: unknown): BehaviorStats {
  const o = (json && typeof json === 'object' ? json : {}) as Record<string, unknown>;
  const s = (o.summary && typeof o.summary === 'object' ? o.summary : {}) as Record<string, unknown>;
  const tabs = (o.tab_usage && typeof o.tab_usage === 'object' && !Array.isArray(o.tab_usage) ? o.tab_usage : {}) as Record<string, unknown>;
  return {
    summary: {
      total_sessions: num(s.total_sessions),
      avg_session_sec: num(s.avg_session_sec),
      total_pin_opens: num(s.total_pin_opens),
      total_navigate_clicks: num(s.total_navigate_clicks),
      pin_to_nav_rate_pct: num(s.pin_to_nav_rate_pct),
      total_reports_opened: num(s.total_reports_opened),
      total_reports_submitted: num(s.total_reports_submitted),
      heatmap_off_count: num(s.heatmap_off_count),
      heatmap_on_count: num(s.heatmap_on_count),
      active_devices: num(s.active_devices),
    },
    top_filters: list(o.top_filters).map((r) => ({ filter_id: str(r.filter_id) ?? '—', clicks: num(r.clicks), unique_devices: num(r.unique_devices) })),
    top_pins: list(o.top_pins).map((r) => ({ target_id: str(r.target_id) ?? '—', target_category: str(r.target_category), opens: num(r.opens), navigate_clicks: num(r.navigate_clicks) })),
    tab_usage: Object.fromEntries(Object.entries(tabs).map(([k, v]) => [k, num(v)])),
    tester_scorecards: list(o.tester_scorecards).map((r) => ({
      device_suffix: str(r.device_suffix) ?? '????',
      user_label: str(r.user_label),
      active_days: num(r.active_days),
      sessions: num(r.sessions),
      avg_session_sec: num(r.avg_session_sec),
      navigate_clicks: num(r.navigate_clicks),
      pin_opens: num(r.pin_opens),
      reports_submitted: num(r.reports_submitted),
      top_filter: str(r.top_filter),
      last_seen_at: str(r.last_seen_at),
    })),
    recent_feed: list(o.recent_feed).map((r) => ({
      device_suffix: str(r.device_suffix) ?? '????',
      user_label: str(r.user_label),
      event_name: str(r.event_name) ?? '',
      target_id: str(r.target_id),
      target_category: str(r.target_category),
      duration_sec: r.duration_sec === null || r.duration_sec === undefined ? null : num(r.duration_sec),
      created_at: str(r.created_at) ?? '',
    })),
  };
}

/** «45 сек» · «4 мин 12 сек» · «1 цаг 5 мин»; 0 / тодорхойгүй бол «—». */
export function fmtSessionDuration(sec: number | null | undefined): string {
  if (!sec || !Number.isFinite(sec) || sec <= 0) return '—';
  const s = Math.round(sec);
  if (s < 60) return `${s} сек`;
  const m = Math.floor(s / 60);
  if (m < 60) return s % 60 ? `${m} мин ${s % 60} сек` : `${m} мин`;
  const h = Math.floor(m / 60);
  return m % 60 ? `${h} цаг ${m % 60} мин` : `${h} цаг`;
}

/** Нарийн нүдэнд: «45с» · «5м 12с» · «1ц 5м». */
export function fmtSessionShort(sec: number | null | undefined): string {
  if (!sec || !Number.isFinite(sec) || sec <= 0) return '—';
  const s = Math.round(sec);
  if (s < 60) return `${s}с`;
  const m = Math.floor(s / 60);
  if (m < 60) return s % 60 ? `${m}м ${s % 60}с` : `${m}м`;
  return m % 60 ? `${Math.floor(m / 60)}ц ${m % 60}м` : `${Math.floor(m / 60)}ц`;
}

/** Хувь: 0 хуваагчтай бол 0. */
export function pct(part: number, whole: number): number {
  return whole > 0 ? Math.round((part / whole) * 100) : 0;
}

/** «Бат» (нэртэй бол) эсвэл «#41d0» (төхөөрөмжийн сүүлийн 4 тэмдэгт). */
export function testerName(t: { device_suffix: string; user_label: string | null }): string {
  return t.user_label ?? `#${t.device_suffix}`;
}

export const TAB_LABEL: Record<string, string> = { radar: 'Радар', delivery: 'Хүргэлт', chat: 'Чат', schedule: 'Хуваарь', shift: 'Ээлж' };
export const FILTER_LABEL: Record<string, string> = {
  all: 'Бүгд',
  hot: 'Дуудлага их',
  event: 'Эвент',
  hub: 'Буудал',
  night_market: 'Шөнө/Зах',
  medical: 'Эмнэлэг',
  traffic: 'Түгжрэл',
  utility: '24ц',
};
const SHIFT_LABEL: Record<string, string> = { start: 'Ээлж эхлүүлсэн', end: 'Ээлж дуусгасан', trip: 'Аяллын орлого бичсэн', fuel: 'Шатахууны зардал бичсэн', undo: 'Сүүлийн бичилтийг буцаасан' };

export const tabLabel = (id: string | null) => (id ? (TAB_LABEL[id] ?? id) : '—');
export const filterLabel = (id: string | null) => (id ? (FILTER_LABEL[id] ?? id) : '—');

/** Нэг үйлдлийг уншигдахуйц монгол өгүүлбэр болгоно: «Тэнгис пин нээсэн», «Эвент шүүлтүүр дарсан». */
export function describeEvent(e: Pick<FeedEvent, 'event_name' | 'target_id' | 'duration_sec'>): string {
  const t = e.target_id;
  switch (e.event_name) {
    case 'session_start':
      return 'Апп нээсэн';
    case 'session_end':
      return e.duration_sec ? `Апп хаасан (${fmtSessionDuration(e.duration_sec)})` : 'Апп хаасан';
    case 'tab_view':
      return `${tabLabel(t)} таб руу орсон`;
    case 'filter_click':
      return `${filterLabel(t)} шүүлтүүр дарсан`;
    case 'pin_open':
      return `${t ?? 'Цэг'} пин нээсэн`;
    case 'navigate_click':
      return t ? `${t} рүү Очих дарсан` : 'Очих дарсан';
    case 'heatmap_toggle':
      return t === 'off' ? 'Нягтаршлыг унтраасан' : 'Нягтаршлыг асаасан';
    case 'report_open':
      return 'Мэдээлэл оруулах цонх нээсэн';
    case 'report_submit':
      return t ? `Мэдээлэл илгээсэн (${t})` : 'Мэдээлэл илгээсэн';
    case 'verify_click':
      return t ? `${t} — «Хүн байна уу?» хариулсан` : '«Хүн байна уу?» хариулсан';
    case 'shift_action':
      return (t && SHIFT_LABEL[t]) ?? 'Ээлжийн үйлдэл';
    default:
      return e.event_name;
  }
}

/** «Дөнгөж сая» · «2 мин өмнө» · «3 цаг өмнө» · «2 өдрийн өмнө». */
export function agoText(createdAt: string | number, now: number): string {
  const at = typeof createdAt === 'number' ? createdAt : Date.parse(createdAt);
  if (!Number.isFinite(at)) return '';
  const min = Math.floor((now - at) / 60_000);
  if (min < 1) return 'Дөнгөж сая';
  if (min < 60) return `${min} мин өмнө`;
  if (min < 1440) return `${Math.floor(min / 60)} цаг өмнө`;
  return `${Math.floor(min / 1440)} өдрийн өмнө`;
}

export interface FeedLine {
  key: string;
  who: string;
  text: string;
  ago: string;
  /** «Очих» дарсан мөр — эрхэм зорилго биелсэн үйлдэл. */
  navigated: boolean;
}

/** Нэг цэгийг нээгээд «Очих» дарсныг нэг мөр болгох хугацааны дээд зөрүү. */
export const FEED_MERGE_MS = 10 * 60_000;

/**
 * Сүүлийн үйлдлийн урсгал (шинэ нь дээр). Нэг туршигч нэг цэгийг нээгээд удалгүй «Очих» дарсан бол
 * хоёр мөрийг «Тэнгис пин нээсэн → Очих дарсан» гэж нийлүүлнэ.
 */
export function buildFeed(events: FeedEvent[], now: number): FeedLine[] {
  const sorted = [...events].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  const used = new Set<number>();
  const lines: FeedLine[] = [];
  sorted.forEach((e, i) => {
    if (used.has(i)) return;
    let text = describeEvent(e);
    if (e.event_name === 'navigate_click' && e.target_id) {
      // Шинэ нь дээр эрэмбэлэгдсэн тул тохирох pin_open нь доор (хуучин талд) байна.
      const j = sorted.findIndex(
        (p, k) =>
          k > i &&
          !used.has(k) &&
          p.event_name === 'pin_open' &&
          p.device_suffix === e.device_suffix &&
          p.target_id === e.target_id &&
          Date.parse(e.created_at) - Date.parse(p.created_at) <= FEED_MERGE_MS,
      );
      if (j !== -1) {
        used.add(j);
        text = `${e.target_id} пин нээсэн → Очих дарсан`;
      }
    }
    lines.push({ key: `${e.created_at}:${i}`, who: testerName(e), text, ago: agoText(e.created_at, now), navigated: e.event_name === 'navigate_click' });
  });
  return lines;
}

/** Эрэмбэлсэн баганын өргөн (%) — хамгийн их утга 100%, 0-ээс их утга дор хаяж 4%. */
export function barWidth(value: number, max: number): number {
  if (value <= 0 || max <= 0) return 0;
  return Math.max(4, Math.round((value / max) * 100));
}
