import { describe, expect, it } from 'vitest';
import { ICON_PATHS, ICON_STROKE, iconSvg, type IconName } from '../src/lib/iconPaths';
import { HUB_ICON, PIN_ICON, SIGNAL_COLOR, SIGNAL_ICON, UTILITY_ICON, VENUE_ICON, ZONE_ICON, markerSvg } from '../src/lib/markerSvg';
import { VENUES } from '../shared/venues';
import { DEMAND_ZONES, ZONE_KIND_META } from '../shared/demandZones';
import { TRANSPORT_HUBS, TRANSPORT_TYPES } from '../shared/transportHubs';
import { REPORT_SIGNAL_TYPES, SIGNAL_META } from '../shared/liveSignals';
import { SPOT_CATEGORIES, SPOT_CATEGORY_META } from '../shared/driverSpots';
import { HISTORY_PERIODS } from '../shared/zoneHistory';
import { PRESENCE_TAB_LABEL } from '../shared/presence';

const EMOJI = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{26FF}\u{2B00}-\u{2BFF}\u{FE0F}]/u;
const names = Object.keys(ICON_PATHS) as IconName[];

describe('icon set', () => {
  it('exposes every icon the design calls for', () => {
    const required: IconName[] = [
      'film', 'music', 'bus', 'plane', 'bag', 'hospital', 'flame', 'alert', 'parking', 'wrench', 'utensils', 'layers', 'crosshair',
      'plus', 'navigation', 'check', 'x', 'chevronUp', 'pin', 'users', 'history', 'trash', 'eye', 'eyeOff',
    ];
    for (const n of required) expect(ICON_PATHS[n], n).toBeTruthy();
  });

  it('draws every icon as a stroke-only 24×24 vector at 1.75px with round caps', () => {
    expect(ICON_STROKE).toBe(1.75);
    for (const n of names) {
      const svg = iconSvg(n);
      expect(svg, n).toContain('viewBox="0 0 24 24"');
      expect(svg, n).toContain('fill="none"');
      expect(svg, n).toContain('stroke="currentColor"');
      expect(svg, n).toContain('stroke-width="1.75"');
      expect(svg, n).toContain('stroke-linecap="round"');
      // Дотор нь өөрийн өнгө, дүүргэлт, зузаан байхгүй — бүгд нэг загвар.
      expect(ICON_PATHS[n], n).not.toMatch(/fill=|stroke=|stroke-width=|style=/);
      expect(ICON_PATHS[n], n).toMatch(/^(<(path|circle|rect|line|polyline|polygon|ellipse) [^<>]*\/>)+$/);
    }
    expect(iconSvg('flame', 16)).toContain('width="16" height="16"');
  });
});

describe('marker icon mapping', () => {
  it('maps the categories to the intended glyphs', () => {
    expect(VENUE_ICON.cinema).toBe('film');
    expect(VENUE_ICON.hall).toBe('landmark');
    expect(VENUE_ICON.arena).toBe('music');
    expect(HUB_ICON).toEqual({ train: 'train', bus: 'bus', flight: 'plane' });
    expect(ZONE_ICON.market).toBe('bag');
    expect(ZONE_ICON.hospital).toBe('hospital');
    expect(SIGNAL_ICON).toEqual({ surge: 'flame', traffic: 'alert', parking: 'parking' });
    expect(UTILITY_ICON).toEqual({ tire: 'wrench', food_coffee: 'utensils' });
    expect(PIN_ICON.hot).toBe('flame');
    expect(PIN_ICON.traffic).toBe('alert');
  });

  it('has an existing icon for every venue, zone, hub, signal and 24/7 spot in the data', () => {
    const used: IconName[] = [
      ...VENUES.map((v) => VENUE_ICON[v.category]),
      ...DEMAND_ZONES.map((z) => ZONE_ICON[z.kind]),
      ...TRANSPORT_HUBS.map((h) => HUB_ICON[h.defaultType]),
      ...TRANSPORT_TYPES.map((t) => HUB_ICON[t]),
      ...REPORT_SIGNAL_TYPES.map((t) => SIGNAL_ICON[t]),
      ...SPOT_CATEGORIES.map((c) => UTILITY_ICON[c]),
      ...Object.values(PIN_ICON),
    ];
    for (const n of used) {
      expect(n).toBeTruthy();
      expect(ICON_PATHS[n], String(n)).toBeTruthy();
      expect(markerSvg(n)).toContain('<svg');
    }
  });

  it('uses only the four semantic ring colours', () => {
    expect(SIGNAL_COLOR).toEqual({ peak: '#10B981', surge: '#F59E0B', live: '#EF4444', idle: '#6B7280' });
  });
});

describe('zero emojis in labels', () => {
  it('keeps shared UI labels emoji-free', () => {
    const labels = [
      ...Object.values(ZONE_KIND_META).map((m) => m.label),
      ...Object.values(SIGNAL_META).flatMap((m) => [m.title, m.hint]),
      ...Object.values(SPOT_CATEGORY_META).flatMap((m) => [m.label, m.chip, m.defaultName]),
      ...TRANSPORT_HUBS.flatMap((h) => [h.name, h.shortName]),
      ...HISTORY_PERIODS.map((p) => p.label),
      ...Object.values(PRESENCE_TAB_LABEL),
    ];
    for (const l of labels) expect(l).not.toMatch(EMOJI);
    expect(names.map((n) => ICON_PATHS[n]).join('')).not.toMatch(EMOJI);
  });
});
