/**
 * Газрын зургийн цэгт зориулсан нэг өнгийн вектор дүрсүүд (Leaflet divIcon нь HTML мөр авдаг тул
 * React биш, SVG мөр хэлбэрээр). Зураас 1.75px, дугуй төгсгөлтэй — апп-ын бусад хэсгийн
 * дүрстэй ижил загвар; замын өгөгдөл src/lib/iconPaths.ts-д.
 */
import { iconSvg, type IconName } from './iconPaths';
import type { PinCategory } from '../types';
import type { VenueCategory } from '../../shared/venues';
import type { ZoneKind } from '../../shared/demandZones';
import type { TransportType } from '../../shared/transportHubs';
import type { ReportSignalType } from '../../shared/liveSignals';
import type { SpotCategory } from '../../shared/driverSpots';

export type MarkerIcon = IconName;

/** Цэгийн доторх SVG (хэмжээг CSS тогтооно — `.ubz-m svg`). */
export function markerSvg(name: MarkerIcon): string {
  return iconSvg(name);
}

export const VENUE_ICON: Record<VenueCategory, MarkerIcon> = {
  arena: 'music',
  theatre: 'drama',
  hall: 'landmark',
  hotel: 'hotel',
  stadium: 'trophy',
  cinema: 'film',
  other: 'pin',
};

export const ZONE_ICON: Record<ZoneKind, MarkerIcon> = {
  banquet: 'wine',
  nightlife: 'martini',
  market: 'bag',
  emart: 'cart',
  hospital: 'hospital',
  transit: 'bus',
};

export const HUB_ICON: Record<TransportType, MarkerIcon> = {
  train: 'train',
  bus: 'bus',
  flight: 'plane',
};

export const PIN_ICON: Record<PinCategory, MarkerIcon> = {
  hot: 'flame',
  event: 'music',
  traffic: 'alert',
  late: 'coffee',
  drivers: 'car',
};

export const SIGNAL_ICON: Record<ReportSignalType, MarkerIcon> = {
  surge: 'flame',
  traffic: 'alert',
  parking: 'parking',
};

export const UTILITY_ICON: Record<SpotCategory, MarkerIcon> = {
  tire: 'wrench',
  food_coffee: 'utensils',
};

/** Дохионы утгатай өнгө — зөвхөн төлөвийг илтгэнэ, чимэглэл биш. */
export const SIGNAL_COLOR = {
  peak: '#10B981',
  surge: '#F59E0B',
  live: '#EF4444',
  idle: '#6B7280',
} as const;
