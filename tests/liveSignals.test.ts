import { describe, expect, it } from 'vitest';
import {
  CONFIRMED_TEXT,
  CONFIRM_THRESHOLD,
  SIGNAL_META,
  activeSignals,
  confirmationCounts,
  elevateByConfirmations,
  extendedExpiry,
  mapSignals,
  rowToSignal,
  signalMinutesLeft,
  type LiveSignal,
} from '../shared/liveSignals';
import { DEFAULT_TRANSPORT_SCHEDULES, buildHubPins } from '../shared/transportHubs';
import { buildVenuePins, radarStatusText } from '../shared/venueRadar';

const NOW = Date.parse('2026-11-28T12:00:00+08:00');
const MIN = 60_000;
let seq = 0;
const sig = (patch: Partial<LiveSignal>): LiveSignal => ({
  id: `s${++seq}`, type: 'surge', targetId: null, title: 'Хүн бужигнаж байна', note: null, lat: 47.918, lng: 106.917,
  confirmations: 1, createdAt: NOW - 5 * MIN, expiresAt: NOW + 25 * MIN, ...patch,
});
const confirm = (targetId: string, agoMin: number): LiveSignal =>
  sig({ type: 'venue_confirm', targetId, createdAt: NOW - agoMin * MIN, expiresAt: NOW + (30 - agoMin) * MIN });

describe('live signal expiry filtering', () => {
  const fresh = sig({ type: 'surge' });
  const traffic = sig({ type: 'traffic', createdAt: NOW - 40 * MIN, expiresAt: NOW + 5 * MIN });
  const expired = sig({ type: 'parking', createdAt: NOW - 31 * MIN, expiresAt: NOW - 1 * MIN });
  const justExpired = sig({ type: 'surge', createdAt: NOW - 30 * MIN, expiresAt: NOW });
  const vote = confirm('lm:1', 3);

  it('keeps only signals whose expires_at is in the future', () => {
    expect(activeSignals([fresh, traffic, expired, justExpired, vote], NOW)).toEqual([fresh, traffic, vote]);
    expect(activeSignals([fresh, traffic], NOW + 6 * MIN)).toEqual([fresh]);
    expect(activeSignals([fresh, traffic], NOW + 26 * MIN)).toEqual([]);
  });

  it('map pins exclude confirmation rows and expired signals, newest first', () => {
    expect(mapSignals([traffic, vote, expired, fresh], NOW).map((s) => s.id)).toEqual([fresh.id, traffic.id]);
  });

  it('surge and parking live 30 min, traffic 45 min', () => {
    expect([SIGNAL_META.surge.ttlMin, SIGNAL_META.parking.ttlMin, SIGNAL_META.traffic.ttlMin]).toEqual([30, 30, 45]);
    expect(signalMinutesLeft(traffic, NOW)).toBe(5);
    expect(signalMinutesLeft(expired, NOW)).toBe(0);
  });

  it('an upvote adds 10 min but never past 60 min after creation, and never shortens', () => {
    const created = NOW - 20 * MIN;
    expect(extendedExpiry({ createdAt: created, expiresAt: created + 30 * MIN })).toBe(created + 40 * MIN);
    expect(extendedExpiry({ createdAt: created, expiresAt: created + 55 * MIN })).toBe(created + 60 * MIN);
    expect(extendedExpiry({ createdAt: created, expiresAt: created + 60 * MIN })).toBe(created + 60 * MIN);
  });

  it('parses database rows and drops malformed ones', () => {
    const row = { id: 'a', signal_type: 'traffic', target_id: null, title: 'Зам хаасан / Түгжрэл', note: 'Энхтайвны гүүр', lat: 47.9, lng: 106.9, confirmations: 3, created_at: '2026-11-28T03:50:00Z', expires_at: '2026-11-28T04:35:00Z' };
    expect(rowToSignal(row)).toMatchObject({ type: 'traffic', note: 'Энхтайвны гүүр', confirmations: 3, createdAt: NOW - 10 * MIN, expiresAt: NOW + 35 * MIN });
    expect(rowToSignal({ ...row, signal_type: 'party' })).toBeNull();
    expect(rowToSignal({ ...row, expires_at: 'soon' })).toBeNull();
  });
});

describe('shared 30-minute confirmation counter', () => {
  it('counts confirmations per target within the last 30 minutes only', () => {
    const counts = confirmationCounts(
      [confirm('lm:1', 2), confirm('lm:1', 29), confirm('lm:1', 31), confirm('hub:vokzal', 10), sig({ type: 'surge', targetId: 'lm:1' })],
      NOW,
    );
    expect(counts.get('lm:1')).toBe(2);
    expect(counts.get('hub:vokzal')).toBe(1);
    expect(counts.get('zone:x')).toBeUndefined();
  });
});

describe('≥ 2 driver confirmations elevate an idle pin to an active pulse', () => {
  const venues = buildVenuePins([], NOW); // эвентгүй → бүгд тайван
  const target = venues[0];

  it('threshold is 2', () => {
    expect(CONFIRM_THRESHOLD).toBe(2);
  });

  it('one confirmation shows the count but keeps the venue idle', () => {
    const [v] = elevateByConfirmations([target], confirmationCounts([confirm(target.id, 5)], NOW));
    expect(v).toMatchObject({ state: 'idle', confirmCount: 1, driverConfirmed: false });
  });

  it('two confirmations within 30 min turn an idle venue green', () => {
    const counts = confirmationCounts([confirm(target.id, 5), confirm(target.id, 20)], NOW);
    const elevated = elevateByConfirmations(venues, counts);
    const v = elevated.find((x) => x.id === target.id)!;
    expect(v).toMatchObject({ state: 'peak', confirmCount: 2, driverConfirmed: true });
    expect(radarStatusText(v, NOW)).toBe('Жолооч нар баталлаа · Хүн их байна');
    expect(CONFIRMED_TEXT).toBe('Жолооч нар баталлаа · Хүн их байна');
    // Бусад газар хөндөгдөөгүй.
    expect(elevated.filter((x) => x.state !== 'idle')).toHaveLength(1);
  });

  it('drops back to idle once a confirmation ages out of the 30-minute window', () => {
    const votes = [confirm(target.id, 5), confirm(target.id, 28)];
    const later = NOW + 3 * MIN; // хоёр дахь нь 31 минутын өмнөх болно
    const [v] = elevateByConfirmations([target], confirmationCounts(votes, later));
    expect(v).toMatchObject({ state: 'idle', confirmCount: 1, driverConfirmed: false });
  });

  it('also elevates an idle transport hub', () => {
    const hubs = buildHubPins(DEFAULT_TRANSPORT_SCHEDULES, NOW);
    const vokzal = hubs.find((h) => h.hub.id === 'vokzal')!;
    expect(vokzal.state).toBe('idle');
    const counts = confirmationCounts([confirm('hub:vokzal', 1), confirm('hub:vokzal', 2), confirm('hub:vokzal', 3)], NOW);
    expect(elevateByConfirmations(hubs, counts).find((h) => h.hub.id === 'vokzal')).toMatchObject({ state: 'peak', confirmCount: 3, driverConfirmed: true });
  });

  it('does not change a pin that is already amber or green', () => {
    const ending = buildVenuePins([{ id: 'e', title: 'Тоглолт', venue: 'UB Palace', lat: 47.9154, lng: 106.8669, endsAt: NOW + 20 * MIN, crowd: 2000 }], NOW);
    const surging = ending.find((v) => v.state === 'surge')!;
    const [v] = elevateByConfirmations([surging], confirmationCounts([confirm(surging.id, 1), confirm(surging.id, 2)], NOW));
    expect(v).toMatchObject({ state: 'surge', confirmCount: 2, driverConfirmed: false });
  });
});
