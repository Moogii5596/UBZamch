import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { elevateByConfirmations } from '../shared/liveSignals';
import {
  ANSWER_COOLDOWN_MIN,
  PROMPT_RADIUS_M,
  accuracyVerdict,
  confirmationText,
  confirmedYesCounts,
  delayFlightFor,
  delayText,
  hitRate,
  localSummary,
  noReportsFor,
  parseReportSummary,
  promptKey,
  shouldPrompt,
  shouldPromptNow,
  type PromptCheck,
} from '../shared/crowdReports';

const MIN = 60_000;
const NOW = Date.parse('2026-11-28T20:00:00+08:00');
const TARGET = { lat: 47.9096, lng: 106.8835 }; // UG Arena
const metersNorth = (m: number) => ({ lat: TARGET.lat + m / 111_195, lng: TARGET.lng });
const intent = { targetId: 'lm:4:47.9096,106.8835', expiresAt: NOW + 20 * MIN, ...TARGET };
const check = (patch: Partial<PromptCheck>): PromptCheck => ({ intent, pos: metersNorth(100), now: NOW, answeredAt: {}, promptedKeys: new Set(), ...patch });

describe('shouldPrompt', () => {
  it('asks within ~300 m of the target of an active intent', () => {
    expect(shouldPrompt(check({ pos: metersNorth(PROMPT_RADIUS_M - 10) }))).toBe(true);
    expect(shouldPrompt(check({ pos: metersNorth(PROMPT_RADIUS_M + 30) }))).toBe(false);
  });

  it('never asks without an active intent or without GPS', () => {
    expect(shouldPrompt(check({ intent: null }))).toBe(false);
    expect(shouldPrompt(check({ intent: { ...intent, expiresAt: NOW } }))).toBe(false);
    expect(shouldPrompt(check({ pos: null }))).toBe(false);
  });

  it('asks once per intent and not again within the hour after answering', () => {
    expect(shouldPrompt(check({ promptedKeys: new Set([promptKey(intent)]) }))).toBe(false);
    expect(shouldPrompt(check({ answeredAt: { [intent.targetId]: NOW - 30 * MIN } }))).toBe(false);
    expect(shouldPrompt(check({ answeredAt: { [intent.targetId]: NOW - ANSWER_COOLDOWN_MIN * MIN } }))).toBe(true);
  });
});

describe('delayFlightFor', () => {
  const flights = [
    { flightNo: 'MGL502', scheduledAt: NOW + 35 * MIN },
    { flightNo: 'KAL2045', scheduledAt: NOW - 10 * MIN },
    { flightNo: 'MGL224', scheduledAt: NOW + 200 * MIN },
  ];
  it('prefers the flight the driver tapped when it is in the window', () => {
    expect(delayFlightFor(flights, NOW, 'MGL502')).toBe('MGL502');
  });
  it('otherwise takes the flight scheduled closest to now', () => {
    expect(delayFlightFor(flights, NOW)).toBe('KAL2045');
    expect(delayFlightFor(flights, NOW, 'MGL224')).toBe('KAL2045'); // дарсан нислэг цонхноос гадуур
  });
  it('returns null when no flight is near, so the button is hidden', () => {
    expect(delayFlightFor([{ flightNo: 'MGL224', scheduledAt: NOW + 200 * MIN }], NOW)).toBeNull();
    expect(delayFlightFor([], NOW)).toBeNull();
  });
});

describe('summary parsing and wording', () => {
  const at = new Date(NOW - 10 * MIN).toISOString();
  const summary = parseReportSummary({ ok: true, targets: { 'zone:a': { yes: 3, no: 1, last_at: at }, 'zone:b': { yes: 0, no: 2, last_at: at } }, delays: { MGL502: { n: 2, last_at: at } } })!;

  it('parses aggregates only', () => {
    expect(summary.targets.get('zone:a')).toEqual({ yes: 3, no: 1, lastAt: NOW - 10 * MIN });
    expect(summary.delays.get('MGL502')).toEqual({ n: 2, lastAt: NOW - 10 * MIN });
    expect(parseReportSummary({ ok: false })).toBeNull();
    expect(parseReportSummary(null)).toBeNull();
  });

  it('formats the card line from the majority', () => {
    expect(confirmationText(summary.targets.get('zone:a'))).toBe('3 жолооч баталсан');
    expect(confirmationText(summary.targets.get('zone:b'))).toBe('Хүн байхгүй гэж 2 жолооч мэдээлсэн');
    expect(confirmationText({ yes: 1, no: 1 })).toBe('1 жолооч баталсан');
    expect(confirmationText(undefined)).toBeNull();
  });

  it('formats the flight row and hides delay reports older than 60 minutes', () => {
    expect(delayText(summary.delays.get('MGL502'), NOW)).toBe('2 жолооч саатсан гэж мэдээлсэн · 10 мин өмнө');
    expect(delayText({ n: 2, lastAt: NOW - 61 * MIN }, NOW)).toBeNull();
    expect(delayText({ n: 1, lastAt: NOW - 20_000 }, NOW)).toBe('1 жолооч саатсан гэж мэдээлсэн · дөнгөж сая');
  });

  it('feeds "Байхгүй" counts to the top-3 penalty', () => {
    expect(noReportsFor(summary, 'zone:b')).toBe(2);
    expect(noReportsFor(summary, 'zone:none')).toBe(0);
    expect(noReportsFor(summary, null)).toBe(0);
  });
});

describe('localSummary (demo mode, same windows as the server)', () => {
  it('counts yes/no for 30 minutes and delays for 60 minutes', () => {
    const s = localSummary(
      [
        { targetId: 'zone:a', answer: 'yes', flightNo: null, at: NOW - 5 * MIN },
        { targetId: 'zone:a', answer: 'no', flightNo: null, at: NOW - 31 * MIN },
        { targetId: 'hub:airport', answer: 'delayed', flightNo: 'MGL502', at: NOW - 45 * MIN },
        { targetId: 'hub:airport', answer: 'delayed', flightNo: 'KAL2045', at: NOW - 61 * MIN },
      ],
      NOW,
    );
    expect(s.targets.get('zone:a')).toEqual({ yes: 1, no: 0, lastAt: NOW - 5 * MIN });
    expect([...s.delays.keys()]).toEqual(['MGL502']);
  });
});

describe('admin accuracy helpers', () => {
  it('computes the hit rate and a verdict', () => {
    expect(hitRate({ yes: 3, no: 1 })).toBe(75);
    expect(hitRate({ yes: 0, no: 0 })).toBeNull();
    expect(accuracyVerdict({ yes: 1, no: 1 })).toBe('few');
    expect(accuracyVerdict({ yes: 1, no: 4 })).toBe('overestimated');
    expect(accuracyVerdict({ yes: 4, no: 1 })).toBe('ok');
  });
});

describe('migration 0023 contract', () => {
  const code = readFileSync(new URL('../supabase/migrations/0023_ubzamch_crowd_reports.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '');

  it('keeps the table closed: RLS on, no policies, no table grants, no view', () => {
    expect(code).toMatch(/alter table public\.ubzamch_crowd_reports enable row level security/);
    expect(code).toMatch(/revoke all on public\.ubzamch_crowd_reports from public, anon, authenticated/);
    expect(code).not.toMatch(/create policy/i);
    expect(code).not.toMatch(/grant select[^;]*ubzamch_crowd_reports/i);
    expect(code).not.toMatch(/create view/i);
  });

  it('one answer per device per target per hour; 30 min for yes/no, 60 min for delays', () => {
    expect(code).toMatch(/device_hash = p_device_hash and target_id = v_target and created_at > now\(\) - interval '1 hour'/);
    expect(code).toMatch(/answer in \('yes', 'no'\) and created_at > now\(\) - interval '30 minutes'/);
    expect(code).toMatch(/answer = 'delayed' and created_at > now\(\) - interval '60 minutes'/);
  });

  it('never returns device hashes from public RPCs; admin RPC needs the PIN', () => {
    const summary = code.slice(code.indexOf('create function public.ubzamch_crowd_report_summary'), code.indexOf('create function public.ubzamch_admin_crowd_accuracy'));
    expect(summary).not.toMatch(/'device_hash'|device_hash,/);
    const admin = code.slice(code.indexOf('create function public.ubzamch_admin_crowd_accuracy'), code.indexOf('revoke all on function'));
    expect(admin).toMatch(/ubzamch_admin_check\(p_pin\)/);
    expect(admin).not.toMatch(/'device_hash'|,\s*device_hash\s*,/);
  });

  it('restricts "Нислэг саатсан" to the airport with a flight number', () => {
    expect(code).toMatch(/check \(answer <> 'delayed' or \(target_id = 'hub:airport' and flight_no is not null\)\)/);
  });

  it('uses only CREATE / ALTER / INSERT / UPDATE', () => {
    expect(code).not.toMatch(/\b(delete|drop|truncate)\b/i);
  });
});

describe('"Байна" drives the "Жолооч нар баталлаа" state (replaces the old "Үнэн байна" button)', () => {
  const summary = parseReportSummary({
    ok: true,
    targets: {
      'zone:two-yes': { yes: 2, no: 0, last_at: new Date(NOW).toISOString() },
      'zone:one-yes': { yes: 1, no: 0, last_at: new Date(NOW).toISOString() },
      'zone:disputed': { yes: 2, no: 3, last_at: new Date(NOW).toISOString() },
    },
    delays: {},
  })!;
  const pins = ['zone:two-yes', 'zone:one-yes', 'zone:disputed', 'zone:none'].map((id) => ({ id, state: 'idle' as const }));

  it('counts "Байна" only when "Байхгүй" is not the majority', () => {
    expect(confirmedYesCounts(summary)).toEqual(new Map([['zone:two-yes', 2], ['zone:one-yes', 1]]));
  });

  it('turns a calm pin green at two or more confirmations', () => {
    const out = elevateByConfirmations(pins, confirmedYesCounts(summary));
    expect(out.map((p) => [p.id, p.state, p.driverConfirmed])).toEqual([
      ['zone:two-yes', 'peak', true],
      ['zone:one-yes', 'idle', false],
      ['zone:disputed', 'idle', false],
      ['zone:none', 'idle', false],
    ]);
  });
});

describe('shouldPromptNow — only when the driver is stopped (driving safety)', () => {
  const KMH = 1 / 3.6;
  const sample = (secAgo: number, metersN: number, speedKmh: number | null) => ({
    t: NOW - secAgo * 1000, lat: TARGET.lat + metersN / 111_195, lng: TARGET.lng, speed: speedKmh === null ? null : speedKmh * KMH, accuracy: 10,
  });

  it('waits while the driver is still moving inside the 300 m radius', () => {
    const driving = [sample(20, 400, 30), sample(12, 250, 30), sample(6, 150, 25), sample(0, 90, 20)];
    expect(shouldPrompt(check({ pos: metersNorth(90) }))).toBe(true); // ойрхон, гэхдээ…
    expect(shouldPromptNow(check({ pos: metersNorth(90) }), driving)).toBe(false); // …явж байна
  });

  it('asks once the driver has stopped (speed under 8 km/h for 10 s)', () => {
    const parked = [sample(20, 120, 15), sample(11, 100, 3), sample(5, 100, 0), sample(0, 100, 0)];
    expect(shouldPromptNow(check({ pos: metersNorth(100) }), parked)).toBe(true);
  });

  it('asks once there is no meaningful movement for 15 s, even without speed data', () => {
    const still = [sample(16, 100, null), sample(8, 105, null), sample(0, 98, null)];
    expect(shouldPromptNow(check({ pos: metersNorth(98) }), still)).toBe(true);
  });

  it('never asks at speed, even right next to the target', () => {
    const passing = [sample(16, 40, null), sample(8, 30, null), sample(0, 20, 45)];
    expect(shouldPromptNow(check({ pos: metersNorth(20) }), passing)).toBe(false);
  });

  it('never asks without GPS samples', () => {
    expect(shouldPromptNow(check({}), [])).toBe(false);
  });
});
