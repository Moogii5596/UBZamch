/**
 * TaxiUrtuu өгөгдлийн давхарга.
 *
 * UI зөвхөн энэ файлын async функцүүдийг дуудна. Одоогоор seed өгөгдөл +
 * localStorage дээр ажиллаж байгаа; дараа нь функцүүдийн дотор талыг
 * Supabase-ийн query-ээр солиход UI-г өөрчлөх шаардлагагүй.
 */
import { applyEventOverrides } from '../../shared/pinOverrides';
import { currentPinOverrides } from './pinOverrides';
import type {
  Flight,
  NewReport,
  Pin,
  ReportType,
  Shift,
  ShiftEntry,
  Train,
  UBEvent,
} from '../types';
import { supabase, supabaseConfigError } from '../lib/supabase';
import { DEFAULT_TRANSPORT_SCHEDULES, DEFAULT_VOKZAL_TRAINS, nextArrival, rowToSchedule, type TransportRow, type TransportSchedule } from '../../shared/transportHubs';
import type { UbWeather } from '../../shared/weather';

const MIN = 60_000;
const KEYS = {
  reports: 'ubz.reports.v1',
  confirmCounts: 'ubz.confirmCounts.v1',
  confirmedIds: 'ubz.confirmedIds.v1',
  shift: 'ubz.shift.v1',
  lastReportAt: 'ubz.lastReportAt.v1',
} as const;

/** Хоёр мэдээллийн хоорондох хамгийн бага зай — санамсаргүй давхар илгээлтээс сэргийлнэ. */
const REPORT_COOLDOWN = 60_000;

/** Хэрэглэгчийн мэдээлэл 3 цагийн дараа хуучирна. */
const REPORT_TTL = 180 * MIN;
/** Эвент дууссанаас хойш 30 минут «тарж байна» гэж харагдана. */
export const EVENT_EXIT_WINDOW = 30 * MIN;

/** Апп нээгдсэн мөч — seed цагууд үүнээс харьцангуй тооцогдоно. */
const ANCHOR = Date.now();

// ---------- localStorage туслахууд ----------

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Хадгалах зай дүүрсэн / private mode — чимээгүй алгасна.
  }
}

function uid(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

// ---------- Seed: эвентүүд ----------

interface EventSeed extends Omit<UBEvent, 'endsAt'> {
  endsInMin: number;
}

const EVENT_SEEDS: EventSeed[] = [
  {
    id: 'ev-ubpalace',
    name: 'Хуримын ёслол, хүлээн авалт',
    venue: 'UB Palace',
    lat: 47.9154,
    lng: 106.8669,
    crowd: 1200,
    endsInMin: -4,
    tip: 'Зочид хэсэг хэсгээрээ гарна. Баруун талын зогсоол дээр хүлээвэл амар.',
  },
  {
    id: 'ev-ugarena',
    name: 'Сагсан бөмбөгийн дээд лиг: финалын тоглолт',
    venue: 'UG Arena',
    lat: 47.9096,
    lng: 106.8835,
    crowd: 3500,
    endsInMin: 20,
    tip: 'Тоглолт тарахад Нарны зам түгжирнэ. 10 минутын өмнө урд хаалган дээр очоорой.',
  },
  {
    id: 'ev-buh',
    name: 'Үндэсний бөхийн барилдаан',
    venue: 'Бөхийн өргөө',
    lat: 47.9177,
    lng: 106.9422,
    crowd: 2500,
    endsInMin: 45,
    tip: 'Ахмад настай үзэгч олон — хороолол, гэр хороолол руу холын дуудлага гарна.',
  },
  {
    id: 'ev-steppe',
    name: 'Өвлийн их тоглолт — Live концерт',
    venue: 'AIC Steppe Arena',
    lat: 47.8475,
    lng: 106.7931,
    crowd: 8000,
    endsInMin: 90,
    tip: 'Хотоос хол тул үнэ өндөр. Дуусахаас 20 минутын өмнө очихгүй бол Яармагийн зам бөглөрнө.',
  },
  {
    id: 'ev-soyol',
    name: 'Сонгодог урлагийн үдэш',
    venue: 'Соёлын төв өргөө',
    lat: 47.9192,
    lng: 106.9195,
    crowd: 1800,
    endsInMin: 180,
    tip: 'Талбайн зүүн талд зогсож болно. Ойрын зайн дуудлага давамгай.',
  },
  {
    id: 'ev-shangrila',
    name: 'Байгууллагын шинэ жилийн үдэшлэг',
    venue: 'Шангри-Ла / Central Tower бүс',
    lat: 47.9116,
    lng: 106.9242,
    crowd: 900,
    endsInMin: 270,
    tip: 'Шөнө орой тарна. Согтуу зорчигч олон тул тооцоогоо урьдчилж тохироорой.',
  },
];

function buildEvents(): UBEvent[] {
  return EVENT_SEEDS.map(({ endsInMin, ...rest }) => ({
    ...rest,
    endsAt: ANCHOR + endsInMin * MIN,
  }));
}

// ---------- Seed: радарын цэгүүд ----------

type PinSeed = Omit<Pin, 'createdAt' | 'confirmedByMe' | 'source'> & { agoMin: number };

const PIN_SEEDS: PinSeed[] = [
  {
    id: 'p-ikhdelguur',
    name: 'Улсын их дэлгүүр',
    category: 'hot',
    demand: 'high',
    tip: 'Урд хаалганы зогсоол дээр дуудлага тасрахгүй. Цүнхтэй худалдан авагч олон.',
    lat: 47.917,
    lng: 106.906,
    agoMin: 6,
    confirmations: 14,
  },
  {
    id: 'p-shangrila',
    name: 'Шангри-Ла молл',
    category: 'hot',
    demand: 'high',
    tip: 'Кино тарах цагаар зорчигч бөөнөөрөө гарна. Хойд хаалга руу ойрт.',
    lat: 47.9128,
    lng: 106.9218,
    agoMin: 11,
    confirmations: 9,
  },
  {
    id: 'p-34',
    name: '3,4-р хороолол — Гранд плаза',
    category: 'hot',
    demand: 'medium',
    tip: 'Орой ажил тарсны дараа хороолол дотор богино дуудлага их.',
    lat: 47.923,
    lng: 106.879,
    agoMin: 18,
    confirmations: 6,
  },
  {
    id: 'p-zaisan',
    name: 'Зайсан — Хилл цогцолбор',
    category: 'hot',
    demand: 'medium',
    tip: 'Ресторан, кофе шопоос төв рүү буцах дуудлага. Буцахдаа хоосон явахгүй.',
    lat: 47.888,
    lng: 106.915,
    agoMin: 24,
    confirmations: 5,
  },
  {
    id: 'p-narantuul',
    name: 'Нарантуул зах',
    category: 'hot',
    demand: 'medium',
    tip: 'Ачаатай зорчигч олон — тээшээ чөлөөлж очоорой. 18 цагаас өмнө.',
    lat: 47.909,
    lng: 106.948,
    agoMin: 33,
    confirmations: 7,
  },
  {
    id: 'p-dragon',
    name: 'Драгон төв — авто вокзал',
    category: 'hot',
    demand: 'high',
    tip: 'Орон нутгийн автобус ирэх бүрд хот руу холын дуудлага гарна.',
    lat: 47.913,
    lng: 106.828,
    agoMin: 9,
    confirmations: 11,
  },
  {
    id: 'p-seoul',
    name: 'Сөүлийн гудамж — паб, клубууд',
    category: 'hot',
    demand: 'high',
    tip: 'Шөнө 00:00–04:00 цагт хамгийн их дуудлагатай бүс. Хос, бүлгээрээ гарна.',
    lat: 47.9152,
    lng: 106.9105,
    agoMin: 4,
    confirmations: 21,
  },
  {
    id: 'p-baruun4',
    name: 'Баруун 4 зам',
    category: 'traffic',
    demand: 'high',
    tip: 'Уулзвар бөглөрсөн. Гандангийн дэнж эсвэл Нарны замаар тойрвол хурдан.',
    lat: 47.915,
    lng: 106.893,
    agoMin: 7,
    confirmations: 17,
  },
  {
    id: 'p-zuun4',
    name: 'Зүүн 4 зам',
    category: 'traffic',
    demand: 'high',
    tip: 'Энхтайваны өргөн чөлөө зүүн тийш удаан. Их тойруугаар явсан нь дээр.',
    lat: 47.918,
    lng: 106.933,
    agoMin: 13,
    confirmations: 12,
  },
  {
    id: 'p-guur',
    name: 'Энхтайваны гүүр',
    category: 'traffic',
    demand: 'medium',
    tip: 'Гүүрэн дээр урд тийш урсгал удаашралтай. Нарны гүүрээр гарч болно.',
    lat: 47.908,
    lng: 106.913,
    agoMin: 21,
    confirmations: 8,
  },
  {
    id: 'p-24-bayanburd',
    name: '24ц цайны газар — Баянбүрд',
    category: 'late',
    demand: 'medium',
    tip: 'Шөнөжин халуун цай, бууз, хуушуур. Гадаа зогсоол чөлөөтэй, 00-той.',
    lat: 47.9225,
    lng: 106.901,
    agoMin: 42,
    confirmations: 10,
  },
  {
    id: 'p-24-10',
    name: '24ц хоол, 00 — 10-р хороолол',
    category: 'late',
    demand: 'medium',
    tip: 'Жолооч нарын уулздаг цэг. Цэвэр 00, хямд цайны цэстэй.',
    lat: 47.9135,
    lng: 106.871,
    agoMin: 55,
    confirmations: 13,
  },
  {
    id: 'p-24-yarmag',
    name: 'ШТС + 00 — Яармаг',
    category: 'late',
    demand: 'medium',
    tip: 'Нисэх буудал руу явах замд. 24 цагийн дэлгүүр, кофе, 00.',
    lat: 47.872,
    lng: 106.835,
    agoMin: 68,
    confirmations: 6,
  },
];

// ---------- Мэдээллийн төрөл → цэг ----------

const REPORT_TEMPLATES: Record<
  ReportType,
  Pick<Pin, 'category' | 'demand' | 'name' | 'tip'>
> = {
  hot: {
    category: 'hot',
    demand: 'high',
    name: 'Дуудлага тасрахгүй',
    tip: 'Жолоочийн мэдээлэл: энд дуудлага тасрахгүй байна.',
  },
  drivers: {
    category: 'drivers',
    demand: 'low',
    name: 'Жолооч дүүрэн',
    tip: 'Жолоочийн мэдээлэл: сул машин олон байна — өөр бүс рүү яваарай.',
  },
  traffic: {
    category: 'traffic',
    demand: 'high',
    name: 'Зам түгжрэлтэй',
    tip: 'Жолоочийн мэдээлэл: энд зам түгжрэлтэй, тойрч гараарай.',
  },
  late: {
    category: 'late',
    demand: 'medium',
    name: '24ц Хоол / 00',
    tip: 'Жолоочийн мэдээлэл: шөнө ажилладаг хоол / 00 энд байна.',
  },
};

type StoredReport = Omit<Pin, 'confirmations' | 'confirmedByMe'>;

function applyConfirmations<T extends { id: string }>(
  item: T,
  base: number,
): T & { confirmations: number; confirmedByMe: boolean } {
  const counts = read<Record<string, number>>(KEYS.confirmCounts, {});
  const mine = read<string[]>(KEYS.confirmedIds, []);
  return {
    ...item,
    confirmations: base + (counts[item.id] ?? 0),
    confirmedByMe: mine.includes(item.id),
  };
}

// ---------- Supabase: ubzamch_reports ----------

type DbCategory = 'hot' | 'crowded' | 'traffic' | 'pitstop';

interface ReportRow {
  id: string;
  category: DbCategory;
  title: string;
  note: string | null;
  lat: number;
  lng: number;
  confirmations: number;
  created_at: string;
}

const REPORT_COLUMNS = 'id, category, title, note, lat, lng, confirmations, created_at';

const TYPE_TO_DB: Record<ReportType, DbCategory> = {
  hot: 'hot',
  drivers: 'crowded',
  traffic: 'traffic',
  late: 'pitstop',
};

const DB_TO_PIN: Record<DbCategory, Pick<Pin, 'category' | 'demand'>> = {
  hot: { category: 'hot', demand: 'high' },
  crowded: { category: 'drivers', demand: 'low' },
  traffic: { category: 'traffic', demand: 'high' },
  pitstop: { category: 'late', demand: 'medium' },
};

function rowToPin(row: ReportRow): Pin {
  return {
    id: row.id,
    name: row.title,
    ...(DB_TO_PIN[row.category] ?? DB_TO_PIN.hot),
    tip: row.note ?? '',
    lat: row.lat,
    lng: row.lng,
    createdAt: new Date(row.created_at).getTime(),
    confirmations: row.confirmations,
    confirmedByMe: read<string[]>(KEYS.confirmedIds, []).includes(row.id),
    source: 'user',
  };
}

/** Сүүлийн удаа радарын өгөгдлийг Supabase-ээс амжилттай авсан эсэх. */
let live = false;
let liveError: string | null = null;

/** Шууд горимд орж чадаагүй шалтгаан (HTTP код / PostgREST алдаа), эсвэл null. */
export function getLiveError(): string | null {
  return liveError;
}

export function isLive(): boolean {
  return live;
}

/** Дараагийн мэдээлэл оруулах хүртэл үлдсэн секунд (0 бол чөлөөтэй). */
export function reportCooldownLeft(): number {
  const last = read<number>(KEYS.lastReportAt, 0);
  return Math.max(0, Math.ceil((last + REPORT_COOLDOWN - Date.now()) / 1000));
}

/**
 * Радарын цэг шинээр нэмэгдэх / баталгаажих бүрд `onChange` дуудна.
 * Supabase тохируулаагүй бол юу ч хийхгүй. Буцаах функц нь бүртгэлийг цуцална.
 */
export function subscribePins(onChange: () => void): () => void {
  const client = supabase;
  if (!client) return () => {};
  const channel = client
    .channel('ubzamch_reports_feed')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'ubzamch_reports' }, onChange)
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'ubzamch_reports' }, onChange)
    .subscribe();
  return () => {
    void client.removeChannel(channel);
  };
}

// ---------- Нийтийн API ----------

/**
 * Радарын бүх цэг. Supabase холбогдсон бол жолооч нарын шууд мэдээлэл,
 * үгүй бол локал seed + энэ төхөөрөмжийн мэдээлэл. Эвентүүд энд орохгүй — Радар тэдгээрийг
 * газраар нь бүлэглэн (shared/venueRadar.ts) тусдаа давхаргаар зурна.
 */
export async function getPins(): Promise<Pin[]> {
  if (supabase) {
    const { data, error, status } = await supabase
      .from('ubzamch_reports')
      .select(REPORT_COLUMNS)
      .gt('expires_at', new Date().toISOString())
      .order('created_at', { ascending: false })
      .limit(500);
    if (!error && data) {
      live = true;
      liveError = null;
      return (data as ReportRow[]).map(rowToPin);
    }
    liveError = `ubzamch_reports · HTTP ${status || '—'}${error?.code ? ` · ${error.code}` : ''}${error?.message ? ` · ${error.message}` : ''}`.slice(0, 220);
  } else {
    liveError = supabaseConfigError;
  }
  live = false;

  const now = Date.now();
  const seedPins = PIN_SEEDS.map(({ agoMin, confirmations, ...p }) =>
    applyConfirmations(
      { ...p, createdAt: ANCHOR - agoMin * MIN, source: 'seed' as const },
      confirmations,
    ),
  );

  const stored = read<StoredReport[]>(KEYS.reports, []);
  const fresh = stored.filter((r) => now - r.createdAt < REPORT_TTL);
  if (fresh.length !== stored.length) write(KEYS.reports, fresh);
  const userPins = fresh.map((r) => applyConfirmations(r, 1));

  return [...seedPins, ...userPins];
}

export class ReportCooldownError extends Error {
  constructor(public secondsLeft: number) {
    super('report cooldown');
  }
}

/** Жолоочийн шинэ мэдээлэл хадгална. 60 секундын дотор давтвал `ReportCooldownError`. */
export async function addReport(report: NewReport): Promise<Pin> {
  const wait = reportCooldownLeft();
  if (wait > 0) throw new ReportCooldownError(wait);

  const tpl = REPORT_TEMPLATES[report.type];
  const name = report.area ? `${report.area}: ${tpl.name}` : tpl.name;

  if (supabase && live) {
    const { data, error } = await supabase
      .from('ubzamch_reports')
      .insert({
        category: TYPE_TO_DB[report.type],
        title: name,
        note: tpl.tip,
        lat: report.lat,
        lng: report.lng,
      })
      .select(REPORT_COLUMNS)
      .single();
    if (error || !data) throw new Error(error?.message ?? 'insert failed');
    write(KEYS.lastReportAt, Date.now());
    return rowToPin(data as ReportRow);
  }

  const stored: StoredReport = {
    ...tpl,
    id: `u-${uid()}`,
    name,
    lat: report.lat,
    lng: report.lng,
    createdAt: Date.now(),
    source: 'user',
  };
  write(KEYS.reports, [...read<StoredReport[]>(KEYS.reports, []), stored]);
  write(KEYS.lastReportAt, Date.now());
  return applyConfirmations(stored, 1);
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Локал баталгаажуулалтын төлөв (газрын цэг зэрэг сервер дээр тоолуургүй зүйлсэд). */
export function getConfirmState(id: string, base = 0): { count: number; mine: boolean } {
  const counts = read<Record<string, number>>(KEYS.confirmCounts, {});
  return { count: base + (counts[id] ?? 0), mine: read<string[]>(KEYS.confirmedIds, []).includes(id) };
}

/** «Үнэн байна» — нэг төхөөрөмжөөс нэг цэгт нэг удаа. */
export async function confirmPin(id: string): Promise<{ added: boolean }> {
  const mine = read<string[]>(KEYS.confirmedIds, []);
  if (mine.includes(id)) return { added: false };

  if (supabase && live && UUID_RE.test(id)) {
    // Шууд горим: тоолуурыг сервер дээр RPC-ээр нэмнэ (нээлттэй UPDATE эрхгүй).
    const { error } = await supabase.rpc('ubzamch_confirm_report', { report_id: id });
    if (error) throw new Error(error.message);
  } else {
    const counts = read<Record<string, number>>(KEYS.confirmCounts, {});
    counts[id] = (counts[id] ?? 0) + 1;
    write(KEYS.confirmCounts, counts);
  }
  write(KEYS.confirmedIds, [...mine, id]);
  return { added: true };
}

interface EventRow {
  id: string;
  title: string;
  venue: string;
  lat: number;
  lng: number;
  crowd_estimate: number | null;
  starts_at: string | null;
  ends_at: string;
  duration_minutes: number | null;
  category: string | null;
  ticket_url: string | null;
  source: string | null;
  is_demo: boolean;
}

const hhmm = (ms: number) => {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

function rowToEvent(row: EventRow): UBEvent {
  const endsAt = new Date(row.ends_at).getTime();
  const crowd = row.crowd_estimate;
  return {
    // «ev:» угтвар — радарын цэгийн id нь жолоочийн мэдээллийн uuid-тэй холилдохгүй.
    id: `ev:${row.id}`,
    name: row.title,
    venue: row.venue,
    lat: row.lat,
    lng: row.lng,
    crowd,
    endsAt,
    tip: [
      row.category,
      crowd ? `~${crowd.toLocaleString('en-US')} хүн` : null,
      `${hhmm(endsAt)}-д тарна. 10–15 минутын өмнө очвол зорчигчоо түрүүлж авна.`,
    ]
      .filter(Boolean)
      .join(' · '),
    startsAt: row.starts_at ? new Date(row.starts_at).getTime() : undefined,
    durationMin: row.duration_minutes ?? undefined,
    category: row.category ?? undefined,
    ticketUrl: row.ticket_url ?? undefined,
    source: row.source ?? undefined,
  };
}

/** Сүүлийн удаа эвентийг Supabase-ээс бодит (is_demo = false) мөртэй авсан эсэх. */
let eventsLive = false;

export function isEventsLive(): boolean {
  return eventsLive;
}

/**
 * Удахгүй тарах эвентүүд, дуусах цагаар эрэмбэлсэн. `ubzamch_events`-д мөр байвал
 * түүнийг, хүснэгт хоосон эсвэл хүрэхгүй бол локал жишээ өгөгдлийг буцаана.
 */
export async function getEvents(): Promise<UBEvent[]> {
  const now = Date.now();

  if (supabase) {
    const { data, error } = await supabase
      .from('ubzamch_events')
      .select(
        'id, title, venue, lat, lng, crowd_estimate, starts_at, ends_at, duration_minutes, category, ticket_url, source, is_demo',
      )
      .eq('is_active', true)
      .gt('ends_at', new Date(now - EVENT_EXIT_WINDOW).toISOString())
      .order('ends_at', { ascending: true })
      .limit(200);
    if (!error && data && data.length > 0) {
      const rows = data as EventRow[];
      eventsLive = rows.some((r) => !r.is_demo);
      return applyEventOverrides(rows.map(rowToEvent), currentPinOverrides());
    }
  }
  eventsLive = false;

  return applyEventOverrides(
    buildEvents()
      .filter((e) => now - e.endsAt < EVENT_EXIT_WINDOW)
      .sort((a, b) => a.endsAt - b.endsAt),
    currentPinOverrides(),
  );
}

// ---------- Тээврийн зангилаа, цаг агаар ----------

/**
 * Тээврийн зангилааны идэвхтэй хуваарь (вокзал, автобусны буудал, нисэх буудал).
 * Supabase холбогдоогүй / хүрэхгүй бол анхдагч тооцоолсон хуваарийг буцаана.
 */
export async function getTransportSchedules(): Promise<TransportSchedule[]> {
  if (supabase) {
    const { data, error } = await supabase
      .from('ubzamch_transport_schedules')
      .select('id, hub_id, transport_type, label, start_time, end_time, days_of_week, crowd_estimate, demand_level, is_estimated, is_active, notes')
      .eq('is_active', true)
      .limit(300);
    if (!error && data) {
      return (data as TransportRow[]).map(rowToSchedule).filter((s): s is TransportSchedule => s !== null);
    }
  }
  return DEFAULT_TRANSPORT_SCHEDULES;
}

/** /api/weather-ээс УБ-ын одоогийн цаг агаар. Хүрэхгүй бол null (апп цаг агааргүйгээр ажиллана). */
export async function getWeather(): Promise<UbWeather | null> {
  try {
    const res = await fetch('/api/weather', { headers: { accept: 'application/json' } });
    if (!res.ok) return null;
    const body = (await res.json()) as { ok?: boolean; tempC?: unknown; weatherCode?: unknown; observedAt?: unknown };
    if (!body.ok || typeof body.tempC !== 'number' || !Number.isFinite(body.tempC)) return null;
    return {
      tempC: body.tempC,
      weatherCode: typeof body.weatherCode === 'number' ? body.weatherCode : null,
      observedAt: typeof body.observedAt === 'string' ? body.observedAt : null,
    };
  } catch {
    return null;
  }
}

/** Чингис хаан ОУНБ-д буух нислэгүүд (жишээ хуваарь). */
export async function getFlights(): Promise<Flight[]> {
  const at = (m: number) => ANCHOR + m * MIN;
  const flights: Flight[] = [
    {
      id: 'f-om302',
      flightNo: 'OM302',
      airline: 'МИАТ',
      from: 'Сөүл (ICN)',
      eta: at(12),
      status: 'landing',
      tip: 'Ачаа тээш ихтэй зорчигч олон. Том тээштэй машин давуу талтай.',
    },
    {
      id: 'f-ke197',
      flightNo: 'KE197',
      airline: 'Korean Air',
      from: 'Сөүл (ICN)',
      eta: at(55),
      status: 'ontime',
      tip: 'Буусны дараа 30–45 минутад зорчигчид гарч ирнэ.',
    },
    {
      id: 'f-om502',
      flightNo: 'OM502',
      airline: 'МИАТ',
      from: 'Токио (NRT)',
      eta: at(95),
      status: 'ontime',
      tip: 'Жуулчид, оюутнууд — хотын төв, зочид буудал руу.',
    },
    {
      id: 'f-ca901',
      flightNo: 'CA901',
      airline: 'Air China',
      from: 'Бээжин (PEK)',
      eta: at(130),
      status: 'delayed',
      delayMin: 40,
      tip: 'Хоцорсон нислэг — шөнө буувал автобусгүй тул такси л сонголт.',
    },
    {
      id: 'f-tk342',
      flightNo: 'TK342',
      airline: 'Turkish Airlines',
      from: 'Истанбул (IST)',
      eta: at(200),
      status: 'ontime',
      tip: 'Гадаад жуулчин олон. Зочид буудлын хаягийг Google Maps-аар лавлаарай.',
    },
    {
      id: 'f-om298',
      flightNo: 'OM298',
      airline: 'МИАТ',
      from: 'Хонконг (HKG)',
      eta: at(260),
      status: 'ontime',
      tip: 'Бизнес аялагчид — Central Tower, Шангри-Ла орчим руу.',
    },
  ];
  return flights.sort((a, b) => a.eta - b.eta);
}

/** Улаанбаатар өртөөнд ирэх галт тэрэгнүүд — УБТЗ-ийн бодит хуваарь (DEFAULT_VOKZAL_TRAINS) дээрх дараагийн ирэлт. */
const UB_TRAINS: { id: string; trainNo: string; from: string; scheduleId: string }[] = [
  { id: 't-264', trainNo: '№264', from: 'Сүхбаатар · Дархан', scheduleId: 'default:vokzal-264' },
  { id: 't-311', trainNo: '№311', from: 'Эрдэнэт · Дархан', scheduleId: 'default:vokzal-311' },
  { id: 't-285', trainNo: '№285', from: 'Сайншанд · Чойр', scheduleId: 'default:vokzal-285' },
  { id: 't-275', trainNo: '№275', from: 'Замын-Үүд', scheduleId: 'default:vokzal-275' },
  { id: 't-272', trainNo: '№272', from: 'Сүхбаатар · Дархан', scheduleId: 'default:vokzal-272' },
];

export async function getTrains(now: number = Date.now()): Promise<Train[]> {
  const trains: Train[] = [];
  for (const t of UB_TRAINS) {
    const schedule = DEFAULT_VOKZAL_TRAINS.find((s) => s.id === t.scheduleId);
    const eta = schedule ? nextArrival(schedule, now) : null;
    if (eta !== null) trains.push({ id: t.id, trainNo: t.trainNo, from: t.from, eta });
  }
  return trains.sort((a, b) => a.eta - b.eta);
}

// ---------- Ээлж ----------

const EMPTY_SHIFT: Shift = { startedAt: null, endedAt: null, entries: [] };

export async function getShift(): Promise<Shift> {
  return read<Shift>(KEYS.shift, EMPTY_SHIFT);
}

export async function startShift(): Promise<Shift> {
  const shift: Shift = { startedAt: Date.now(), endedAt: null, entries: [] };
  write(KEYS.shift, shift);
  return shift;
}

export async function endShift(): Promise<Shift> {
  const shift = { ...(await getShift()), endedAt: Date.now() };
  write(KEYS.shift, shift);
  return shift;
}

export async function addShiftEntry(type: ShiftEntry['type'], amount: number): Promise<Shift> {
  const current = await getShift();
  const shift: Shift = {
    ...current,
    entries: [...current.entries, { id: uid(), type, amount, at: Date.now() }],
  };
  write(KEYS.shift, shift);
  return shift;
}

export async function removeLastShiftEntry(): Promise<Shift> {
  const current = await getShift();
  const shift: Shift = { ...current, entries: current.entries.slice(0, -1) };
  write(KEYS.shift, shift);
  return shift;
}
