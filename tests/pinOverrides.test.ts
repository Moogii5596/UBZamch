import { describe, expect, it } from 'vitest';
import {
  applyEventOverrides,
  applyHubOverrides,
  applyPinOverrides,
  applyZoneOverrides,
  buildPinDirectory,
  fmtLatLng,
  googleMapsUrl,
  inOverrideBounds,
  overrideMap,
  parseLatLng,
  rowToOverride,
  searchPinDirectory,
  upsertOverride,
  type PinOverride,
} from '../shared/pinOverrides';
import { LANDMARKS } from '../shared/venues';
import { DEMAND_ZONES, buildZonePins } from '../shared/demandZones';
import { DEFAULT_TRANSPORT_SCHEDULES, TRANSPORT_HUBS, buildHubPins } from '../shared/transportHubs';
import { DEFAULT_DRIVER_SPOTS } from '../shared/driverSpots';
import { buildVenuePins } from '../shared/venueRadar';

const NOW = Date.parse('2026-11-28T21:40:00+08:00');
const ov = (targetId: string, lat: number, lng: number, category: PinOverride['category'] = 'venue'): PinOverride => ({ targetId, category, name: 'x', lat, lng, updatedAt: null });

describe('rowToOverride', () => {
  it('converts a database row, accepting numeric strings', () => {
    expect(rowToOverride({ target_id: 'hub:vokzal', category: 'hub', name: 'Вокзал', overridden_lat: '47.9081', overridden_lng: 106.8842, updated_at: '2026-11-28T10:00:00Z' })).toEqual({
      targetId: 'hub:vokzal', category: 'hub', name: 'Вокзал', lat: 47.9081, lng: 106.8842, updatedAt: Date.parse('2026-11-28T10:00:00Z'),
    });
  });

  it('rejects unknown categories, missing ids and coordinates outside Ulaanbaatar', () => {
    const row = { target_id: 'x', category: 'venue', name: 'n', overridden_lat: 47.9, overridden_lng: 106.9 };
    expect(rowToOverride(row)).not.toBeNull();
    expect(rowToOverride({ ...row, category: 'planet' })).toBeNull();
    expect(rowToOverride({ ...row, target_id: '' })).toBeNull();
    expect(rowToOverride({ ...row, overridden_lat: 0 })).toBeNull();
    expect(rowToOverride({ ...row, overridden_lng: 'abc' })).toBeNull();
  });

  it('keeps the airport inside the allowed bounds', () => {
    const airport = TRANSPORT_HUBS.find((h) => h.id === 'airport')!;
    expect(inOverrideBounds(airport.lat, airport.lng)).toBe(true);
    expect(inOverrideBounds(47.59, 106.9)).toBe(false);
    expect(inOverrideBounds(Number.NaN, 106.9)).toBe(false);
  });
});

describe('override priority over code-level coordinates', () => {
  it('moves a venue pin and leaves the others untouched (same object)', () => {
    const pins = buildVenuePins([], NOW);
    const target = pins[0];
    const out = applyPinOverrides(pins, overrideMap([ov(target.id, 47.9, 106.9)]));
    expect(out[0]).toMatchObject({ id: target.id, lat: 47.9, lng: 106.9, name: target.name });
    expect(out[1]).toBe(pins[1]);
    expect(applyPinOverrides(pins, new Map())).toBe(pins);
  });

  it('moves a transport hub through its nested hub coordinates', () => {
    const pins = buildHubPins(DEFAULT_TRANSPORT_SCHEDULES, NOW);
    const out = applyHubOverrides(pins, overrideMap([ov('hub:vokzal', 47.9081, 106.8842, 'hub')]));
    const vokzal = out.find((p) => p.id === 'hub:vokzal')!;
    expect([vokzal.hub.lat, vokzal.hub.lng]).toEqual([47.9081, 106.8842]);
    expect(vokzal.hub.name).toBe(pins.find((p) => p.id === 'hub:vokzal')!.hub.name);
    expect(out.find((p) => p.id === 'hub:airport')).toBe(pins.find((p) => p.id === 'hub:airport'));
  });

  it('moves a demand zone, and a zone that reuses a venue follows that venue', () => {
    const pins = buildZonePins(NOW);
    const own = pins.find((p) => !p.zone.landmarkId)!;
    const shared = pins.find((p) => p.zone.landmarkId)!;
    const out = applyZoneOverrides(pins, overrideMap([ov(own.id, 47.95, 106.95, 'zone'), ov(shared.zone.landmarkId!, 47.91, 106.91)]));
    expect(out.find((p) => p.id === own.id)).toMatchObject({ lat: 47.95, lng: 106.95 });
    expect(out.find((p) => p.id === shared.id)).toMatchObject({ lat: 47.91, lng: 106.91 });
    // Бүсийн өөрийн засвар нь газрынхаас давуу.
    const both = applyZoneOverrides(pins, overrideMap([ov(shared.zone.landmarkId!, 47.91, 106.91), ov(shared.id, 47.92, 106.92, 'zone')]));
    expect(both.find((p) => p.id === shared.id)).toMatchObject({ lat: 47.92, lng: 106.92 });
  });

  it('moves a 24/7 driver spot by its id', () => {
    const spot = DEFAULT_DRIVER_SPOTS[0];
    const out = applyPinOverrides(DEFAULT_DRIVER_SPOTS, overrideMap([ov(spot.id, 47.93, 106.93, 'spot')]));
    expect(out[0]).toMatchObject({ id: spot.id, lat: 47.93, lng: 106.93, category: spot.category });
  });

  it('snaps live events to their venue override, matched by venue name', () => {
    const lm = LANDMARKS[0];
    const events = [
      { id: 'a', venue: lm.members[0], lat: lm.lat, lng: lm.lng },
      { id: 'b', venue: 'Огт танигдаагүй газар', lat: 47.9, lng: 106.9 },
    ];
    const out = applyEventOverrides(events, overrideMap([ov(lm.id, 47.9111, 106.9222)]));
    expect(out[0]).toMatchObject({ id: 'a', lat: 47.9111, lng: 106.9222 });
    expect(out[1]).toBe(events[1]);
  });

  it('upsert replaces an existing override for the same target', () => {
    const list = upsertOverride(upsertOverride([], ov('a', 47.9, 106.9)), ov('a', 47.91, 106.91));
    expect(list).toHaveLength(1);
    expect(overrideMap(list).get('a')).toMatchObject({ lat: 47.91, lng: 106.91 });
  });
});

describe('parseLatLng', () => {
  it('reads pasted coordinate pairs', () => {
    expect(parseLatLng('47.9184, 106.9177')).toEqual({ lat: 47.9184, lng: 106.9177 });
    expect(parseLatLng('  47.9184 106.9177 ')).toEqual({ lat: 47.9184, lng: 106.9177 });
    expect(parseLatLng('(47.9184,106.9177)')).toEqual({ lat: 47.9184, lng: 106.9177 });
  });

  it('reads Google Maps links', () => {
    expect(parseLatLng('https://www.google.com/maps/@47.9184,106.9177,17z')).toEqual({ lat: 47.9184, lng: 106.9177 });
    expect(parseLatLng('https://maps.google.com/?q=47.9184,106.9177')).toEqual({ lat: 47.9184, lng: 106.9177 });
    expect(parseLatLng('https://www.google.com/maps/place/X/@47.90,106.90,17z/data=!3m1!4b1!4m6!3m5!1s0x0!8m2!3d47.9184!4d106.9177')).toEqual({ lat: 47.9184, lng: 106.9177 });
    expect(parseLatLng(googleMapsUrl(47.9184, 106.9177))).toEqual({ lat: 47.9184, lng: 106.9177 });
  });

  it('returns null for junk, swapped or out-of-city coordinates', () => {
    expect(parseLatLng('')).toBeNull();
    expect(parseLatLng('Сүхбаатарын талбай')).toBeNull();
    expect(parseLatLng('106.9177, 47.9184')).toBeNull();
    expect(parseLatLng('40.7128, -74.0060')).toBeNull();
  });

  it('formats coordinates to 5 decimals', () => {
    expect(fmtLatLng(47.9184, 106.91771234)).toBe('47.91840, 106.91771');
  });
});

describe('pin directory', () => {
  const dir = buildPinDirectory(DEFAULT_DRIVER_SPOTS, new Map());

  it('lists every category with unique ids — 60+ pins in total', () => {
    expect(dir.length).toBeGreaterThanOrEqual(60);
    expect(new Set(dir.map((e) => e.targetId)).size).toBe(dir.length);
    expect(dir.filter((e) => e.category === 'venue')).toHaveLength(LANDMARKS.length);
    expect(dir.filter((e) => e.category === 'hub')).toHaveLength(TRANSPORT_HUBS.length);
    expect(dir.filter((e) => e.category === 'zone')).toHaveLength(DEMAND_ZONES.filter((z) => !z.landmarkId).length);
    expect(dir.filter((e) => e.category === 'spot')).toHaveLength(DEFAULT_DRIVER_SPOTS.length);
  });

  it('uses the same ids as the radar pins, so a saved override always applies', () => {
    const ids = new Set(dir.map((e) => e.targetId));
    for (const p of buildVenuePins([], NOW)) expect(ids.has(p.id)).toBe(true);
    for (const p of buildHubPins(DEFAULT_TRANSPORT_SCHEDULES, NOW)) expect(ids.has(p.id)).toBe(true);
    for (const p of buildZonePins(NOW)) expect(ids.has(p.id) || ids.has(p.zone.landmarkId ?? '')).toBe(true);
  });

  it('shows the override as the current position and keeps the original as base', () => {
    const hub = dir.find((e) => e.targetId === 'hub:vokzal')!;
    expect(hub).toMatchObject({ overridden: false, lat: hub.baseLat, lng: hub.baseLng });
    const moved = buildPinDirectory(DEFAULT_DRIVER_SPOTS, overrideMap([ov('hub:vokzal', 47.9081, 106.8842, 'hub')])).find((e) => e.targetId === 'hub:vokzal')!;
    expect(moved).toMatchObject({ overridden: true, lat: 47.9081, lng: 106.8842, baseLat: hub.baseLat, baseLng: hub.baseLng });
  });

  it('searches by name (case-insensitive) and filters by category', () => {
    expect(searchPinDirectory(dir, '')).toHaveLength(dir.length);
    expect(searchPinDirectory(dir, 'ВОКЗАЛ').map((e) => e.targetId)).toContain('hub:vokzal');
    expect(searchPinDirectory(dir, '', 'hub')).toHaveLength(TRANSPORT_HUBS.length);
    expect(searchPinDirectory(dir, 'вокзал', 'spot').every((e) => e.category === 'spot')).toBe(true);
    expect(searchPinDirectory(dir, 'zzzz-байхгүй')).toEqual([]);
  });
});
