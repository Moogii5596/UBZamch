import { describe, expect, it } from 'vitest';
import { parseUsageStats, serializeUsageStats } from '../shared/usageStats';
import { buildHeartbeat } from '../shared/presence';
import { USAGE_TEXT } from '../shared/welcome';

const base = {
  deviceHash: 'dev_usage_aaaaaaaaaa',
  profile: null,
  appTab: 'map',
  gps: { lat: 47.9188, lng: 106.9176 }, // Сүхбаатарын талбай
  isPwa: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 14)',
  viewportWidth: 390,
};

describe('«Хэрэглээний статистик илгээх» setting', () => {
  it('is on by default and only "off" turns it off', () => {
    expect(parseUsageStats(null)).toBe(true);
    expect(parseUsageStats('')).toBe(true);
    expect(parseUsageStats('garbage')).toBe(true);
    expect(parseUsageStats('off')).toBe(false);
    expect(parseUsageStats(serializeUsageStats(true))).toBe(true);
    expect(parseUsageStats(serializeUsageStats(false))).toBe(false);
  });

  it('on: the check-in carries the district-level zone', () => {
    const hb = buildHeartbeat(base);
    expect(hb.p_zone_id).not.toBeNull();
    expect(hb.p_device_hash).toBe(base.deviceHash);
  });

  it('off: the check-in still goes out (daily active counting) but without the zone', () => {
    const hb = buildHeartbeat({ ...base, shareZone: false });
    expect(hb.p_device_hash).toBe(base.deviceHash);
    expect(hb.p_zone_id).toBeNull();
    expect(hb.p_zone_label).toBeNull();
  });

  it('the welcome screen tells drivers where the toggle is', () => {
    expect(USAGE_TEXT).toContain('Хэрэглээний статистик илгээх');
    expect(USAGE_TEXT).toContain('Хуваарь');
  });
});
