import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildHeartbeat } from '../shared/presence';
import { haversineKm } from '../shared/topBanner';
import { UB_OTHER_ZONE, UB_ZONES, classifyUbZone } from '../shared/ubZones';

const id = (lat: number, lng: number) => classifyUbZone(lat, lng)?.id ?? null;
/** `from`-оос яг хойш `km` километрт. */
const north = (from: { lat: number; lng: number }, km: number) => ({ lat: from.lat + km / 111.195, lng: from.lng });

describe('zone directory', () => {
  it('has the 15 canonical zones with unique ids', () => {
    expect(UB_ZONES.map((z) => z.id)).toEqual([
      'center', 'khoroolol_34', 'sapporo_10', 'dragon_1kh', 'vokzal', 'zaisan', 'khanuul_120', 'yarmag',
      'bayanmongol', 'sansar_13', 'narantuul', 'officer_botanic', 'zuun_ail_32', 'tavanshar', 'airport_khushig',
    ]);
    expect(UB_ZONES.find((z) => z.id === 'sansar_13')).toEqual({ id: 'sansar_13', label: '13-р хороолол / Сансар', centerLat: 47.9215, centerLng: 106.938, maxRadiusKm: 2.0 });
    expect(UB_ZONES.find((z) => z.id === 'airport_khushig')).toMatchObject({ centerLat: 47.6469, centerLng: 106.8198, maxRadiusKm: 6.0 });
    for (const z of UB_ZONES) expect(z.id).toMatch(/^[a-z0-9_]{2,40}$/); // серверийн шалгалттай таарна
  });

  it('every zone centre classifies to its own zone', () => {
    for (const z of UB_ZONES) expect(classifyUbZone(z.centerLat, z.centerLng)).toEqual({ id: z.id, label: z.label });
  });
});

describe('classifyUbZone: key Ulaanbaatar places', () => {
  const cases: [string, number, number, string][] = [
    ['Сүхбаатарын талбай', 47.9188, 106.9176, 'center'],
    ['Шангри-Ла', 47.9116, 106.9242, 'center'],
    ['3,4-р хороолол (Emart Хороолол)', 47.9238, 106.8675, 'khoroolol_34'],
    ['Саппоро', 47.9144, 106.8548, 'sapporo_10'],
    ['Драгон терминал', 47.9112, 106.8217, 'dragon_1kh'],
    ['Вокзал', 47.9073, 106.8838, 'vokzal'],
    ['Zaisan Hill', 47.8878, 106.9145, 'zaisan'],
    ['120 мянгат', 47.9016, 106.9102, 'khanuul_120'],
    ['Steppe Arena', 47.8475, 106.7931, 'yarmag'],
    ['Энканто', 47.9019, 106.9311, 'bayanmongol'],
    ['13-р хороолол', 47.9163, 106.9372, 'sansar_13'],
    ['Нарантуул зах', 47.9086, 106.9532, 'narantuul'],
    ['Офицеруудын ордон', 47.9167, 106.9735, 'officer_botanic'],
    ['Тэнгэр плаза', 47.9131, 106.9785, 'officer_botanic'],
    ['100 айл', 47.9325, 106.9212, 'zuun_ail_32'],
    ['Толгойт', 47.915, 106.77, 'tavanshar'],
    ['Чингис хаан ОУНБ', 47.6469, 106.8198, 'airport_khushig'],
  ];

  it.each(cases)('%s → %s', (_name, lat, lng, zone) => {
    expect(id(lat, lng)).toBe(zone);
  });

  it('picks the nearest centre where two radii overlap', () => {
    // Төв ба 13-р хороолол / Сансарын хооронд: аль төвд ойр байгаагаар.
    const centre = UB_ZONES.find((z) => z.id === 'center')!;
    const sansar = UB_ZONES.find((z) => z.id === 'sansar_13')!;
    const p = { lat: 47.92, lng: 106.93 };
    const dCentre = haversineKm(p, { lat: centre.centerLat, lng: centre.centerLng });
    const dSansar = haversineKm(p, { lat: sansar.centerLat, lng: sansar.centerLng });
    expect(dCentre).toBeLessThanOrEqual(centre.maxRadiusKm);
    expect(dSansar).toBeLessThanOrEqual(sansar.maxRadiusKm);
    expect(id(p.lat, p.lng)).toBe(dSansar < dCentre ? 'sansar_13' : 'center');
    expect(id(p.lat, p.lng)).toBe('sansar_13');
  });
});

describe('classifyUbZone: boundary fallback and outside UB', () => {
  const airport = { lat: 47.6469, lng: 106.8198 };

  it('falls back to "УБ бусад бүс" just beyond a zone radius', () => {
    const inside = north(airport, 5.9);
    const outside = north(airport, 6.1);
    expect(id(inside.lat, inside.lng)).toBe('airport_khushig');
    expect(classifyUbZone(outside.lat, outside.lng)).toEqual({ id: 'ub_other', label: 'УБ бусад бүс' });
    expect(UB_OTHER_ZONE).toEqual({ id: 'ub_other', label: 'УБ бусад бүс' });
  });

  it('is "ub_other" anywhere inside the UB bounds that no zone covers', () => {
    expect(id(47.77, 107.25)).toBe('ub_other'); // Налайх орчим
    expect(id(48.1, 106.6)).toBe('ub_other');
    expect(id(47.55, 106.45)).toBe('ub_other'); // хүрээний булан
    expect(id(48.15, 107.35)).toBe('ub_other');
  });

  it('returns null outside Ulaanbaatar and for bad input', () => {
    expect(classifyUbZone(49.4868, 105.9228)).toBeNull(); // Дархан
    expect(classifyUbZone(47.54, 106.9)).toBeNull();
    expect(classifyUbZone(48.16, 106.9)).toBeNull();
    expect(classifyUbZone(47.9, 106.44)).toBeNull();
    expect(classifyUbZone(47.9, 107.36)).toBeNull();
    expect(classifyUbZone(37.5665, 126.978)).toBeNull(); // Сөүл
    expect(classifyUbZone(106.9176, 47.9188)).toBeNull(); // lat / lng солигдсон
    expect(classifyUbZone(NaN, 106.9)).toBeNull();
  });
});

describe('privacy: only the zone leaves the browser', () => {
  const base = { deviceHash: 'a'.repeat(32), profile: null, appTab: 'map', isPwa: false, userAgent: 'Android Mobile', viewportWidth: 390 };

  it('sends zone id and label, never coordinates', () => {
    const hb = buildHeartbeat({ ...base, gps: { lat: 47.92351234, lng: 106.87609876 } });
    expect(hb).toMatchObject({ p_has_gps: true, p_zone_id: 'khoroolol_34', p_zone_label: '3,4-р хороолол' });
    const json = JSON.stringify(hb);
    expect(json).not.toContain('47.92');
    expect(json).not.toContain('106.87');
    expect(Object.keys(hb).filter((k) => /lat|lng|lon|coord/.test(k.replace('label', '')))).toEqual([]);
    expect(Object.values(hb).some((v) => typeof v === 'number')).toBe(false);
  });

  it('sends no zone without GPS or outside Ulaanbaatar', () => {
    expect(buildHeartbeat({ ...base, gps: null })).toMatchObject({ p_has_gps: false, p_zone_id: null, p_zone_label: null });
    expect(buildHeartbeat({ ...base, gps: { lat: 49.4868, lng: 105.9228 } })).toMatchObject({ p_has_gps: true, p_zone_id: null, p_zone_label: null });
  });

  it('the classifier result carries no coordinates', () => {
    expect(Object.keys(classifyUbZone(47.9188, 106.9176)!).sort()).toEqual(['id', 'label']);
  });

  it('migration 0017 stores no coordinate columns and has no DELETE / DROP', () => {
    const sql = readFileSync(new URL('../supabase/migrations/0017_ubzamch_zone_presence.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '');
    expect(sql).not.toMatch(/\b(lat|lng|latitude|longitude)\b/i);
    expect(sql).not.toMatch(/\b(delete\s+from|drop\s+|truncate)\b/i);
    expect(sql).toContain('primary key (ub_date, ub_hour, zone_id, device_hash)');
    expect(sql).toContain('alter table public.ubzamch_zone_presence_seen enable row level security');
    expect(sql).not.toMatch(/create policy|grant select|create view/i);
    expect(sql).toContain('v_err text := public.ubzamch_admin_check(p_pin)');
    expect(sql).toContain("when 'night' then array[23, 0, 1, 2, 3, 4, 5]");
    expect(sql).toContain('extract(isodow from v_local)');
  });
});
