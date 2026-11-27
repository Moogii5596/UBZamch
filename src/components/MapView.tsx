import { Fragment, useEffect } from 'react';
import L from 'leaflet';
import { Circle, MapContainer, Marker, TileLayer, useMap } from 'react-leaflet';
import type { Pin } from '../types';
import { TIER_LABEL, type Pickup } from '../services/social';
import { CATEGORY_META, UB_CENTER } from '../lib/util';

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
