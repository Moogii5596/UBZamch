import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AIRPORT_TARGET, INTENT_CHANGES_PER_HOUR, classifySetIntent, headingFor, headingText, intentTargetFor, localCounts, parseIntentCounts } from '../shared/driverIntents';

describe('intentTargetFor', () => {
  it('maps demand targets and sends every flight to the airport', () => {
    expect(intentTargetFor('lm:3:47.9177,106.9422')).toBe('lm:3:47.9177,106.9422');
    expect(intentTargetFor('hub:vokzal')).toBe('hub:vokzal');
    expect(intentTargetFor('zone:night-seoul')).toBe('zone:night-seoul');
    expect(intentTargetFor('sig:0f5e')).toBe('sig:0f5e');
    expect(intentTargetFor('flight:abc@1795880000000')).toBe(AIRPORT_TARGET);
  });

  it('ignores non-demand pins (24h spots, demo reports) and oversized ids', () => {
    expect(intentTargetFor('3f2a9c1e-0000-4000-8000-000000000000')).toBeNull();
    expect(intentTargetFor('ev-ubpalace')).toBeNull();
    expect(intentTargetFor(`custom:${'x'.repeat(300)}`)).toBeNull();
  });
});

describe('parseIntentCounts', () => {
  it('reads the aggregate map', () => {
    expect(parseIntentCounts({ ok: true, counts: { 'hub:airport': 3, 'zone:a': 1 } })).toEqual(new Map([['hub:airport', 3], ['zone:a', 1]]));
  });
  it('rejects bad payloads so the caller keeps the last known counts', () => {
    expect(parseIntentCounts(null)).toBeNull();
    expect(parseIntentCounts({ ok: false })).toBeNull();
    expect(parseIntentCounts({ ok: true, counts: [] })).toBeNull();
  });
  it('drops non-positive or non-integer values', () => {
    expect(parseIntentCounts({ ok: true, counts: { a: 0, b: -1, c: 1.5, d: '2', e: 2 } })).toEqual(new Map([['e', 2]]));
  });
});

describe('headingFor / headingText', () => {
  const counts = new Map([['hub:airport', 4], ['zone:x', 1]]);
  it('looks up flights under the airport target', () => {
    expect(headingFor(counts, 'flight:any@1')).toBe(4);
    expect(headingFor(counts, 'zone:x')).toBe(1);
    expect(headingFor(counts, 'zone:none')).toBe(0);
    expect(headingFor(counts, 'not-a-target')).toBe(0);
  });
  it('formats the card line', () => {
    expect(headingText(3)).toBe('3 жолооч явж байна');
    expect(headingText(0)).toBe('Одоогоор тийшээ явж буй жолооч алга');
  });
});

describe('localCounts (demo mode, same rules as the server)', () => {
  it('counts only this device, once, until it expires', () => {
    expect(localCounts({ targetId: 'zone:x', expiresAt: 2_000 }, 1_000)).toEqual(new Map([['zone:x', 1]]));
    expect(localCounts({ targetId: 'zone:x', expiresAt: 1_000 }, 1_000)).toEqual(new Map());
    expect(localCounts(null, 1_000)).toEqual(new Map());
  });
});

describe('migration 0021 contract', () => {
  const sql = readFileSync(new URL('../supabase/migrations/0021_ubzamch_driver_intents.sql', import.meta.url), 'utf8');
  const code = sql.replace(/--.*$/gm, '');

  it('one row per device: device_hash is the primary key and writes upsert on it', () => {
    expect(code).toMatch(/device_hash text primary key/);
    expect(code).toMatch(/on conflict \(device_hash\) do update/);
    expect(code).toMatch(/now\(\) \+ interval '30 minutes'/);
  });

  it('RLS on, no policies and no table grants for clients', () => {
    expect(code).toMatch(/alter table public\.ubzamch_driver_intents enable row level security/);
    expect(code).toMatch(/revoke all on public\.ubzamch_driver_intents from public, anon, authenticated/);
    expect(code).not.toMatch(/create policy/i);
    expect(code).not.toMatch(/grant select[^;]*ubzamch_driver_intents/i);
    expect(code).not.toMatch(/create view/i);
  });

  it('counts only active rows and never returns device hashes', () => {
    const counts = code.slice(code.indexOf('create function public.ubzamch_intent_counts'), code.indexOf('revoke all on function'));
    expect(counts).toMatch(/security definer/);
    expect(counts).toMatch(/expires_at > now\(\)/);
    expect(counts).not.toMatch(/'device_hash'|device_hash,|select \*/);
    const setIntent = code.slice(code.indexOf('create function public.ubzamch_set_intent'), code.indexOf('create function public.ubzamch_intent_counts'));
    expect(setIntent).not.toMatch(/'device_hash'/);
  });

  it('uses only CREATE / ALTER / INSERT / UPDATE (no DELETE, DROP, TRUNCATE)', () => {
    expect(code).not.toMatch(/\b(delete|drop|truncate)\b/i);
  });
});

describe('classifySetIntent (rate limit, migration 0022)', () => {
  it('separates success, the per-device limit and network failures', () => {
    expect(classifySetIntent({ ok: true, count: 2 }, null)).toBe('ok');
    expect(classifySetIntent({ ok: false, rate_limited: true, error: '…' }, null)).toBe('limited');
    expect(classifySetIntent({ ok: false, error: 'Цэг тодорхойгүй байна' }, null)).toBe('failed');
    expect(classifySetIntent(null, { message: 'network' })).toBe('failed');
  });

  it('matches the limit in migration 0022 and limits per device only (no IP)', () => {
    const sql = readFileSync(new URL('../supabase/migrations/0022_ubzamch_intent_rate_limit.sql', import.meta.url), 'utf8');
    const code = sql.replace(/--.*$/gm, '');
    expect(INTENT_CHANGES_PER_HOUR).toBe(10);
    expect(code).toMatch(/v_limit constant int := 10/);
    expect(code).toMatch(/interval '1 hour'/);
    expect(code).not.toMatch(/inet_client_addr|x-forwarded-for|request\.headers|\bip\b/i);
    expect(code).not.toMatch(/\b(delete|drop|truncate)\b/i);
  });
});
