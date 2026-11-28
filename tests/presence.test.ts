import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildHeartbeat, deviceType, isAdminPath, isOnline, percent, presenceTab, seenAgo, shouldPingOnResume, shouldSendHeartbeat, userLabel } from '../shared/presence';

const sql = readFileSync(new URL('../supabase/migrations/0016_ubzamch_active_sessions.sql', import.meta.url), 'utf8');
const NOW = Date.parse('2026-11-28T16:00:00+08:00');
const PHONE_UA = 'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36';
const DESKTOP_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0 Safari/537.36';

describe('heartbeat is never sent from /admin', () => {
  it('detects the admin path', () => {
    for (const p of ['/admin', '/admin/', '/admin/users']) expect(isAdminPath(p)).toBe(true);
    for (const p of ['/', '', '/administrator', '/x/admin']) expect(isAdminPath(p)).toBe(false);
  });

  it('sends only from the driver app while the page is visible', () => {
    expect(shouldSendHeartbeat('/', 'visible')).toBe(true);
    expect(shouldSendHeartbeat('/', 'hidden')).toBe(false);
    expect(shouldSendHeartbeat('/admin', 'visible')).toBe(false);
    expect(shouldSendHeartbeat('/admin/', 'visible')).toBe(false);
  });

  it('pings immediately when returning after more than 30 s hidden', () => {
    expect(shouldPingOnResume(NOW - 31_000, NOW)).toBe(true);
    expect(shouldPingOnResume(NOW - 30_000, NOW)).toBe(false);
    expect(shouldPingOnResume(NOW - 5_000, NOW)).toBe(false);
    expect(shouldPingOnResume(null, NOW)).toBe(false);
  });
});

describe('heartbeat payload', () => {
  const base = { deviceHash: 'a'.repeat(32), appTab: 'map', gps: null as { lat: number; lng: number } | null, isPwa: false, userAgent: PHONE_UA, viewportWidth: 390 };

  it('maps app tabs to dashboard tabs', () => {
    expect(['map', 'pickup', 'chat', 'schedule', 'shift', 'settings'].map(presenceTab)).toEqual(['radar', 'delivery', 'chat', 'schedule', 'shift', 'other']);
  });

  it('reports an anonymous visitor as a guest with no identity', () => {
    expect(buildHeartbeat({ ...base, profile: null })).toEqual({
      p_device_hash: 'a'.repeat(32), p_is_logged_in: false, p_user_id: null, p_user_label: null,
      p_current_tab: 'radar', p_has_gps: false, p_is_pwa: false, p_device_type: 'mobile', p_zone_id: null, p_zone_label: null,
    });
  });

  it('reports a signed-in driver with a masked label — never the full phone number', () => {
    const hb = buildHeartbeat({ ...base, appTab: 'pickup', gps: { lat: 47.9188, lng: 106.9176 }, isPwa: true, profile: { id: 'p-1', full_name: 'Бат Дорж', phone: '99112233' } });
    expect(hb).toMatchObject({ p_is_logged_in: true, p_user_id: 'p-1', p_user_label: 'Бат · ••••2233', p_current_tab: 'delivery', p_has_gps: true, p_is_pwa: true });
    expect(JSON.stringify(hb)).not.toContain('99112233');
    expect(Object.keys(hb).some((k) => /lat|lng/.test(k))).toBe(false); // координат илгээгдэхгүй
  });

  it('masks labels', () => {
    expect(userLabel('Сараа', '88001234')).toBe('Сараа · ••••1234');
    expect(userLabel('', '88001234')).toBe('••••1234');
    expect(userLabel('Сараа', null)).toBe('Сараа');
    expect(userLabel(null, null)).toBeNull();
  });

  it('detects device type from the user agent, then the viewport', () => {
    expect(deviceType(PHONE_UA, 1200)).toBe('mobile');
    expect(deviceType(DESKTOP_UA, 1440)).toBe('desktop');
    expect(deviceType(DESKTOP_UA, 500)).toBe('mobile');
  });
});

describe('dashboard helpers', () => {
  it('online means seen within the last 3 minutes', () => {
    expect(isOnline(new Date(NOW - 60_000).toISOString(), NOW)).toBe(true);
    expect(isOnline(new Date(NOW - 180_000).toISOString(), NOW)).toBe(true);
    expect(isOnline(new Date(NOW - 181_000).toISOString(), NOW)).toBe(false);
    expect(isOnline('nope', NOW)).toBe(false);
  });

  it('formats last-seen and percentages', () => {
    expect(seenAgo(new Date(NOW - 20_000).toISOString(), NOW)).toBe('Дөнгөж сая');
    expect(seenAgo(new Date(NOW - 4 * 60_000).toISOString(), NOW)).toBe('4 мин өмнө');
    expect(seenAgo(new Date(NOW - 3 * 3_600_000).toISOString(), NOW)).toBe('3 цаг өмнө');
    expect(percent(3, 12)).toBe(25);
    expect(percent(0, 0)).toBe(0);
  });
});

describe('migration 0016', () => {
  const code = sql.replace(/--.*$/gm, '');

  it('keeps one row per device via UPSERT and has no DELETE / DROP / TRUNCATE', () => {
    expect(code).toContain('device_hash text primary key');
    expect(code).toContain('on conflict (device_hash) do update');
    expect(code).toContain('session_pings = s.session_pings + 1');
    expect(code).not.toMatch(/\b(delete\s+from|drop\s+|truncate)\b/i);
  });

  it('has RLS on with no SELECT policy, no grants and no API view', () => {
    expect(code).toContain('alter table public.ubzamch_active_sessions enable row level security');
    expect(code).not.toMatch(/create policy/i);
    expect(code).not.toMatch(/grant select/i);
    expect(code).not.toMatch(/create view/i);
    expect(code).toContain('revoke all on public.ubzamch_active_sessions from public, anon, authenticated');
  });

  it('protects the stats with the shared admin PIN helper and masks device ids', () => {
    expect(code).toContain('v_err text := public.ubzamch_admin_check(p_pin)');
    expect(code).toContain("'#' || right(r.device_hash, 4)");
    expect(code).toContain("interval '3 minutes'");
    expect(code).toContain("interval '15 minutes'");
    expect(code).toContain("interval '7 days'");
    expect(code).toContain("(now() at time zone 'Asia/Ulaanbaatar')::date");
  });
});
