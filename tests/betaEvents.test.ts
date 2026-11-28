import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  BEHAVIOR_RANGES,
  BETA_EVENT_NAMES,
  CONSENT_KEY,
  MAX_BATCH,
  MAX_QUEUE,
  agoText,
  barWidth,
  betaUserLabel,
  buildFeed,
  clampDuration,
  createTelemetry,
  describeEvent,
  filterLabel,
  fmtSessionDuration,
  fmtSessionShort,
  isBetaEventName,
  normalizeBehaviorStats,
  parseConsent,
  pct,
  rangeDays,
  sanitizeEvent,
  shouldAskConsent,
  telemetryEnabled,
  testerName,
  type BetaConsent,
  type BetaEvent,
  type FeedEvent,
} from '../shared/betaEvents';

function harness(opts: { consent: BetaConsent | null; path?: string; fail?: boolean }) {
  const state = { consent: opts.consent, path: opts.path ?? '/', fail: opts.fail ?? false, now: 1_000_000 };
  const sent: { events: BetaEvent[]; urgent: boolean }[] = [];
  const t = createTelemetry({
    enabled: () => telemetryEnabled(state.consent, state.path),
    send: (events, urgent) => {
      if (state.fail) return false;
      sent.push({ events, urgent });
      return true;
    },
    now: () => state.now,
  });
  return { t, sent, state, all: () => sent.flatMap((b) => b.events) };
}

describe('consent', () => {
  it('uses the agreed storage key and accepts only the two known values', () => {
    expect(CONSENT_KEY).toBe('taxiurtuu_beta_consent');
    expect(parseConsent('accepted')).toBe('accepted');
    expect(parseConsent('minimal')).toBe('minimal');
    expect(parseConsent(null)).toBeNull();
    expect(parseConsent('yes')).toBeNull();
  });

  it('enables telemetry only for accepted consent outside /admin', () => {
    expect(telemetryEnabled('accepted', '/')).toBe(true);
    expect(telemetryEnabled('minimal', '/')).toBe(false);
    expect(telemetryEnabled(null, '/')).toBe(false);
    expect(telemetryEnabled('accepted', '/admin')).toBe(false);
    expect(telemetryEnabled('accepted', '/admin/')).toBe(false);
  });

  it('without the consent screen: on by default, still off after an explicit decline and on /admin', () => {
    expect(telemetryEnabled(null, '/', false)).toBe(true);
    expect(telemetryEnabled('accepted', '/', false)).toBe(true);
    expect(telemetryEnabled('minimal', '/', false)).toBe(false);
    expect(telemetryEnabled(null, '/admin', false)).toBe(false);
    expect(telemetryEnabled('accepted', '/admin/', false)).toBe(false);
  });

  it('asks on first visit only, and never on /admin', () => {
    expect(shouldAskConsent(null, '/')).toBe(true);
    expect(shouldAskConsent('accepted', '/')).toBe(false);
    expect(shouldAskConsent('minimal', '/')).toBe(false);
    expect(shouldAskConsent(null, '/admin')).toBe(false);
  });

  it('labels a tester by first name only — never a phone number', () => {
    expect(betaUserLabel('Бат Дорж')).toBe('Бат');
    expect(betaUserLabel('  ')).toBeNull();
    expect(betaUserLabel(null)).toBeNull();
  });
});

describe('telemetry queue — consent gating', () => {
  const drive = (h: ReturnType<typeof harness>) => {
    h.t.visible();
    h.t.track('tab_view', 'radar');
    h.t.track('filter_click', 'event');
    h.t.track('pin_open', 'Тэнгис', 'cinema');
    h.t.track('navigate_click', 'Тэнгис', 'cinema');
    h.state.now += 60_000;
    h.t.hidden();
  };

  it('sends zero events when the driver chose «Бүртгэлгүйгээр үзэх»', async () => {
    const h = harness({ consent: 'minimal' });
    drive(h);
    await h.t.flush();
    expect(h.t.size()).toBe(0);
    expect(h.sent).toEqual([]);
  });

  it('sends zero events before any choice is made', async () => {
    const h = harness({ consent: null });
    drive(h);
    await h.t.flush();
    expect(h.sent).toEqual([]);
  });

  it('sends zero events on /admin even with accepted consent', async () => {
    const h = harness({ consent: 'accepted', path: '/admin' });
    drive(h);
    await h.t.flush();
    expect(h.t.size()).toBe(0);
    expect(h.sent).toEqual([]);
  });

  it('sends the journey when accepted, with an accurate session duration', async () => {
    const h = harness({ consent: 'accepted' });
    drive(h);
    await Promise.resolve();
    expect(h.all().map((e) => e.event_name)).toEqual(['session_start', 'tab_view', 'filter_click', 'pin_open', 'navigate_click', 'session_end']);
    expect(h.all().at(-1)).toEqual({ event_name: 'session_end', target_id: null, target_category: null, duration_sec: 60 });
    expect(h.sent[0].urgent).toBe(true);
  });

  it('drops queued events if consent is withdrawn before the flush', async () => {
    const h = harness({ consent: 'accepted' });
    h.t.track('tab_view', 'radar');
    expect(h.t.size()).toBe(1);
    h.state.consent = 'minimal';
    await h.t.flush();
    expect(h.sent).toEqual([]);
    expect(h.t.size()).toBe(0);
  });
});

describe('telemetry queue — batching and sessions', () => {
  it('only queues on track; nothing is sent until a flush', () => {
    const h = harness({ consent: 'accepted' });
    h.t.track('tab_view', 'radar');
    h.t.track('filter_click', 'hub');
    expect(h.t.size()).toBe(2);
    expect(h.sent).toEqual([]);
  });

  it('splits a flush into batches of at most 20', async () => {
    const h = harness({ consent: 'accepted' });
    for (let i = 0; i < 45; i++) h.t.track('filter_click', `f${i}`);
    await h.t.flush();
    expect(h.sent.map((b) => b.events.length)).toEqual([MAX_BATCH, MAX_BATCH, 5]);
    expect(h.all().map((e) => e.target_id)).toEqual(Array.from({ length: 45 }, (_, i) => `f${i}`));
    expect(h.t.size()).toBe(0);
  });

  it('fails silently and retries on the next flush when offline', async () => {
    const h = harness({ consent: 'accepted', fail: true });
    h.t.track('pin_open', 'Вокзал', 'hub');
    await expect(h.t.flush()).resolves.toBeUndefined();
    expect(h.t.size()).toBe(1);
    h.state.fail = false;
    await h.t.flush();
    expect(h.all()).toEqual([{ event_name: 'pin_open', target_id: 'Вокзал', target_category: 'hub', duration_sec: null }]);
  });

  it('survives a throwing transport and caps memory while offline', async () => {
    const t = createTelemetry({ enabled: () => true, send: () => { throw new Error('network'); }, now: () => 0 });
    for (let i = 0; i < MAX_QUEUE + 50; i++) t.track('filter_click', `f${i}`);
    expect(t.size()).toBe(MAX_QUEUE);
    await expect(t.flush()).resolves.toBeUndefined();
    expect(t.size()).toBe(MAX_QUEUE);
  });

  it('opens one session per visible period and never double-ends it', async () => {
    const h = harness({ consent: 'accepted' });
    h.t.visible();
    h.t.visible();
    h.state.now += 30_000;
    h.t.hidden(); // visibilitychange
    h.t.hidden(); // pagehide right after
    h.state.now += 600_000; // app in background — not counted
    h.t.visible();
    h.state.now += 5_000;
    h.t.hidden();
    await Promise.resolve();
    const names = h.all().map((e) => e.event_name);
    expect(names).toEqual(['session_start', 'session_end', 'session_start', 'session_end']);
    expect(h.all().filter((e) => e.event_name === 'session_end').map((e) => e.duration_sec)).toEqual([30, 5]);
  });
});

describe('event whitelist validation', () => {
  it('matches the server-side check in migration 0019 exactly', () => {
    const sql = readFileSync(new URL('../supabase/migrations/0019_ubzamch_beta_events.sql', import.meta.url), 'utf8');
    const check = sql.match(/event_name text not null check \(event_name in \(([^)]*)\)\)/s);
    expect(check).not.toBeNull();
    const serverNames = [...check![1].matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
    expect(serverNames).toEqual([...BETA_EVENT_NAMES]);
    // Нууцлалын шаардлага: нийтийн SELECT policy байхгүй, DELETE байхгүй.
    expect(sql).not.toMatch(/create policy/i);
    expect(sql).not.toMatch(/\bdelete\b|\bdrop\b|\btruncate\b/i);
  });

  it('accepts the 11 known events and rejects everything else', () => {
    expect(BETA_EVENT_NAMES).toHaveLength(11);
    for (const n of BETA_EVENT_NAMES) expect(isBetaEventName(n)).toBe(true);
    for (const bad of ['gps_position', 'phone', '', 'PIN_OPEN', null, 42, undefined]) expect(isBetaEventName(bad)).toBe(false);
    expect(sanitizeEvent({ event_name: 'gps_position', target_id: '47.9,106.9' })).toBeNull();
  });

  it('never queues an unknown event name', () => {
    const h = harness({ consent: 'accepted' });
    (h.t.track as (n: string) => void)('location_ping');
    expect(h.t.size()).toBe(0);
  });

  it('truncates strings, blanks empties and keeps duration only on session_end', () => {
    const long = 'я'.repeat(200);
    const e = sanitizeEvent({ event_name: 'pin_open', target_id: `  ${long}  `, target_category: long, duration_sec: 50 })!;
    expect(e.target_id).toHaveLength(80);
    expect(e.target_category).toHaveLength(40);
    expect(e.duration_sec).toBeNull();
    expect(sanitizeEvent({ event_name: 'tab_view', target_id: '   ' })!.target_id).toBeNull();
    expect(sanitizeEvent({ event_name: 'tab_view', target_id: { lat: 47.9 } })!.target_id).toBeNull();
    expect(sanitizeEvent({ event_name: 'session_end', duration_sec: 61.4 })!.duration_sec).toBe(61);
  });

  it('clamps session duration to 1..14400 seconds', () => {
    expect(clampDuration(0.2)).toBe(1);
    expect(clampDuration(99_999)).toBe(14_400);
    expect(clampDuration(Number.NaN)).toBeNull();
    expect(clampDuration('60')).toBeNull();
  });
});

describe('admin behavior stat formatting', () => {
  const NOW = Date.parse('2026-11-28T12:00:00Z');
  const ev = (minAgo: number, patch: Partial<FeedEvent>): FeedEvent => ({
    device_suffix: '41d0', user_label: null, event_name: 'tab_view', target_id: null, target_category: null, duration_sec: null,
    created_at: new Date(NOW - minAgo * 60_000).toISOString(), ...patch,
  });

  it('maps the range toggle to days', () => {
    expect(BEHAVIOR_RANGES.map((r) => r.label)).toEqual(['Өнөөдөр', '7 хоног', '30 хоног']);
    expect([rangeDays('today'), rangeDays('week'), rangeDays('month')]).toEqual([1, 7, 30]);
  });

  it('formats durations, percentages, bars and relative time', () => {
    expect(fmtSessionDuration(0)).toBe('—');
    expect(fmtSessionDuration(45)).toBe('45 сек');
    expect(fmtSessionDuration(252)).toBe('4 мин 12 сек');
    expect(fmtSessionDuration(120)).toBe('2 мин');
    expect(fmtSessionDuration(3900)).toBe('1 цаг 5 мин');
    expect([fmtSessionShort(0), fmtSessionShort(45), fmtSessionShort(312), fmtSessionShort(3900)]).toEqual(['—', '45с', '5м 12с', '1ц 5м']);
    expect(pct(3, 8)).toBe(38);
    expect(pct(5, 0)).toBe(0);
    expect(barWidth(10, 10)).toBe(100);
    expect(barWidth(1, 1000)).toBe(4);
    expect(barWidth(0, 10)).toBe(0);
    expect(agoText(NOW - 20_000, NOW)).toBe('Дөнгөж сая');
    expect(agoText(NOW - 2 * 60_000, NOW)).toBe('2 мин өмнө');
    expect(agoText(NOW - 3 * 3_600_000, NOW)).toBe('3 цаг өмнө');
    expect(agoText(NOW - 2 * 86_400_000, NOW)).toBe('2 өдрийн өмнө');
  });

  it('names a tester by label or device suffix', () => {
    expect(testerName({ device_suffix: '41d0', user_label: null })).toBe('#41d0');
    expect(testerName({ device_suffix: '41d0', user_label: 'Бат' })).toBe('Бат');
    expect(filterLabel('night_market')).toBe('Шөнө/Зах');
    expect(filterLabel('custom')).toBe('custom');
    expect(filterLabel(null)).toBe('—');
  });

  it('describes every whitelisted event in readable Mongolian', () => {
    expect(describeEvent({ event_name: 'pin_open', target_id: 'Тэнгис', duration_sec: null })).toBe('Тэнгис пин нээсэн');
    expect(describeEvent({ event_name: 'navigate_click', target_id: 'Тэнгис', duration_sec: null })).toBe('Тэнгис рүү Очих дарсан');
    expect(describeEvent({ event_name: 'filter_click', target_id: 'event', duration_sec: null })).toBe('Эвент шүүлтүүр дарсан');
    expect(describeEvent({ event_name: 'tab_view', target_id: 'shift', duration_sec: null })).toBe('Ээлж таб руу орсон');
    expect(describeEvent({ event_name: 'session_end', target_id: null, duration_sec: 252 })).toBe('Апп хаасан (4 мин 12 сек)');
    expect(describeEvent({ event_name: 'heatmap_toggle', target_id: 'off', duration_sec: null })).toBe('Нягтаршлыг унтраасан');
    expect(describeEvent({ event_name: 'shift_action', target_id: 'trip', duration_sec: null })).toBe('Аяллын орлого бичсэн');
    for (const n of BETA_EVENT_NAMES) expect(describeEvent({ event_name: n, target_id: null, duration_sec: null })).not.toBe(n);
  });

  it('merges «пин нээсэн → Очих дарсан» for the same tester and pin, newest first', () => {
    const feed = buildFeed(
      [
        ev(10, { event_name: 'session_start' }),
        ev(5, { event_name: 'pin_open', target_id: 'Тэнгис', target_category: 'cinema' }),
        ev(2, { event_name: 'navigate_click', target_id: 'Тэнгис', target_category: 'cinema' }),
        ev(4, { device_suffix: 'ffff', event_name: 'pin_open', target_id: 'Тэнгис' }),
      ],
      NOW,
    );
    expect(feed.map((l) => `${l.who} · ${l.text} · ${l.ago}`)).toEqual([
      '#41d0 · Тэнгис пин нээсэн → Очих дарсан · 2 мин өмнө',
      '#ffff · Тэнгис пин нээсэн · 4 мин өмнө',
      '#41d0 · Апп нээсэн · 10 мин өмнө',
    ]);
    expect(feed[0].navigated).toBe(true);
    expect(feed[1].navigated).toBe(false);
  });

  it('does not merge a navigate with a different pin or a stale open', () => {
    const feed = buildFeed(
      [ev(40, { event_name: 'pin_open', target_id: 'Вокзал' }), ev(1, { event_name: 'navigate_click', target_id: 'Вокзал' }), ev(3, { event_name: 'pin_open', target_id: 'Драгон' })],
      NOW,
    );
    expect(feed.map((l) => l.text)).toEqual(['Вокзал рүү Очих дарсан', 'Драгон пин нээсэн', 'Вокзал пин нээсэн']);
  });

  it('normalises a full RPC payload and tolerates a broken one', () => {
    const stats = normalizeBehaviorStats({
      ok: true,
      summary: { total_sessions: 12, avg_session_sec: '252', total_pin_opens: 20, total_navigate_clicks: 8, pin_to_nav_rate_pct: 40, total_reports_opened: 3, total_reports_submitted: 2, heatmap_off_count: 1, heatmap_on_count: 2, active_devices: 4 },
      top_filters: [{ filter_id: 'event', clicks: 9, unique_devices: 3 }],
      top_pins: [{ target_id: 'Тэнгис', target_category: 'cinema', opens: 6, navigate_clicks: 4 }],
      tab_usage: { radar: 30, shift: 4 },
      tester_scorecards: [{ device_suffix: '41d0', user_label: 'Бат', active_days: 5, sessions: 9, avg_session_sec: 300, navigate_clicks: 6, pin_opens: 11, reports_submitted: 1, top_filter: 'event', last_seen_at: '2026-11-28T11:58:00Z' }],
      recent_feed: [{ device_suffix: '41d0', user_label: null, event_name: 'pin_open', target_id: 'Тэнгис', duration_sec: null, created_at: '2026-11-28T11:58:00Z' }],
    });
    expect(stats.summary).toMatchObject({ total_sessions: 12, avg_session_sec: 252, pin_to_nav_rate_pct: 40, active_devices: 4 });
    expect(stats.top_filters[0]).toEqual({ filter_id: 'event', clicks: 9, unique_devices: 3 });
    expect(stats.top_pins[0]).toEqual({ target_id: 'Тэнгис', target_category: 'cinema', opens: 6, navigate_clicks: 4 });
    expect(stats.tab_usage).toEqual({ radar: 30, shift: 4 });
    expect(stats.tester_scorecards[0]).toMatchObject({ user_label: 'Бат', active_days: 5, top_filter: 'event' });
    expect(stats.recent_feed[0].duration_sec).toBeNull();

    const empty = normalizeBehaviorStats({ summary: null, top_pins: 'oops', tab_usage: [] });
    expect(empty.summary.total_sessions).toBe(0);
    expect(empty.top_pins).toEqual([]);
    expect(empty.tab_usage).toEqual({});
    expect(normalizeBehaviorStats(null).tester_scorecards).toEqual([]);
  });
});
