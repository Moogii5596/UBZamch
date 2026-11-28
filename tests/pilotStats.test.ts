import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { barPct, daysSinceFirst, retentionStatus, shortDate, week1RetentionText, type DeviceRetention } from '../shared/pilotStats';

const TODAY = '2026-12-10';
const dev = (patch: Partial<DeviceRetention>): DeviceRetention => ({
  device: '••ab12', label: null, first_day: '2026-11-30', last_day: TODAY, active_days: 5, active_days_after_week1: 2, active_last_7: 2, pwa: true, ...patch,
});

describe('retentionStatus', () => {
  it('is "new" during the first 7 days', () => {
    expect(daysSinceFirst(dev({ first_day: '2026-12-05' }), TODAY)).toBe(5);
    expect(retentionStatus(dev({ first_day: '2026-12-05' }), TODAY)).toBe('new');
  });
  it('kept / dropped / quiet after the first week', () => {
    expect(retentionStatus(dev({}), TODAY)).toBe('kept');
    expect(retentionStatus(dev({ active_last_7: 0, active_days_after_week1: 0, last_day: '2026-12-02' }), TODAY)).toBe('dropped');
    expect(retentionStatus(dev({ first_day: '2026-11-15', active_last_7: 0, active_days_after_week1: 3, last_day: '2026-11-28' }), TODAY)).toBe('quiet');
  });
});

describe('summary helpers', () => {
  it('formats week-1 retention', () => {
    expect(week1RetentionText({ devices_total: 8, active_today: 3, active_7d: 5, eligible_week1: 5, retained_week1: 3 })).toBe('Эхний 7 хоногийн дараа ашигласаар: 3 / 5 (60%)');
    expect(week1RetentionText({ devices_total: 2, active_today: 2, active_7d: 2, eligible_week1: 0, retained_week1: 0 })).toBeNull();
  });
  it('scales bars to the busiest day and formats dates', () => {
    const days = [{ ub_date: '2026-12-09', active: 4, new: 1, returning: 3, pwa: 2 }, { ub_date: '2026-12-10', active: 2, new: 0, returning: 2, pwa: 1 }];
    expect(barPct(4, days)).toBe(100);
    expect(barPct(2, days)).toBe(50);
    expect(barPct(0, [])).toBe(0);
    expect(shortDate('2026-12-09')).toBe('12/09');
  });
});

describe('migration 0024 contract', () => {
  const code = readFileSync(new URL('../supabase/migrations/0024_ubzamch_device_days.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '');
  it('one row per device per UB day, filled by a trigger, closed to clients', () => {
    expect(code).toMatch(/primary key \(ub_date, device_hash\)/);
    expect(code).toMatch(/after insert or update of last_seen_at on public\.ubzamch_active_sessions/);
    expect(code).toMatch(/alter table public\.ubzamch_device_days enable row level security/);
    expect(code).not.toMatch(/create policy/i);
    expect(code).not.toMatch(/grant select[^;]*ubzamch_device_days/i);
  });
  it('admin report needs the PIN and shows only a 4-character device suffix', () => {
    expect(code).toMatch(/ubzamch_admin_check\(p_pin\)/);
    expect(code).toMatch(/'device', '••' \|\| right\(dev\.device_hash, 4\)/);
    expect(code).not.toMatch(/'device_hash'/);
  });
  it('does not change the heartbeat RPC and never deletes', () => {
    expect(code).not.toMatch(/function public\.ubzamch_heartbeat/);
    expect(code).not.toMatch(/\b(delete|drop|truncate)\b/i);
  });
});
