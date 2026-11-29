import { Fragment, useEffect, useMemo, useState } from 'react';
import L from 'leaflet';
import { Circle, MapContainer, Marker, Polyline, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import type { Pin } from '../types';
import { TIER_LABEL, type Pickup } from '../services/social';
import type { VenuePin } from '../../shared/venueRadar';
import type { SurgeState } from '../../shared/ubTime';
import type { LiveSignal, ReportSignalType } from '../../shared/liveSignals';
import { labelPriority, microLabel, pickVisibleLabels, type LabelCandidate, type LabelKind } from '../../shared/pinLabels';
import { clusterCountText, clusterItems, clusterLabel, pickPeakLabels, type ClusterItem, type ClusterTone, type MapCluster } from '../../shared/mapClusters';
import { UB_CENTER } from '../lib/util';
import { PIN_ICON, SIGNAL_COLOR, SIGNAL_ICON, VENUE_ICON, markerSvg, type MarkerIcon } from '../lib/markerSvg';
import { CanvasHeatLayer, type HeatLayerPoint } from './CanvasHeatLayer';

const INITIAL_ZOOM = 14;
const iconCache = new Map<string, L.DivIcon>();

interface MarkerSpec {
  icon: MarkerIcon;
  /** Цагирагийн утгат өнгө. */
  color: string;
  dim?: boolean;
  pulse?: boolean;
  dashed?: boolean;
  solid?: boolean;
  selected?: boolean;
  /** Цэгийн доорх бичил шошго. */
  label?: string;
  /** Баруун дээд тоолуур. */
  count?: string;
  /** Төлөвийн жижиг цэгийн өнгө. */
  dot?: string;
}

/** Бүх цэгийн нийтлэг загвар: 30px царцсан дугуй (тайван үед 22px), утгат цагираг, нэг өнгийн дүрс. */
function marker(m: MarkerSpec): L.DivIcon {
  const key = `${m.icon}|${m.color}|${m.dim}|${m.pulse}|${m.dashed}|${m.solid}|${m.selected}|${m.label}|${m.count}|${m.dot}`;
  let icon = iconCache.get(key);
  if (!icon) {
    const size = m.dim ? 22 : 30;
    const cls = ['ubz-m', m.dim && 'ubz-m-dim', m.pulse && 'ubz-m-pulse', m.dashed && 'ubz-m-dashed', m.solid && 'ubz-m-solid', m.selected && 'ubz-sel']
      .filter(Boolean)
      .join(' ');
    icon = L.divIcon({
      className: '',
      html:
        `<div class="${cls}" style="--c:${m.color}${m.dot ? `;--d:${m.dot}` : ''}">${markerSvg(m.icon)}` +
        (m.label ? `<b>${m.label}</b>` : '') +
        (m.count ? `<i>${m.count}</i>` : '') +
        (m.dot ? '<u></u>' : '') +
        '</div>',
      iconSize: [size, size],
      iconAnchor: [size / 2, size / 2],
    });
    iconCache.set(key, icon);
  }
  return icon;
}

/** Жишээ / хуучин цэгийн цагираг: зөвхөн утгат өнгө (24ц, жолооч дүүрэн — саарал). */
const PIN_RING: Record<Pin['category'], string> = {
  hot: SIGNAL_COLOR.peak,
  event: SIGNAL_COLOR.surge,
  traffic: SIGNAL_COLOR.live,
  late: SIGNAL_COLOR.idle,
  drivers: SIGNAL_COLOR.idle,
};

function pinIcon(pin: Pin, selected: boolean): L.DivIcon {
  return marker({
    icon: PIN_ICON[pin.category],
    color: PIN_RING[pin.category],
    pulse: pin.category === 'hot' && pin.demand === 'high',
    dashed: pin.category === 'traffic',
    selected,
  });
}

function taxiIcon(pickup: Pickup, selected: boolean): L.DivIcon {
  return marker({ icon: 'taxi', color: SIGNAL_COLOR.surge, solid: true, selected, label: TIER_LABEL[pickup.tier] });
}

/** Газрын цэгийн харагдах горим: 'full' = «Эвент» шүүлтүүр, 'subtle' = «Бүгд» (тайван цэгүүд бүдэг). */
export type VenueMode = 'full' | 'subtle' | 'hidden';

function venueLabel(v: VenuePin): string {
  return microLabel({ kind: 'venue', state: v.state, minutes: v.minutesToEnd, driverConfirmed: v.driverConfirmed });
}

/**
 * Газрын цэг. Зөвхөн «яг одоо» үед л лугшина:
 *  peak  — ногоон цагираг, «ОДОО»
 *  surge — улбар шар цагираг, «14м»
 *  idle  — намуухан саарал цэг, бүртгэлтэй эвентийн тоо (байвал)
 */
function venueIcon(v: VenuePin, mode: VenueMode, selected: boolean, showLabel: boolean): L.DivIcon {
  const count = v.state === 'idle' && mode === 'full' && v.registeredCount > 0 ? v.registeredCount : 0;
  return marker({
    icon: VENUE_ICON[v.category],
    color: SIGNAL_COLOR[v.state],
    dim: v.state === 'idle' && mode === 'subtle',
    pulse: v.state === 'peak',
    selected,
    label: showLabel ? venueLabel(v) : '',
    count: count ? (count > 99 ? '99+' : String(count)) : '',
  });
}

/** Буудал / давтагддаг бүсийн цэг (venue-тэй ижил харагдац: тайван, улбар шар, ногоон). */
export interface MapSpot {
  id: string;
  name: string;
  lat: number;
  lng: number;
  icon: MarkerIcon;
  kind: Extract<LabelKind, 'hub' | 'zone'>;
  state: SurgeState;
  /** Улбар шар үед: оргил хүртэлх минут. */
  minutes: number | null;
  crowd: number | null;
  /** Буудал: идэвхтэй хуваарь нь нислэг. */
  flight?: boolean;
  driverConfirmed?: boolean;
  /** «Бүгд»-д тайван цэгийг бүдгэрүүлнэ. */
  dim: boolean;
}

function spotLabel(s: MapSpot): string {
  return microLabel({ kind: s.kind, state: s.state, minutes: s.minutes, flight: s.flight, driverConfirmed: s.driverConfirmed });
}

function spotIcon(s: MapSpot, selected: boolean, showLabel: boolean): L.DivIcon {
  return marker({
    icon: s.icon,
    color: SIGNAL_COLOR[s.state],
    dim: s.state === 'idle' && s.dim,
    pulse: s.state === 'peak',
    selected,
    label: showLabel ? spotLabel(s) : '',
  });
}

/** Жолоочийн амьд дохио: «хүн бужигнаж байна» — лугшсан улаан; түгжрэл / зогсоол — тасархай улаан анхааруулга. */
function signalIcon(s: LiveSignal, selected: boolean): L.DivIcon {
  const surge = s.type === 'surge';
  return marker({
    icon: SIGNAL_ICON[s.type as ReportSignalType],
    color: SIGNAL_COLOR.live,
    pulse: surge,
    dashed: !surge,
    selected,
    count: s.confirmations > 1 ? (s.confirmations > 9 ? '9+' : String(s.confirmations)) : '',
  });
}

/** 24ц үйлчилгээний цэг — зөвхөн «24ц» шүүлтүүрт (App шүүж дамжуулна). */
export interface UtilityMarker {
  id: string;
  name: string;
  lat: number;
  lng: number;
  icon: MarkerIcon;
  /** Брэндийн логоны зам — байвал дүрсийн оронд харагдана. */
  logo: string | null;
  /** ok = ногоон цэг · warning = хаалттай байж магадгүй · provisional = тэмдэггүй */
  status: 'ok' | 'warning' | 'provisional';
}

function utilityIcon(u: UtilityMarker, selected: boolean): L.DivIcon {
  if (!u.logo) {
    return marker({
      icon: u.icon,
      color: u.status === 'warning' ? SIGNAL_COLOR.live : SIGNAL_COLOR.idle,
      dashed: u.status === 'warning',
      selected,
      dot: u.status === 'ok' ? SIGNAL_COLOR.peak : undefined,
    });
  }
  const key = `logo|${u.logo}|${u.status}|${selected}`;
  let icon = iconCache.get(key);
  if (!icon) {
    icon = L.divIcon({
      className: '',
      html: `<div class="ubz-m ubz-m-logo${selected ? ' ubz-sel' : ''}" style="--d:${u.status === 'warning' ? SIGNAL_COLOR.live : SIGNAL_COLOR.peak}"><img src="${u.logo}" alt="" draggable="false" />${u.status === 'provisional' ? '' : '<u></u>'}</div>`,
      iconSize: [32, 32],
      iconAnchor: [16, 16],
    });
    iconCache.set(key, icon);
  }
  return icon;
}

const VENUE_Z: Record<VenuePin['state'], number> = { peak: 1400, surge: 1300, idle: -400 };
/** Газар дээрх намуухан хүрээ — зөвхөн «яг одоо» (ногоон) үед. */
const PEAK_RING = { color: SIGNAL_COLOR.peak, weight: 1, opacity: 0.35, fillColor: SIGNAL_COLOR.peak, fillOpacity: 0.07 };
const LIVE_RING = { color: SIGNAL_COLOR.live, weight: 1, opacity: 0.35, fillColor: SIGNAL_COLOR.live, fillOpacity: 0.07 };

const CLUSTER_COLOR: Record<ClusterTone, string> = SIGNAL_COLOR;

/** Бөөгнөрлийн цэг: тоо + утгат өнгөт цагираг; оргил цэг агуулсан бол «ОРГИЛ» шошго үргэлж харагдана. */
function clusterIcon(c: MapCluster, showPeak: boolean): L.DivIcon {
  const label = clusterLabel({ peak: c.peak && showPeak });
  const text = clusterCountText(c.count);
  const key = `cluster|${c.tone}|${text}|${label}`;
  let icon = iconCache.get(key);
  if (!icon) {
    icon = L.divIcon({
      className: '',
      html: `<div class="ubz-m ubz-cl${label ? ' ubz-m-pulse' : ''}" style="--c:${CLUSTER_COLOR[c.tone]}"><span>${text}</span>${label ? `<b>${label}</b>` : ''}</div>`,
      iconSize: [38, 38],
      iconAnchor: [19, 19],
    });
    iconCache.set(key, icon);
  }
  return icon;
}

/** Бөөгнөрлийг дарахад гишүүдээ багтаах хэмжээнд томруулна (задарна). */
function ClusterMarkers({ clusters, peakLabeled }: { clusters: MapCluster[]; peakLabeled: Set<string> }) {
  const map = useMap();
  return (
    <>
      {clusters.map((c) => (
        <Marker
          key={`cl:${c.id}`}
          position={[c.lat, c.lng]}
          icon={clusterIcon(c, peakLabeled.has(c.id))}
          zIndexOffset={c.peak ? 1500 : c.tone === 'idle' ? 0 : 1200}
          title={`${c.count} цэг`}
          eventHandlers={{
            click: () => {
              const b = L.latLngBounds([c.bounds.south, c.bounds.west], [c.bounds.north, c.bounds.east]);
              const target = Math.min(map.getBoundsZoom(b.pad(0.3)), 17);
              map.flyTo(b.getCenter(), Math.max(target, map.getZoom() + 1), { duration: 0.4 });
            },
          }}
        />
      ))}
    </>
  );
}

/** Миний байршил — дээрээс харсан машин; `heading` (0 = хойд) чиглэлд эргэнэ. */
const CAR_SVG =
  '<svg viewBox="0 0 28 44" width="28" height="44" aria-hidden="true">' +
  '<rect x="3" y="2" width="22" height="40" rx="9" fill="#f59e0b" stroke="#fff" stroke-width="2.5"/>' +
  '<path d="M7.5 15.5c0-2.6 2.9-4.2 6.5-4.2s6.5 1.6 6.5 4.2l-1.2 4.3h-10.6z" fill="#0b0c0e"/>' +
  '<path d="M9 30.5h10l1 3.6c0 1.6-2.7 2.6-6 2.6s-6-1-6-2.6z" fill="#0b0c0e" opacity=".8"/>' +
  '<rect x="9" y="21.5" width="10" height="7.5" rx="1.5" fill="#fff" opacity=".35"/>' +
  '</svg>';
const carIconCache = new Map<number, L.DivIcon>();
function carIcon(heading: number | null): L.DivIcon {
  const deg = heading === null ? 0 : (Math.round(heading / 5) * 5) % 360;
  let icon = carIconCache.get(deg);
  if (!icon) {
    icon = L.divIcon({
      className: '',
      html: `<div class="ubz-car" style="transform:rotate(${deg}deg)">${CAR_SVG}</div>`,
      iconSize: [28, 44],
      iconAnchor: [14, 22],
    });
    carIconCache.set(deg, icon);
  }
  return icon;
}

/** Апп доторх чиглэлийн очих цэг. */
const destIcon = L.divIcon({
  className: '',
  html: '<div class="ubz-dest"></div>',
  iconSize: [26, 26],
  iconAnchor: [13, 28],
});
const ROUTE_CASING = { color: '#0b0c0e', weight: 9, opacity: 0.55 };
const ROUTE_LINE = { color: '#3b82f6', weight: 5, opacity: 0.95 };

/** Зурах чиглэл: зам (байвал) ба очих цэг. */
export interface MapRoute {
  dest: [number, number];
  name: string;
  path: [number, number][] | null;
  /** Шулуун шугамын ойролцоолол — тасархай зурна. */
  approx: boolean;
}

function MapBridge({ onReady }: { onReady: (map: L.Map | null) => void }) {
  const map = useMap();
  useEffect(() => {
    onReady(map);
    return () => onReady(null);
  }, [map, onReady]);
  return null;
}

/** Шошгоны давхцлыг zoom бүрт дахин тооцохын тулд zoomend-ийг; харагдаж буй хүрээг moveend-ийг сонсоно. */
function ViewWatcher({ onZoom, onBounds }: { onZoom: (zoom: number) => void; onBounds: (b: L.LatLngBounds) => void }) {
  const map = useMapEvents({
    zoomend: (e) => onZoom(e.target.getZoom()),
    moveend: (e) => onBounds(e.target.getBounds()),
  });
  useEffect(() => {
    onBounds(map.getBounds());
  }, [map, onBounds]);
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
  /** Явж буй чиг, градус (0 = хойд); мэдэгдэхгүй бол null. */
  userHeading: number | null;
  /** «Очих» дарсны дараах апп доторх чиглэл. */
  route: MapRoute | null;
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
  userHeading,
  route,
  onSelect,
  onSelectPickup,
  onReady,
}: Props) {
  const [zoom, setZoom] = useState(INITIAL_ZOOM);

  // Бөөгнөрөл: бүх төрлийн цэгийг нэг сан болгож, ойрхон байгааг нь тоотой нэг цэгт нэгтгэнэ (сонгосон цэг тусдаа).
  const clustered = useMemo(() => {
    const items: ClusterItem[] = [];
    for (const p of pins) items.push({ id: `p|${p.id}`, lat: p.lat, lng: p.lng, tone: p.category === 'hot' && p.demand === 'high' ? 'surge' : 'idle', pinned: p.id === selectedId });
    if (venueMode !== 'hidden') for (const v of venues) items.push({ id: `v|${v.id}`, lat: v.lat, lng: v.lng, tone: v.state, crowd: v.crowd, pinned: v.id === selectedVenueId });
    for (const s of spots) items.push({ id: `s|${s.id}`, lat: s.lat, lng: s.lng, tone: s.state, crowd: s.crowd, pinned: s.id === selectedSpotId });
    for (const g of signals) items.push({ id: `g|${g.id}`, lat: g.lat, lng: g.lng, tone: 'live', pinned: `sig:${g.id}` === selectedSpotId });
    for (const u of utilities) items.push({ id: `u|${u.id}`, lat: u.lat, lng: u.lng, tone: 'idle', pinned: u.id === selectedUtilityId });
    for (const k of pickups) items.push({ id: `k|${k.id}`, lat: k.pickup_lat, lng: k.pickup_lng, tone: 'surge', pinned: k.id === selectedPickupId });
    return clusterItems(items, zoom);
  }, [pins, venues, venueMode, spots, signals, utilities, pickups, selectedId, selectedVenueId, selectedSpotId, selectedUtilityId, selectedPickupId, zoom]);
  const single = clustered.singles;

  // «ОРГИЛ» шошго: харагдаж буй бөөгнөрлийн ⅓-ээс олон нь оргил бол зөвхөн хүний тоогоор эхний 3-т.
  const [viewBounds, setViewBounds] = useState<L.LatLngBounds | null>(null);
  const peakPick = useMemo(() => {
    const visible = viewBounds ? clustered.clusters.filter((c) => viewBounds.contains([c.lat, c.lng])) : clustered.clusters;
    return pickPeakLabels(visible);
  }, [clustered, viewBounds]);
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    console.debug(
      `[clusters] ОРГИЛ: ${peakPick.peakCount}/${peakPick.visibleCount} харагдаж буй бөөгнөрөл` +
        (peakPick.limited ? ` → хүний тоогоор эхний ${peakPick.labeled.size}-т л шошго` : ''),
    );
  }, [peakPick]);

  // Бичил шошго: хотын хэмжээнд зөвхөн хамгийн чухал, хоорондоо зайтай цөөн цэгт; гудамжны хэмжээнд давхцахгүй бүгдэд.
  const labeled = useMemo(() => {
    const candidates: LabelCandidate[] = [];
    if (venueMode !== 'hidden') {
      for (const v of venues) {
        if (v.state === 'idle' || !single.has(`v|${v.id}`)) continue;
        candidates.push({ id: v.id, lat: v.lat, lng: v.lng, label: venueLabel(v), priority: labelPriority({ state: v.state, minutes: v.minutesToEnd, crowd: v.crowd, selected: v.id === selectedVenueId }) });
      }
    }
    for (const s of spots) {
      if (s.state === 'idle' || !single.has(`s|${s.id}`)) continue;
      candidates.push({ id: s.id, lat: s.lat, lng: s.lng, label: spotLabel(s), priority: labelPriority({ state: s.state, minutes: s.minutes, crowd: s.crowd, selected: s.id === selectedSpotId }) });
    }
    return pickVisibleLabels(candidates, zoom);
  }, [venues, venueMode, spots, selectedVenueId, selectedSpotId, zoom, single]);

  return (
    <MapContainer
      center={UB_CENTER}
      zoom={INITIAL_ZOOM}
      minZoom={10}
      zoomControl={false}
      attributionControl={false}
      className="h-full w-full"
    >
      <TileLayer
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        maxZoom={19}
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
      />
      <MapBridge onReady={onReady} />
      <ViewWatcher onZoom={setZoom} onBounds={setViewBounds} />
      {heatPoints.length > 0 && <CanvasHeatLayer points={heatPoints} opacity={0.48} />}
      {pins.filter((pin) => single.has(`p|${pin.id}`)).map((pin) => (
        <Marker
          key={pin.id}
          position={[pin.lat, pin.lng]}
          icon={pinIcon(pin, pin.id === selectedId)}
          zIndexOffset={pin.id === selectedId ? 1000 : 0}
          title={pin.name}
          eventHandlers={{ click: () => onSelect(pin.id) }}
        />
      ))}
      {venueMode !== 'hidden' &&
        venues.map((v) => (
          <Fragment key={v.id}>
            {v.state === 'peak' && <Circle center={[v.lat, v.lng]} radius={320} interactive={false} pathOptions={PEAK_RING} />}
            {single.has(`v|${v.id}`) && <Marker
              position={[v.lat, v.lng]}
              icon={venueIcon(v, venueMode, v.id === selectedVenueId, labeled.has(v.id))}
              zIndexOffset={v.id === selectedVenueId ? 1600 : VENUE_Z[v.state]}
              title={v.name}
              eventHandlers={{ click: () => onSelectVenue(v.id) }}
            />}
          </Fragment>
        ))}
      {spots.map((s) => (
        <Fragment key={s.id}>
          {s.state === 'peak' && <Circle center={[s.lat, s.lng]} radius={320} interactive={false} pathOptions={PEAK_RING} />}
          {single.has(`s|${s.id}`) && <Marker
            position={[s.lat, s.lng]}
            icon={spotIcon(s, s.id === selectedSpotId, labeled.has(s.id))}
            zIndexOffset={s.id === selectedSpotId ? 1600 : VENUE_Z[s.state] + 50}
            title={s.name}
            eventHandlers={{ click: () => onSelectSpot(s.id) }}
          />}
        </Fragment>
      ))}
      {signals.map((s) => {
        const id = `sig:${s.id}`;
        return (
          <Fragment key={id}>
            {s.type === 'surge' && <Circle center={[s.lat, s.lng]} radius={280} interactive={false} pathOptions={LIVE_RING} />}
            {single.has(`g|${s.id}`) && <Marker
              position={[s.lat, s.lng]}
              icon={signalIcon(s, id === selectedSpotId)}
              zIndexOffset={id === selectedSpotId ? 1600 : s.type === 'surge' ? 1450 : 900}
              title={s.title}
              eventHandlers={{ click: () => onSelectSpot(id) }}
            />}
          </Fragment>
        );
      })}
      {utilities.filter((u) => single.has(`u|${u.id}`)).map((u) => (
        <Marker
          key={u.id}
          position={[u.lat, u.lng]}
          icon={utilityIcon(u, u.id === selectedUtilityId)}
          zIndexOffset={u.id === selectedUtilityId ? 1600 : u.status === 'warning' ? 0 : 300}
          title={u.name}
          eventHandlers={{ click: () => onSelectUtility(u.id) }}
        />
      ))}
      {pickups.filter((p) => single.has(`k|${p.id}`)).map((p) => (
        <Marker
          key={p.id}
          position={[p.pickup_lat, p.pickup_lng]}
          icon={taxiIcon(p, p.id === selectedPickupId)}
          zIndexOffset={p.id === selectedPickupId ? 1500 : 500}
          eventHandlers={{ click: () => onSelectPickup(p.id) }}
        />
      ))}
      {route?.path && (
        <>
          <Polyline positions={route.path} interactive={false} pathOptions={ROUTE_CASING} />
          <Polyline positions={route.path} interactive={false} pathOptions={{ ...ROUTE_LINE, dashArray: route.approx ? '2 10' : undefined }} />
        </>
      )}
      {route && <Marker position={route.dest} icon={destIcon} interactive={false} zIndexOffset={1900} title={route.name} />}
      <ClusterMarkers clusters={clustered.clusters} peakLabeled={peakPick.labeled} />
      {userPos && <Marker position={userPos} icon={carIcon(userHeading)} interactive={false} zIndexOffset={2000} />}
    </MapContainer>
  );
}
