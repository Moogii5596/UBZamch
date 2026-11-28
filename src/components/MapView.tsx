import { Fragment, useEffect } from 'react';
import L from 'leaflet';
import { Circle, MapContainer, Marker, TileLayer, useMap } from 'react-leaflet';
import type { Pin } from '../types';
import { TIER_LABEL, type Pickup } from '../services/social';
import type { VenueCategory } from '../../shared/venues';
import type { VenuePin } from '../../shared/venueRadar';
import type { SurgeState } from '../../shared/ubTime';
import { SIGNAL_META, type LiveSignal, type ReportSignalType } from '../../shared/liveSignals';
import { CATEGORY_META, UB_CENTER } from '../lib/util';
import { CanvasHeatLayer, type HeatLayerPoint } from './CanvasHeatLayer';

const iconCache = new Map<string, L.DivIcon>();

function pinIcon(pin: Pin, selected: boolean): L.DivIcon {
  const key = `${pin.category}|${pin.demand}|${selected}`;
  let icon = iconCache.get(key);
  if (!icon) {
    const meta = CATEGORY_META[pin.category];
    const cls = ['ubz-pin', pin.demand === 'high' ? 'ubz-pulse' : '', selected ? 'ubz-sel' : '']
      .filter(Boolean)
      .join(' ');
    icon = L.divIcon({
      className: '',
      html: `<div class="${cls}" style="--c:${meta.color}"><span>${meta.emoji}</span></div>`,
      iconSize: [34, 34],
      iconAnchor: [17, 17],
    });
    iconCache.set(key, icon);
  }
  return icon;
}

function taxiIcon(pickup: Pickup, selected: boolean): L.DivIcon {
  const key = `taxi|${pickup.tier}|${selected}`;
  let icon = iconCache.get(key);
  if (!icon) {
    icon = L.divIcon({
      className: '',
      html: `<div class="ubz-pin ubz-taxi ubz-pulse${selected ? ' ubz-sel' : ''}"><span>🚕</span><b>${TIER_LABEL[pickup.tier]}</b></div>`,
      iconSize: [38, 38],
      iconAnchor: [19, 19],
    });
    iconCache.set(key, icon);
  }
  return icon;
}

const VENUE_GLYPH: Record<VenueCategory, string> = {
  arena: '🏟️',
  theatre: '🎭',
  hall: '🏛️',
  hotel: '🏨',
  stadium: '🏟️',
  cinema: '🎬',
  other: '📍',
};

/** Газрын цэгийн харагдах горим: 'full' = «Эвент» шүүлтүүр, 'subtle' = «Бүгд» (тайван цэгүүд бүдэг). */
export type VenueMode = 'full' | 'subtle' | 'hidden';

/**
 * Газрын цэг. Зөвхөн тарах цаг ойртсон үед л лугшина:
 *  peak  — тод ногоон цагираг, «Тарж байна»
 *  surge — улбар шар цагираг, «N мин»
 *  idle  — намуухан цэг, бүртгэлтэй эвентийн тоо (байвал)
 */
function venueIcon(v: VenuePin, mode: VenueMode, selected: boolean): L.DivIcon {
  const label = v.driverConfirmed ? 'Хүн их' : v.state === 'peak' ? 'Тарж байна' : v.state === 'surge' ? `${v.minutesToEnd} мин` : '';
  const count = v.state === 'idle' && v.registeredCount > 0 ? v.registeredCount : 0;
  const dim = v.state === 'idle' && mode === 'subtle';
  const key = `venue|${v.category}|${v.state}|${label}|${count}|${dim}|${selected}`;
  let icon = iconCache.get(key);
  if (!icon) {
    const size = v.state === 'peak' ? 42 : v.state === 'surge' ? 38 : dim ? 24 : 30;
    const cls = ['ubz-venue', `ubz-venue-${v.state}`, dim ? 'ubz-venue-dim' : '', selected ? 'ubz-sel' : ''].filter(Boolean).join(' ');
    icon = L.divIcon({
      className: '',
      html:
        `<div class="${cls}" style="width:${size}px;height:${size}px"><span>${VENUE_GLYPH[v.category]}</span>` +
        (label ? `<b>${label}</b>` : '') +
        (count ? `<i>${count > 99 ? '99+' : count}</i>` : '') +
        '</div>',
      iconSize: [size, size],
      iconAnchor: [size / 2, size / 2],
    });
    iconCache.set(key, icon);
  }
  return icon;
}

/** Буудал / давтагддаг бүсийн цэг (venue-тэй ижил харагдац: тайван, улбар шар, ногоон). */
export interface MapSpot {
  id: string;
  name: string;
  lat: number;
  lng: number;
  glyph: string;
  state: SurgeState;
  /** Идэвхтэй үед цэгийн доорх богино бичвэр: «Оргил», «12 мин». */
  label: string;
  /** «Бүгд»-д тайван цэгийг бүдгэрүүлнэ. */
  dim: boolean;
}

function spotIcon(s: MapSpot, selected: boolean): L.DivIcon {
  const label = s.state === 'idle' ? '' : s.label;
  const dim = s.state === 'idle' && s.dim;
  const key = `spot|${s.glyph}|${s.state}|${label}|${dim}|${selected}`;
  let icon = iconCache.get(key);
  if (!icon) {
    const size = s.state === 'peak' ? 42 : s.state === 'surge' ? 38 : dim ? 24 : 30;
    const cls = ['ubz-venue', `ubz-venue-${s.state}`, dim ? 'ubz-venue-dim' : '', selected ? 'ubz-sel' : ''].filter(Boolean).join(' ');
    icon = L.divIcon({
      className: '',
      html: `<div class="${cls}" style="width:${size}px;height:${size}px"><span>${s.glyph}</span>${label ? `<b>${label}</b>` : ''}</div>`,
      iconSize: [size, size],
      iconAnchor: [size / 2, size / 2],
    });
    iconCache.set(key, icon);
  }
  return icon;
}

/** Жолоочийн амьд дохио: 🔥 лугшсан улаан-улбар шар цагираг; 🚧 🅿️ шар анхааруулгын тэмдэг. */
function signalIcon(s: LiveSignal, selected: boolean): L.DivIcon {
  const many = s.confirmations > 1 ? s.confirmations : 0;
  const key = `signal|${s.type}|${many}|${selected}`;
  let icon = iconCache.get(key);
  if (!icon) {
    const meta = SIGNAL_META[s.type as ReportSignalType];
    const cls = ['ubz-pin', s.type === 'surge' ? 'ubz-pulse ubz-live' : 'ubz-warn', selected ? 'ubz-sel' : ''].filter(Boolean).join(' ');
    icon = L.divIcon({
      className: '',
      html: `<div class="${cls}" style="--c:${meta.color}"><span>${meta.emoji}</span>${s.type === 'surge' ? '' : '<b>!</b>'}${many ? `<i>${many > 9 ? '9+' : many}</i>` : ''}</div>`,
      iconSize: [36, 36],
      iconAnchor: [18, 18],
    });
    iconCache.set(key, icon);
  }
  return icon;
}

/** 24ц үйлчилгээний цэг — зөвхөн «🛠️ 24ц» шүүлтүүрт (App шүүж дамжуулна). */
export interface UtilityMarker {
  id: string;
  name: string;
  lat: number;
  lng: number;
  emoji: string;
  /** Брэндийн логоны зам — байвал emoji-гийн оронд харагдана. */
  logo: string | null;
  color: string;
  /** ok = ногоон цэг · warning = хаалттай байж магадгүй · provisional = тэмдэггүй */
  status: 'ok' | 'warning' | 'provisional';
}

function utilityIcon(u: UtilityMarker, selected: boolean): L.DivIcon {
  const key = `util|${u.logo ?? u.emoji}|${u.status}|${selected}`;
  let icon = iconCache.get(key);
  if (!icon) {
    icon = L.divIcon({
      className: '',
      html: `<div class="ubz-util ubz-util-${u.status}${u.logo ? ' ubz-util-logo' : ''}${selected ? ' ubz-sel' : ''}" style="--c:${u.color}">${u.logo ? `<img src="${u.logo}" alt="" draggable="false" />` : `<span>${u.emoji}</span>`}<i></i></div>`,
      iconSize: u.logo ? [40, 40] : [36, 36],
      iconAnchor: u.logo ? [20, 20] : [18, 18],
    });
    iconCache.set(key, icon);
  }
  return icon;
}

const VENUE_Z: Record<VenuePin['state'], number> = { peak: 1400, surge: 1300, idle: -400 };
const VENUE_RING: Record<VenuePin['state'], { color: string; radius: number } | null> = {
  peak: { color: '#10B981', radius: 380 },
  surge: { color: '#FFC21A', radius: 280 },
  idle: null,
};

const meIcon = L.divIcon({
  className: '',
  html: '<div class="ubz-me"></div>',
  iconSize: [18, 18],
  iconAnchor: [9, 9],
});

const RADIUS: Record<Pin['demand'], number> = { high: 260, medium: 180, low: 120 };

function MapBridge({ onReady }: { onReady: (map: L.Map | null) => void }) {
  const map = useMap();
  useEffect(() => {
    onReady(map);
    return () => onReady(null);
  }, [map, onReady]);
  return null;
}

interface Props {
  pins: Pin[];
  venues: VenuePin[];
  venueMode: VenueMode;
  selectedVenueId: string | null;
  onSelectVenue: (id: string) => void;
  spots: MapSpot[];
  selectedSpotId: string | null;
  onSelectSpot: (id: string) => void;
  /** Жолооч нарын амьд дохио; сонгоход `sig:<id>`-аар onSelectSpot дуудагдана. */
  signals: LiveSignal[];
  /** Цагаар жигнэсэн нягтаршлын тойм (хоосон бол давхарга харагдахгүй). */
  heatPoints: HeatLayerPoint[];
  utilities: UtilityMarker[];
  selectedUtilityId: string | null;
  onSelectUtility: (id: string) => void;
  pickups: Pickup[];
  selectedId: string | null;
  selectedPickupId: string | null;
  onSelectPickup: (id: string) => void;
  userPos: [number, number] | null;
  onSelect: (id: string) => void;
  onReady: (map: L.Map | null) => void;
}

export function MapView({
  pins,
  venues,
  venueMode,
  selectedVenueId,
  onSelectVenue,
  spots,
  selectedSpotId,
  onSelectSpot,
  signals,
  heatPoints,
  utilities,
  selectedUtilityId,
  onSelectUtility,
  pickups,
  selectedId,
  selectedPickupId,
  userPos,
  onSelect,
  onSelectPickup,
  onReady,
}: Props) {
  return (
    <MapContainer
      center={UB_CENTER}
      zoom={14}
      minZoom={10}
      zoomControl={false}
      className="h-full w-full"
    >
      <TileLayer
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        maxZoom={19}
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
      />
      <MapBridge onReady={onReady} />
      {heatPoints.length > 0 && <CanvasHeatLayer points={heatPoints} opacity={0.48} />}
      {pins.map((pin) => {
        const color = CATEGORY_META[pin.category].color;
        return (
          <Fragment key={pin.id}>
            <Circle
              center={[pin.lat, pin.lng]}
              radius={RADIUS[pin.demand]}
              interactive={false}
              pathOptions={{ color, weight: 1, opacity: 0.5, fillColor: color, fillOpacity: 0.12 }}
            />
            <Marker
              position={[pin.lat, pin.lng]}
              icon={pinIcon(pin, pin.id === selectedId)}
              zIndexOffset={pin.id === selectedId ? 1000 : 0}
              eventHandlers={{ click: () => onSelect(pin.id) }}
            />
          </Fragment>
        );
      })}
      {venueMode !== 'hidden' &&
        venues.map((v) => {
          const ring = VENUE_RING[v.state];
          return (
            <Fragment key={v.id}>
              {ring && (
                <Circle
                  center={[v.lat, v.lng]}
                  radius={ring.radius}
                  interactive={false}
                  pathOptions={{ color: ring.color, weight: 1, opacity: 0.6, fillColor: ring.color, fillOpacity: 0.14 }}
                />
              )}
              <Marker
                position={[v.lat, v.lng]}
                icon={venueIcon(v, venueMode, v.id === selectedVenueId)}
                zIndexOffset={v.id === selectedVenueId ? 1600 : VENUE_Z[v.state]}
                title={v.name}
                eventHandlers={{ click: () => onSelectVenue(v.id) }}
              />
            </Fragment>
          );
        })}
      {spots.map((s) => {
        const ring = VENUE_RING[s.state];
        return (
          <Fragment key={s.id}>
            {ring && (
              <Circle
                center={[s.lat, s.lng]}
                radius={ring.radius}
                interactive={false}
                pathOptions={{ color: ring.color, weight: 1, opacity: 0.6, fillColor: ring.color, fillOpacity: 0.14 }}
              />
            )}
            <Marker
              position={[s.lat, s.lng]}
              icon={spotIcon(s, s.id === selectedSpotId)}
              zIndexOffset={s.id === selectedSpotId ? 1600 : VENUE_Z[s.state] + 50}
              title={s.name}
              eventHandlers={{ click: () => onSelectSpot(s.id) }}
            />
          </Fragment>
        );
      })}
      {signals.map((s) => {
        const id = `sig:${s.id}`;
        const color = s.type === 'surge' ? '#EF4444' : '#FFC21A';
        return (
          <Fragment key={id}>
            <Circle
              center={[s.lat, s.lng]}
              radius={s.type === 'surge' ? 300 : 160}
              interactive={false}
              pathOptions={{ color, weight: 1, opacity: 0.6, fillColor: color, fillOpacity: 0.13 }}
            />
            <Marker
              position={[s.lat, s.lng]}
              icon={signalIcon(s, id === selectedSpotId)}
              zIndexOffset={id === selectedSpotId ? 1600 : s.type === 'surge' ? 1450 : 900}
              title={s.title}
              eventHandlers={{ click: () => onSelectSpot(id) }}
            />
          </Fragment>
        );
      })}
      {utilities.map((u) => (
        <Marker
          key={u.id}
          position={[u.lat, u.lng]}
          icon={utilityIcon(u, u.id === selectedUtilityId)}
          zIndexOffset={u.id === selectedUtilityId ? 1600 : u.status === 'warning' ? 0 : 300}
          title={u.name}
          eventHandlers={{ click: () => onSelectUtility(u.id) }}
        />
      ))}
      {pickups.map((p) => (
        <Marker
          key={p.id}
          position={[p.pickup_lat, p.pickup_lng]}
          icon={taxiIcon(p, p.id === selectedPickupId)}
          zIndexOffset={p.id === selectedPickupId ? 1500 : 500}
          eventHandlers={{ click: () => onSelectPickup(p.id) }}
        />
      ))}
      {userPos && <Marker position={userPos} icon={meIcon} interactive={false} zIndexOffset={2000} />}
    </MapContainer>
  );
}
