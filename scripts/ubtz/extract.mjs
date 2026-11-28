/**
 * eticket.ubtz.mn-ээс хадгалсан JSON хариунаас Улаанбаатарт ИРЭХ галт тэрэгнүүдийг ялгаж,
 * өдөр бүр ижил үү эсвэл гарагаас хамаардаг уу гэдгийг шинжилнэ.
 *
 * Сайтын API-ийн бүтэц урьдчилж тодорхойгүй тул түлхүүрийн нэрээр (train/arrival/station/ирэх …)
 * таамаглаж уншина. Таарахгүй бол capture-ийн түүхий JSON-ыг хараад KEY_PATTERNS-ийг засна.
 */

export const KEY_PATTERNS = {
  trainNo: /(train|galt|tereg|галт|тэрэг).*(no|num|code|name|дугаар)|^(train|train_?id|trainno|no|number|дугаар)$/i,
  arrTime: /arriv|irekh|ireh|ирэх|ирэлт|end_?(time|date)|to_?(time|date)|finish/i,
  depTime: /depart|yavakh|yavah|явах|хөдлөх|start_?(time|date)|from_?(time|date)|begin/i,
  toStation: /^(to|dest|destination|arr.*(station|name)|end.*(station|name)|to_?(station|name)|ирэх.*өртөө)/i,
  fromStation: /^(from|origin|source|dep.*(station|name)|start.*(station|name)|from_?(station|name)|явах.*өртөө)/i,
  station: /^(station|station_?name|stop|stop_?name|name|өртөө)$/i,
};

const UB_RE = /улаанбаатар|ulaanbaatar|ulan\s*bator|^уб$|^ub$/i;
const TIME_RE = /(?:^|[T\s])([01]?\d|2[0-3]):([0-5]\d)(?::\d{2})?/;
const DATE_RE = /(20\d{2})[-./](\d{1,2})[-./](\d{1,2})/;

export const isUb = (s) => typeof s === 'string' && UB_RE.test(s.trim());

/** "06:30", "2026-11-29T06:30:00", "2026.11.29 06:30" → { time: "06:30", date: "2026-11-29" | null } */
export function parseTime(v) {
  if (typeof v !== 'string') return null;
  const t = v.match(TIME_RE);
  if (!t) return null;
  const d = v.match(DATE_RE);
  return { time: `${t[1].padStart(2, '0')}:${t[2]}`, date: d ? isoDate(d) : null };
}

export function parseDate(v) {
  if (typeof v !== 'string') return null;
  const d = v.match(DATE_RE);
  return d ? isoDate(d) : null;
}

const isoDate = (m) => `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;

/** 1 = Даваа … 7 = Ням */
export function weekday(isoDateStr) {
  const d = new Date(`${isoDateStr}T12:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

export const WEEKDAY_MN = ['', 'Даваа', 'Мягмар', 'Лхагва', 'Пүрэв', 'Баасан', 'Бямба', 'Ням'];

function scalars(obj) {
  const out = [];
  for (const [k, v] of Object.entries(obj)) {
    if (typeof v === 'string' || typeof v === 'number') out.push([k, String(v)]);
  }
  return out;
}

function pick(entries, re, accept = () => true) {
  for (const [k, v] of entries) if (re.test(k) && accept(v)) return v;
  return null;
}

/**
 * Нэг хариуны JSON-ыг гүн рүү нь алхаж мөр гаргана. Хоёр хэлбэрийг таньдаг:
 *  (a) аяллын мөр: { train_no, from, to: "Улаанбаатар", arrival_time }
 *  (b) зогсоолын мөр: { station: "Улаанбаатар", arrival: "06:30" } — галт тэрэгний дугаарыг эцэг объектоос авна.
 */
export function extractFromBody(body, ctx = {}) {
  const rows = [];
  const walk = (node, inherited) => {
    if (Array.isArray(node)) {
      for (const n of node) walk(n, inherited);
      return;
    }
    if (!node || typeof node !== 'object') return;
    const e = scalars(node);
    const trainNo = pick(e, KEY_PATTERNS.trainNo, (v) => /\d/.test(v) && v.length <= 20) ?? inherited.trainNo;
    const from = pick(e, KEY_PATTERNS.fromStation, (v) => !parseTime(v)) ?? inherited.from;
    const ownDate = pick(e, /date|огноо|өдөр/i, (v) => !!parseDate(v));
    const date = (ownDate && parseDate(ownDate)) ?? inherited.date;
    const next = { trainNo, from, date };

    const arr = parseTime(pick(e, KEY_PATTERNS.arrTime, (v) => !!parseTime(v)));
    const dep = parseTime(pick(e, KEY_PATTERNS.depTime, (v) => !!parseTime(v)));
    const to = pick(e, KEY_PATTERNS.toStation, (v) => !parseTime(v));
    const station = pick(e, KEY_PATTERNS.station, (v) => !parseTime(v));

    if (arr && (isUb(to) || isUb(station))) {
      rows.push({
        date: arr.date ?? date ?? ctx.searchDate ?? null,
        trainNo: trainNo ?? null,
        from: isUb(station) && !to ? from ?? null : from ?? null,
        to: 'Улаанбаатар',
        depTime: isUb(station) ? null : dep?.time ?? null,
        arrTime: arr.time,
        source: ctx.url ?? null,
      });
    }
    for (const v of Object.values(node)) if (v && typeof v === 'object') walk(v, next);
  };
  walk(body, { date: ctx.searchDate ?? null });
  return rows;
}

/** capture-ийн бүртгэлүүд ({ url, postData, body }) → давхардалгүй мөрүүд. */
export function extractAll(captures) {
  const seen = new Set();
  const rows = [];
  for (const c of captures) {
    const searchDate = parseDate(c.url ?? '') ?? parseDate(c.postData ?? '');
    for (const r of extractFromBody(c.body, { url: c.url, searchDate })) {
      const key = `${r.date}|${r.trainNo}|${r.arrTime}|${r.from}`;
      if (seen.has(key)) continue;
      seen.add(key);
      rows.push(r);
    }
  }
  return rows.sort((a, b) => `${a.date}${a.arrTime}`.localeCompare(`${b.date}${b.arrTime}`));
}

/**
 * Галт тэрэг бүрээр: аль огноонуудад явсан, ирэх цаг тогтмол уу, ямар хэв маяг (өдөр бүр / гарагаар / тэгш-сондгой).
 * «Хайсан огноо» = ямар нэг мөр гарсан огноонууд — хайсан ч хоосон гарсан өдрийг мэдэх боломжгүй тул
 * дүгнэлт нь хайсан өдрүүдийнхээ хүрээнд л үнэн.
 */
export function analyze(rows) {
  const dated = rows.filter((r) => r.date);
  const allDates = [...new Set(dated.map((r) => r.date))].sort();
  const byTrain = new Map();
  for (const r of dated) {
    const k = r.trainNo ?? `(дугааргүй) ${r.from ?? ''}`.trim();
    if (!byTrain.has(k)) byTrain.set(k, []);
    byTrain.get(k).push(r);
  }
  const trains = [...byTrain.entries()].map(([trainNo, rs]) => {
    const dates = [...new Set(rs.map((r) => r.date))].sort();
    const times = [...new Set(rs.map((r) => r.arrTime))].sort();
    const weekdays = [...new Set(dates.map(weekday))].sort((a, b) => a - b);
    const missing = allDates.filter((d) => !dates.includes(d));
    let pattern;
    if (missing.length === 0) pattern = 'Хайсан бүх өдөр явсан (өдөр бүр)';
    else if (dates.every((d) => Number(d.slice(8)) % 2 === 0) && dates.length > 1) pattern = 'Зөвхөн тэгш өдөр';
    else if (dates.every((d) => Number(d.slice(8)) % 2 === 1) && dates.length > 1) pattern = 'Зөвхөн сондгой өдөр';
    else {
      const noRunDays = new Set(missing.map(weekday));
      const clean = weekdays.every((w) => !noRunDays.has(w));
      pattern = clean
        ? `Гарагаар: ${weekdays.map((w) => WEEKDAY_MN[w]).join(', ')}`
        : 'Тогтмол бус (нэг гарагт заримдаа явж, заримдаа явахгүй)';
    }
    return {
      trainNo,
      from: [...new Set(rs.map((r) => r.from).filter(Boolean))].join(' / ') || null,
      arrTimes: times,
      timeStable: times.length === 1,
      dates,
      weekdays,
      pattern,
    };
  });
  trains.sort((a, b) => a.arrTimes[0].localeCompare(b.arrTimes[0]));
  return { dates: allDates, trains, undated: rows.length - dated.length };
}

export function toCsv(rows) {
  const cols = ['date', 'trainNo', 'from', 'to', 'depTime', 'arrTime', 'source'];
  const esc = (v) => (v == null ? '' : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  return [cols.join(','), ...rows.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\n') + '\n';
}

export function toMarkdown(result, rowCount) {
  const { dates, trains, undated } = result;
  const lines = ['# УБ-т ирэх галт тэрэгний хуваарь (eticket.ubtz.mn)', ''];
  if (rowCount === 0) {
    lines.push('Хуваарийн мөр олдсонгүй. Хадгалсан JSON файлуудыг нээж түлхүүрийн нэрсийг хараад',
      '`scripts/ubtz/extract.mjs` доторх KEY_PATTERNS-ийг тааруулна уу.');
    return lines.join('\n') + '\n';
  }
  lines.push(`Хайсан огноо (${dates.length}): ${dates.map((d) => `${d} (${WEEKDAY_MN[weekday(d)]})`).join(', ')}`, '');
  if (undated) lines.push(`Огноогүй ${undated} мөрийг шинжилгээнд оруулаагүй (rows.csv-д байгаа).`, '');
  lines.push('| Галт тэрэг | Хаанаас | УБ-т ирэх | Цаг тогтмол уу | Явсан өдөр | Хэв маяг |', '|---|---|---|---|---|---|');
  for (const t of trains) {
    lines.push(`| ${t.trainNo} | ${t.from ?? '—'} | ${t.arrTimes.join(', ')} | ${t.timeStable ? 'Тийм' : 'Үгүй — өдрөөс хамаарна'} | ${t.dates.length}/${dates.length} | ${t.pattern} |`);
  }
  const daily = trains.filter((t) => t.pattern.startsWith('Хайсан бүх өдөр') && t.timeStable).length;
  lines.push('', '## Дүгнэлт', '',
    `- ${trains.length} галт тэрэгнээс ${daily} нь хайсан бүх өдөр ижил цагт ирсэн.`,
    `- ${trains.length - daily} нь гараг/огноо эсвэл цагийн хувьд өөрчлөгддөг.`,
    dates.length < 14 ? `- Анхаар: зөвхөн ${dates.length} өдөр хайсан. Гарагийн хэв маягийг баттай тогтоохын тулд 14+ өдөр хайгаарай.` : '- 14+ өдрийн өгөгдөлд үндэслэсэн.');
  return lines.join('\n') + '\n';
}
