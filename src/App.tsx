import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type L from 'leaflet';
import { ChevronRight, LocateFixed, Plus, X } from 'lucide-react';
import type { FilterKey, Pin, TabKey, UBEvent } from './types';
import {
  confirmPin,
  getEvents,
  getTransportSchedules,
  getWeather,
  getLiveError,
  getPins,
  isLive,
  subscribePins,
} from './services/dataService';
import { FILTERS, UB_CENTER, demandInsight, getPosition, openDirections, useNow } from './lib/util';
import { Brand } from './components/Brand';
import { BottomNav } from './components/BottomNav';
import { MapView, type MapSpot, type UtilityMarker } from './components/MapView';
import { PinSheet } from './components/PinSheet';
import { ReportModal } from './components/ReportModal';
import { ShiftTab } from './components/ShiftTab';
import { PickupTab } from './components/PickupTab';
import { PickupCard } from './components/PickupCard';
import { ChatTab } from './components/ChatTab';
import { ScheduleTab } from './components/ScheduleTab';
import { useSocial } from './lib/social-context';
import { VenueSheet } from './components/VenueSheet';
import { buildVenuePins } from '../shared/venueRadar';
import { ZONE_KIND_META, buildZonePins, reconcileWithVenues, zonePinsForFilter } from '../shared/demandZones';
import { buildHubPins, type TransportSchedule } from '../shared/transportHubs';
import { weatherBadge, type UbWeather } from '../shared/weather';
import { SpotSheet, hubSpot, signalSpot, zoneSpot } from './components/SpotSheet';
import { confirmationCounts, elevateByConfirmations, mapSignals, type LiveSignal, type ReportSignalType } from '../shared/liveSignals';
import { bannerParts, pickTopBanner, type BannerCandidate } from '../shared/topBanner';
import { confirmTarget, getSignals, hasVoted, submitSignal, upvoteSignal } from './services/signals';
import { hubById } from '../shared/transportHubs';
import { SPOT_CATEGORIES, SPOT_CATEGORY_META, driverSpotsForFilter, spotLogo, spotStatus, type DriverSpot, type SpotCategory, type SpotSubFilter } from '../shared/driverSpots';
import { addDriverSpot, getDriverSpots, myVote, verifyDriverSpot } from './services/driverSpots';
import { UtilitySheet } from './components/UtilitySheet';
import { AddSpotModal } from './components/AddSpotModal';
import { usePresenceHeartbeat } from './hooks/usePresenceHeartbeat';
import { heatLegend, ubHeatmap } from '../shared/ubHeatmap';

const HEAT_KEY = 'ubz.heatmap.v1';
/** Нягтаршлын тойм харагдах шүүлтүүрүүд (24ц болон ангиллын шүүлтүүрт нуугдана). */
const HEAT_FILTERS: FilterKey[] = ['all', 'hot', 'event'];

function loadHeatPref(): boolean {
  try {
    return localStorage.getItem(HEAT_KEY) !== 'off';
  } catch {
    return true;
  }
}

const airport = hubById('airport');
const NO_HEAT: never[] = [];

const INSIGHT_TONE = {
  hot: 'border-hot/50 text-hot',
  primary: 'border-taxi/50 text-taxi',
  calm: 'border-line text-slate-200',
} as const;

export default function App() {
  const now = useNow(10_000);
  const [tab, setTab] = useState<TabKey>('map');
  const [pins, setPins] = useState<Pin[]>([]);
  const [filter, setFilter] = useState<FilterKey>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [userPos, setUserPos] = useState<[number, number] | null>(null);
  const [locating, setLocating] = useState(false);
  const { toast, notify: setToast, pickups, profile } = useSocial();
  const [selectedPickupId, setSelectedPickupId] = useState<string | null>(null);
  const [events, setEvents] = useState<UBEvent[]>([]);
  const [selectedVenueId, setSelectedVenueId] = useState<string | null>(null);
  const [schedules, setSchedules] = useState<TransportSchedule[]>([]);
  const [weather, setWeather] = useState<UbWeather | null>(null);
  const [selectedSpotId, setSelectedSpotId] = useState<string | null>(null);
  const [signals, setSignals] = useState<LiveSignal[]>([]);
  // 24ц жолоочийн үйлчилгээ — эрэлтийн радараас тусдаа давхарга (зөвхөн «🛠️ 24ц» шүүлтүүрт).
  const [driverSpots, setDriverSpots] = useState<DriverSpot[]>([]);
  const [utilSub, setUtilSub] = useState<SpotSubFilter>('all');
  const [selectedUtilityId, setSelectedUtilityId] = useState<string | null>(null);
  const [addSpotOpen, setAddSpotOpen] = useState(false);
  // Цагаар жигнэсэн нягтаршлын тойм — анхдагчаар асаалттай, сонголт төхөөрөмж дээр хадгалагдана.
  const [heatOn, setHeatOn] = useState(loadHeatPref);
  const mapRef = useRef<L.Map | null>(null);

  const [live, setLive] = useState(false);

  // Идэвхтэй хэрэглэгчийн heartbeat (/admin → Хэрэглэгчид). Координат илгээгдэхгүй — зөвхөн бүдүүн бүсийн нэр.
  usePresenceHeartbeat({ tab, profile, gps: userPos });

  const reload = useCallback(async () => {
    const [nextPins, nextEvents, nextSignals] = await Promise.all([getPins(), getEvents(), getSignals()]);
    setPins(nextPins);
    setEvents(nextEvents);
    setSignals(nextSignals);
    setLive(isLive());
  }, []);

  useEffect(() => {
    reload();
    const id = window.setInterval(reload, 30_000);
    // Realtime: бусад жолоочийн шинэ цэг, 👍 баталгаажуулалт шууд харагдана.
    const unsubscribe = subscribePins(reload);
    return () => {
      window.clearInterval(id);
      unsubscribe();
    };
  }, [reload]);

  // Тээврийн хуваарь, цаг агаар ховор өөрчлөгддөг — 15 минут тутам (цаг агаарыг CDN мөн 15 минут хадгална).
  useEffect(() => {
    let alive = true;
    const load = async () => {
      const [nextSchedules, nextWeather, nextSpots] = await Promise.all([getTransportSchedules(), getWeather(), getDriverSpots()]);
      if (!alive) return;
      setSchedules(nextSchedules);
      setWeather(nextWeather);
      setDriverSpots(nextSpots);
    };
    void load();
    const id = window.setInterval(load, 15 * 60_000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, []);

  // Амьд GPS: зөвхөн зөвшөөрөл аль хэдийн өгөгдсөн үед (эсвэл «Миний байршил» дарсны дараа) дагана — өөрөө асуухгүй.
  const watchRef = useRef<number | null>(null);
  const startWatch = useCallback(() => {
    if (watchRef.current !== null || !('geolocation' in navigator)) return;
    watchRef.current = navigator.geolocation.watchPosition(
      (pos) => setUserPos([pos.coords.latitude, pos.coords.longitude]),
      () => {},
      { enableHighAccuracy: true, maximumAge: 30_000, timeout: 20_000 },
    );
  }, []);
  useEffect(() => {
    navigator.permissions
      ?.query({ name: 'geolocation' })
      .then((status) => {
        if (status.state === 'granted') startWatch();
      })
      .catch(() => {});
    return () => {
      if (watchRef.current !== null) navigator.geolocation.clearWatch(watchRef.current);
      watchRef.current = null;
    };
  }, [startWatch]);

  const onMapReady = useCallback((map: L.Map | null) => {
    mapRef.current = map;
  }, []);

  const visiblePins = useMemo(
    () => (filter === 'all' ? pins : filter === 'hot' || filter === 'event' || filter === 'traffic' ? pins.filter((p) => p.category === filter) : []),
    [pins, filter],
  );
  const selected = pins.find((p) => p.id === selectedId) ?? null;

  // Радар дээр зөвхөн нээлттэй, нийтийн дуудлагууд таксины цэгээр харагдана.
  const mapPickups = useMemo(
    () =>
      filter === 'all'
        ? pickups.filter(
            (p) => p.scope === 'public' && p.status === 'open' && new Date(p.expires_at).getTime() > now,
          )
        : [],
    [pickups, filter, now],
  );
  const selectedPickup = pickups.find((p) => p.id === selectedPickupId) ?? null;

  // Газарт суурилсан радар: эвентүүдийг газраар нь бүлэглэж, тарах цагаас төлвийг тооцно.
  // Сүүлийн 30 минутын нийт жолооч нарын «Үнэн байна» — ≥ 2 бол тайван цэг ногоон радар болно.
  const confirmCounts = useMemo(() => confirmationCounts(signals, now), [signals, now]);
  const liveSignals = useMemo(() => mapSignals(signals, now), [signals, now]);
  const shownSignals = useMemo(
    () =>
      filter === 'all'
        ? liveSignals
        : filter === 'hot'
          ? liveSignals.filter((s) => s.type === 'surge')
          : filter === 'traffic'
            ? liveSignals.filter((s) => s.type !== 'surge')
            : [],
    [liveSignals, filter],
  );
  const baseVenuePins = useMemo(
    () =>
      buildVenuePins(
        events.map((e) => ({ id: e.id, title: e.name, venue: e.venue, lat: e.lat, lng: e.lng, startsAt: e.startsAt, endsAt: e.endsAt, crowd: e.crowd })),
        now,
      ),
    [events, now],
  );
  const venuePins = useMemo(() => elevateByConfirmations(baseVenuePins, confirmCounts), [baseVenuePins, confirmCounts]);
  const venueMode = filter === 'event' ? 'full' : filter === 'all' ? 'subtle' : 'hidden';
  const selectedVenue = venuePins.find((v) => v.id === selectedVenueId) ?? null;

  // Буудал (вокзал, автобусны буудал, нисэх буудал) ба давтагддаг эрэлтийн бүсүүд.
  const hubPins = useMemo(() => elevateByConfirmations(buildHubPins(schedules, now), confirmCounts), [schedules, now, confirmCounts]);
  const zonePins = useMemo(() => elevateByConfirmations(buildZonePins(now, weather), confirmCounts), [now, weather, confirmCounts]);
  // «Бүгд»-д бүсүүд зөвхөн идэвхтэй үедээ; лавлахын газартай давхцвал нэг л цэг үлдэнэ.
  const { zones: shownZones, venues: shownVenues } = useMemo(
    () => reconcileWithVenues(zonePinsForFilter(zonePins, filter), venuePins, venueMode !== 'hidden'),
    [zonePins, venuePins, filter, venueMode],
  );
  const spots = useMemo<MapSpot[]>(() => {
    const out: MapSpot[] = [];
    if (filter === 'all' || filter === 'hub') {
      for (const h of hubPins) {
        const flight = h.active?.schedule.transportType === 'flight';
        out.push({
          id: h.id,
          name: h.hub.name,
          lat: h.hub.lat,
          lng: h.hub.lng,
          glyph: h.hub.emoji,
          state: h.state,
          label: h.driverConfirmed ? 'Хүн их' : h.state === 'peak' ? (flight ? 'Гарч байна' : 'Бууж байна') : `${h.active?.status.minutesToPeak ?? ''} мин`,
          dim: filter === 'all',
        });
      }
    }
    for (const z of shownZones) {
      out.push({
        id: z.id,
        name: z.zone.name,
        lat: z.lat,
        lng: z.lng,
        glyph: ZONE_KIND_META[z.zone.kind].emoji,
        state: z.state,
        label: z.driverConfirmed ? 'Хүн их' : z.state === 'peak' ? 'Оргил' : `${z.minutesToStart ?? ''} мин`,
        dim: false,
      });
    }
    return out;
  }, [hubPins, shownZones, filter]);
  const selectedSpot = useMemo(() => {
    if (!selectedSpotId) return null;
    const hub = hubPins.find((h) => h.id === selectedSpotId);
    if (hub) return hubSpot(hub, now);
    const zone = zonePins.find((z) => z.id === selectedSpotId);
    if (zone) return zoneSpot(zone);
    const signal = liveSignals.find((s) => `sig:${s.id}` === selectedSpotId);
    return signal ? signalSpot(signal, now) : null;
  }, [selectedSpotId, hubPins, zonePins, liveSignals, now]);

  // «Ойрхон тарах гэж байна»: ногоон / 35 минутын доторх улбар шар давалгаануудаас GPS-д хамгийн тохирохыг сонгоно.
  const banner = useMemo(() => {
    const candidates: BannerCandidate[] = [];
    for (const v of venuePins) {
      if (v.state === 'idle') continue;
      candidates.push({ id: v.id, kind: 'venue', name: v.shortName, lat: v.lat, lng: v.lng, state: v.state, minutes: v.minutesToEnd, crowd: v.crowd, peakLabel: v.driverConfirmed ? 'Жолооч нар баталлаа' : 'Яг тарж байна' });
    }
    for (const h of hubPins) {
      if (h.state === 'idle') continue;
      const flight = h.active?.schedule.transportType === 'flight';
      candidates.push({ id: h.id, kind: 'hub', name: h.hub.shortName, lat: h.hub.lat, lng: h.hub.lng, state: h.state, minutes: h.active?.status.minutesToPeak ?? null, crowd: h.crowd, peakLabel: h.driverConfirmed ? 'Жолооч нар баталлаа' : flight ? 'Зорчигчид гарч байна' : 'Зорчигчид бууж байна' });
    }
    for (const z of zonePins) {
      if (z.state === 'idle') continue;
      candidates.push({ id: z.id, kind: 'zone', name: z.zone.shortName, lat: z.lat, lng: z.lng, state: z.state, minutes: z.minutesToStart, crowd: z.zone.crowd, peakLabel: z.driverConfirmed ? 'Жолооч нар баталлаа' : z.zone.kind === 'transit' ? 'Эрэлт өндөр' : 'Оргил цаг' });
    }
    for (const s of liveSignals) {
      if (s.type !== 'surge') continue;
      candidates.push({ id: `sig:${s.id}`, kind: 'signal', name: s.note ?? 'Жолоочийн дохио', lat: s.lat, lng: s.lng, state: 'peak', minutes: null, crowd: null, peakLabel: 'Хүн бужигнаж байна', boost: Math.min(30, 15 + 5 * (s.confirmations - 1)) });
    }
    return pickTopBanner(candidates, userPos ? { lat: userPos[0], lng: userPos[1] } : null);
  }, [venuePins, hubPins, zonePins, liveSignals, userPos]);

  const heatAllowed = HEAT_FILTERS.includes(filter);
  // Загвар минутын нарийвчлалтай тул 10 секунд тутам дахин тооцохгүй.
  const heatMinute = Math.floor(now / 60_000);
  const heat = useMemo(() => ubHeatmap(heatMinute * 60_000, weather), [heatMinute, weather]);
  const heatPoints = heatOn && heatAllowed ? heat.points : NO_HEAT;

  function toggleHeat() {
    setHeatOn((on) => {
      try {
        localStorage.setItem(HEAT_KEY, on ? 'off' : 'on');
      } catch {
        /* хадгалах боломжгүй бол зөвхөн энэ удаад */
      }
      return !on;
    });
  }

  const utilityMarkers = useMemo<UtilityMarker[]>(
    () =>
      driverSpotsForFilter(driverSpots, filter, utilSub).map((s) => ({
        id: s.id,
        name: s.name,
        lat: s.lat,
        lng: s.lng,
        emoji: SPOT_CATEGORY_META[s.category].emoji,
        logo: spotLogo(s.name),
        color: SPOT_CATEGORY_META[s.category].color,
        status: spotStatus(s, now),
      })),
    [driverSpots, filter, utilSub, now],
  );
  const selectedUtility = driverSpots.find((s) => s.id === selectedUtilityId) ?? null;

  function selectUtility(id: string) {
    setSelectedId(null);
    setSelectedPickupId(null);
    setSelectedVenueId(null);
    setSelectedSpotId(null);
    setSelectedUtilityId(id);
    const u = driverSpots.find((x) => x.id === id);
    if (u) mapRef.current?.panTo([u.lat, u.lng]);
  }

  async function handleUtilityVote(id: string, status: 'open' | 'closed') {
    try {
      const res = await verifyDriverSpot(id, status);
      setDriverSpots(await getDriverSpots());
      setToast(res.added ? 'Баярлалаа! Тэмдэглэлээ 👍' : 'Та энэ цэгт саяхан санал өгсөн байна.');
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Илгээж чадсангүй. Сүлжээгээ шалгаад дахин оролдоно уу.');
    }
  }

  /** «+ 24ц цэг нэмэх»: GPS (байвал), үгүй бол газрын зургийн төв цэг дээр шинэ үйлчилгээний цэг. */
  async function handleAddSpot(input: { category: SpotCategory; name: string; note: string; is24h: boolean }) {
    try {
      const [lat, lng] = userPos ?? (await getPosition(4000)) ?? getMapCenter();
      const spot = await addDriverSpot({ ...input, lat, lng });
      setDriverSpots(await getDriverSpots());
      setAddSpotOpen(false);
      setFilter('utility');
      setUtilSub('all');
      selectUtility(spot.id);
      mapRef.current?.flyTo([spot.lat, spot.lng], 15);
      setToast('Цэг нэмэгдлээ. Админ баталгаажуулна. Баярлалаа!');
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Илгээж чадсангүй. Сүлжээгээ шалгаад дахин оролдоно уу.');
    }
  }

  function openBanner() {
    if (!banner) return;
    const c = banner.candidate;
    setFilter('all');
    setSelectedId(null);
    setSelectedPickupId(null);
    setSelectedVenueId(c.kind === 'venue' ? c.id : null);
    setSelectedSpotId(c.kind === 'venue' ? null : c.id);
    setSelectedUtilityId(null);
    mapRef.current?.flyTo([c.lat, c.lng], 15);
  }

  /** «Үнэн байна» — venue / буудал / бүс (нийтийн 30 минутын тоолуур) эсвэл амьд дохио (`sig:`). */
  async function handleShared(target: { id: string; name: string; lat: number; lng: number }) {
    try {
      const res = target.id.startsWith('sig:') ? await upvoteSignal(target.id.slice(4)) : await confirmTarget(target);
      await reload();
      if (res.added) setToast('Баярлалаа! Баталгаажууллаа 👍');
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Баталгаажуулж чадсангүй. Сүлжээгээ шалгаад дахин оролдоно уу.');
    }
  }
  const badge = weatherBadge(weather);

  function selectSpot(id: string) {
    setSelectedUtilityId(null);
    setSelectedId(null);
    setSelectedPickupId(null);
    setSelectedVenueId(null);
    setSelectedSpotId(id);
    const s = spots.find((x) => x.id === id) ?? liveSignals.find((x) => `sig:${x.id}` === id);
    if (s) mapRef.current?.panTo([s.lat, s.lng]);
  }

  function selectVenue(id: string) {
    setSelectedUtilityId(null);
    setSelectedSpotId(null);
    setSelectedId(null);
    setSelectedPickupId(null);
    setSelectedVenueId(id);
    const v = venuePins.find((x) => x.id === id);
    if (v) mapRef.current?.panTo([v.lat, v.lng]);
  }
  const insight = demandInsight(new Date(now));

  function selectPickup(id: string) {
    setSelectedUtilityId(null);
    setSelectedSpotId(null);
    setSelectedId(null);
    setSelectedVenueId(null);
    setSelectedPickupId(id);
    const p = pickups.find((x) => x.id === id);
    if (p) mapRef.current?.panTo([p.pickup_lat, p.pickup_lng]);
  }

  function selectPin(id: string) {
    setSelectedUtilityId(null);
    setSelectedSpotId(null);
    setSelectedPickupId(null);
    setSelectedVenueId(null);
    setSelectedId(id);
    const pin = pins.find((p) => p.id === id);
    if (pin) mapRef.current?.panTo([pin.lat, pin.lng]);
  }

  async function handleConfirm(id: string) {
    try {
      const res = await confirmPin(id);
      await reload();
      if (res.added) setToast('Баярлалаа! Баталгаажууллаа 👍');
    } catch {
      setToast('Баталгаажуулж чадсангүй. Сүлжээгээ шалгаад дахин оролдоно уу.');
    }
  }

  async function locateMe() {
    if (locating) return;
    setLocating(true);
    const pos = await getPosition();
    setLocating(false);
    if (pos) {
      setUserPos(pos);
      startWatch();
      mapRef.current?.flyTo(pos, 15);
    } else {
      setUserPos(null);
      mapRef.current?.flyTo(UB_CENTER, 14);
      setToast('Байршил тогтоож чадсангүй — Сүхбаатарын талбайг харууллаа');
    }
  }

  /** «+ Мэдээлэл оруулах»: GPS (байвал), үгүй бол газрын зургийн төв цэг дээр амьд дохио үүсгэнэ. */
  async function handleReport(type: ReportSignalType, note: string) {
    try {
      const [lat, lng] = userPos ?? (await getPosition(4000)) ?? getMapCenter();
      const signal = await submitSignal(type, note, lat, lng);
      await reload();
      setReportOpen(false);
      setFilter('all');
      setSelectedId(null);
      setSelectedPickupId(null);
      setSelectedVenueId(null);
      setSelectedSpotId(`sig:${signal.id}`);
      mapRef.current?.flyTo([signal.lat, signal.lng], 15);
      setToast('Мэдээлэл нэмэгдлээ. Баярлалаа!');
    } catch (err) {
      setReportOpen(false);
      setToast(err instanceof Error ? err.message : 'Илгээж чадсангүй. Сүлжээгээ шалгаад дахин оролдоно уу.');
    }
  }

  function showEventOnMap(event: UBEvent) {
    // Эвентийн газрын цэгийг сонгоно (эвент бүр тусдаа цэг биш, газраараа бүлэглэгдсэн).
    const venue = venuePins.find((v) => v.events.some((e) => e.id === event.id));
    setTab('map');
    setFilter('event');
    setSelectedPickupId(null);
    setSelectedId(null);
    setSelectedSpotId(null);
    setSelectedVenueId(venue?.id ?? null);
    mapRef.current?.flyTo(venue ? [venue.lat, venue.lng] : [event.lat, event.lng], 15);
  }

  // Escape: нээлттэй доод хуудсыг хаана (цонх нээлттэй үед цонх өөрөө хаагдана).
  const sheetOpen = Boolean(selectedId || selectedPickupId || selectedVenueId || selectedSpotId || selectedUtilityId);
  useEffect(() => {
    if (!sheetOpen || reportOpen || addSpotOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setSelectedId(null);
      setSelectedPickupId(null);
      setSelectedVenueId(null);
      setSelectedSpotId(null);
      setSelectedUtilityId(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sheetOpen, reportOpen, addSpotOpen]);

  // Идэвхтэй шүүлтүүр дэлгэцээс гадуур үлдвэл (жишээ нь хуваариас «Эвент» рүү үсрэхэд) мөрийг гүйлгэж харуулна.
  const chipRowRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = chipRowRef.current;
    const chip = row?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!row || !chip) return;
    const target = chip.offsetLeft - (row.clientWidth - chip.offsetWidth) / 2;
    row.scrollTo({ left: Math.max(0, target), behavior: 'smooth' });
  }, [filter, tab]);

  const getMapCenter = (): [number, number] => {
    const c = mapRef.current?.getCenter();
    return c ? [c.lat, c.lng] : UB_CENTER;
  };

  return (
    <div className="mx-auto flex h-dvh max-w-xl flex-col bg-ink">
      <main className="relative min-h-0 flex-1 overflow-hidden">
        {/* Газрын зураг үргэлж mount хэвээр — таб солиход төлөв хадгалагдана. */}
        <div className="absolute inset-0 z-0" aria-hidden={tab !== 'map'}>
          <MapView
            pins={visiblePins}
            venues={shownVenues}
            spots={spots}
            selectedSpotId={selectedSpotId}
            onSelectSpot={selectSpot}
            signals={shownSignals}
            heatPoints={heatPoints}
            utilities={utilityMarkers}
            selectedUtilityId={selectedUtilityId}
            onSelectUtility={selectUtility}
            venueMode={venueMode}
            selectedVenueId={selectedVenueId}
            onSelectVenue={selectVenue}
            pickups={mapPickups}
            selectedId={selectedId}
            selectedPickupId={selectedPickupId}
            onSelectPickup={selectPickup}
            userPos={userPos}
            onSelect={selectPin}
            onReady={onMapReady}
          />
        </div>

        {tab === 'map' && (
          <>
            <div className="pt-safe pointer-events-none absolute inset-x-0 top-0 z-10 bg-gradient-to-b from-ink via-ink/85 to-transparent pb-4">
              <header className="px-4 pt-3">
                <Brand
                  demo={!live}
                  live={live}
                  right={
                    badge && (
                      <span
                        title="Улаанбаатарын одоогийн цаг агаар (Open-Meteo)"
                        className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                          badge.severe ? 'border-sky-300/60 bg-sky-400/15 text-sky-200' : 'border-line bg-card/80 text-slate-300'
                        }`}
                      >
                        {badge.text}
                      </span>
                    )
                  }
                  onDemoClick={() =>
                    setToast(`Шууд өгөгдөлд холбогдоогүй тул жишээ өгөгдөл харуулж байна.\n[${getLiveError() ?? 'шалтгаан тодорхойгүй'}]`)
                  }
                />
              </header>
              {banner ? (
                <div
                  className={`pointer-events-auto mx-4 mt-2 flex h-12 items-stretch overflow-hidden rounded-2xl border bg-card/95 ${
                    banner.candidate.state === 'peak' ? 'border-hot/60' : 'border-taxi/60'
                  }`}
                >
                  <button
                    type="button"
                    onClick={openBanner}
                    aria-label="Газрын зураг дээр харах"
                    className={`flex min-w-0 flex-1 items-center gap-1.5 px-3 text-left text-sm font-bold ${banner.candidate.state === 'peak' ? 'text-hot' : 'text-taxi'}`}
                  >
                    <span aria-hidden>🔥</span>
                    <span className="min-w-0 truncate">{bannerParts(banner).head}</span>
                    {bannerParts(banner).crowd && <span className="hidden shrink-0 text-slate-300 min-[430px]:inline">· {bannerParts(banner).crowd}</span>}
                    {bannerParts(banner).distance && <span className="shrink-0 text-white">· {bannerParts(banner).distance}</span>}
                  </button>
                  <button
                    type="button"
                    onClick={() => openDirections(banner.candidate.lat, banner.candidate.lng)}
                    className="flex shrink-0 items-center gap-0.5 bg-taxi pl-3 pr-2 text-sm font-extrabold text-ink active:brightness-90"
                  >
                    Очих <ChevronRight size={18} strokeWidth={3} aria-hidden />
                  </button>
                </div>
              ) : (
                <div
                  className={`pointer-events-auto mx-4 mt-2 flex items-center gap-3 rounded-2xl border bg-card/95 px-3 py-2 ${INSIGHT_TONE[insight.tone]}`}
                  role="status"
                >
                  <span className="text-2xl leading-none" aria-hidden>
                    {insight.emoji}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-bold leading-tight">Одоо: {insight.title}</p>
                    <p className="text-xs leading-snug text-slate-300">{insight.text}</p>
                  </div>
                </div>
              )}
              <div
                ref={chipRowRef}
                className="no-scrollbar scroll-fade-x pointer-events-auto mt-2 flex gap-2 overflow-x-auto pl-4 pr-8"
                role="tablist"
                aria-label="Шүүлтүүр"
              >
                {FILTERS.map((f) => {
                  const active = filter === f.key;
                  return (
                    <button
                      key={f.key}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => {
                        setFilter(f.key);
                        setSelectedId(null);
                        setSelectedPickupId(null);
                        setSelectedVenueId(null);
                        setSelectedSpotId(null);
                        setSelectedUtilityId(null);
                        if (f.key === 'utility') {
                          const pts = driverSpotsForFilter(driverSpots, 'utility', utilSub).map((u) => [u.lat, u.lng] as [number, number]);
                          if (pts.length > 1) mapRef.current?.fitBounds(pts, { paddingTopLeft: [30, 230], paddingBottomRight: [30, 110], maxZoom: 15 });
                        }
                        // «Буудал»: зөвхөн хотын зангилаанууд (нисэх буудал 30 км өмнө — тусдаа chip-ээр очно).
                        if (f.key === 'hub') {
                          const city: [number, number][] = [
                            ...hubPins.filter((h) => h.hub.id !== 'airport').map((h) => [h.hub.lat, h.hub.lng] as [number, number]),
                            ...zonePins.filter((z) => z.zone.category === 'transit_hub').map((z) => [z.lat, z.lng] as [number, number]),
                          ];
                          if (city.length > 1) mapRef.current?.fitBounds(city, { paddingTopLeft: [30, 200], paddingBottomRight: [30, 110] });
                        }
                      }}
                      className={`h-11 shrink-0 whitespace-nowrap rounded-full border px-4 text-sm font-bold shadow-md shadow-black/30 ${
                        active
                          ? 'border-taxi bg-taxi text-ink'
                          : 'border-line bg-card/95 text-slate-100 active:bg-card'
                      }`}
                    >
                      {f.label}
                    </button>
                  );
                })}
              </div>
              {filter === 'utility' && (
                <div className="no-scrollbar scroll-fade-x pointer-events-auto mt-2 flex gap-1.5 overflow-x-auto pl-4 pr-8" role="tablist" aria-label="Үйлчилгээний төрөл">
                  {(['all', ...SPOT_CATEGORIES] as const).map((c) => {
                    const active = utilSub === c;
                    return (
                      <button
                        key={c}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => {
                          setUtilSub(c);
                          setSelectedUtilityId(null);
                        }}
                        className={`h-10 shrink-0 whitespace-nowrap rounded-full border px-3 text-xs font-bold ${
                          active ? 'border-white bg-white text-ink' : 'border-line bg-card/95 text-slate-200 active:bg-card'
                        }`}
                      >
                        {c === 'all' ? 'Бүгд' : SPOT_CATEGORY_META[c].chip}
                      </button>
                    );
                  })}
                </div>
              )}
              {filter === 'hub' && airport && (
                <div className="mt-2 flex justify-end px-4">
                  <button
                    type="button"
                    onClick={() => {
                      mapRef.current?.flyTo([airport.lat, airport.lng], 13);
                      if (hubPins.some((h) => h.id === 'hub:airport')) selectSpot('hub:airport');
                    }}
                    className="pointer-events-auto flex h-10 items-center rounded-full border border-sky-300/50 bg-card/95 px-3 text-xs font-bold text-sky-200 shadow-lg active:bg-card"
                  >
                    ✈️ Нисэх (30 км)
                  </button>
                </div>
              )}
            </div>

            {selectedUtility ? (
              <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20">
                <UtilitySheet
                  key={selectedUtility.id}
                  spot={selectedUtility}
                  now={now}
                  gps={userPos}
                  vote={myVote(selectedUtility.id, now)}
                  onVote={(status) => handleUtilityVote(selectedUtility.id, status)}
                  onClose={() => setSelectedUtilityId(null)}
                />
              </div>
            ) : selectedSpot ? (
              <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20">
                <SpotSheet
                  key={selectedSpot.id}
                  spot={selectedSpot}
                  voted={hasVoted(selectedSpot.id.startsWith('sig:') ? selectedSpot.id.slice(4) : selectedSpot.id, now)}
                  onConfirm={() => handleShared(selectedSpot)}
                  onClose={() => setSelectedSpotId(null)}
                />
              </div>
            ) : selectedVenue ? (
              <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20">
                <VenueSheet
                  key={selectedVenue.id}
                  venue={selectedVenue}
                  now={now}
                  voted={hasVoted(selectedVenue.id, now)}
                  onConfirm={() => handleShared(selectedVenue)}
                  onClose={() => setSelectedVenueId(null)}
                />
              </div>
            ) : selectedPickup ? (
              <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20">
                <section
                  role="dialog"
                  aria-label="Хүргэлтийн дуудлага"
                  className="sheet-up pointer-events-auto max-h-[70dvh] overflow-y-auto rounded-t-3xl border-t border-line bg-ink px-4 pb-4 pt-2 shadow-[0_-8px_30px_rgba(0,0,0,0.5)]"
                >
                  <div className="mb-1 flex items-center justify-between">
                    <h2 className="text-base font-bold text-white">🚕 Хүргэлтийн дуудлага</h2>
                    <button
                      type="button"
                      onClick={() => setSelectedPickupId(null)}
                      aria-label="Хаах"
                      className="grid h-12 w-12 place-items-center rounded-full bg-card text-slate-300"
                    >
                      <X size={22} />
                    </button>
                  </div>
                  <PickupCard pickup={selectedPickup} now={now} />
                </section>
              </div>
            ) : selected ? (
              <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20">
                <PinSheet
                  pin={selected}
                  now={now}
                  onClose={() => setSelectedId(null)}
                  onConfirm={handleConfirm}
                />
              </div>
            ) : (
              <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex items-end justify-between gap-3 p-4 pb-6">
                {heatAllowed && (
                  <div className="absolute inset-x-4 bottom-[92px] flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={toggleHeat}
                      aria-pressed={heatOn}
                      aria-label="Нягтаршлын тойм"
                      className={`pointer-events-auto flex h-10 shrink-0 items-center gap-1 rounded-full border px-3 text-xs font-bold shadow-lg ${
                        heatOn ? 'border-orange-400/70 bg-[#3a2410] text-orange-200' : 'border-line bg-card text-slate-300'
                      }`}
                    >
                      🌡️ Нягтаршил
                    </button>
                    {heatOn && (
                      <span
                        role="note"
                        title="Цаг, гарагаар тооцсон ерөнхий чиг — амьд эрэлт биш"
                        className="min-w-0 truncate rounded-full border border-line bg-ink/90 px-2.5 py-1 text-[11px] font-semibold text-slate-300"
                      >
                        {heatLegend(heat)}
                      </span>
                    )}
                  </div>
                )}
                <button
                  type="button"
                  onClick={locateMe}
                  aria-label="Миний байршил"
                  className="pointer-events-auto grid h-14 w-14 shrink-0 place-items-center rounded-full border border-line bg-card text-white shadow-lg active:bg-ink"
                >
                  <LocateFixed size={24} className={locating ? 'animate-pulse text-taxi' : ''} />
                </button>
                <button
                  type="button"
                  onClick={() => (filter === 'utility' ? setAddSpotOpen(true) : setReportOpen(true))}
                  className="pointer-events-auto flex h-16 items-center gap-2 rounded-full bg-taxi pl-4 pr-5 text-base font-extrabold text-ink shadow-[0_6px_24px_rgba(245,158,11,0.45)] active:brightness-90"
                >
                  <Plus size={26} strokeWidth={3} aria-hidden />
                  {filter === 'utility' ? '24ц цэг нэмэх' : 'Мэдээлэл оруулах'}
                </button>
              </div>
            )}
          </>
        )}

        {tab !== 'map' && (
          <div key={tab} className="tab-in absolute inset-0 z-10 overflow-y-auto overscroll-contain bg-ink">
            {tab === 'pickup' && <PickupTab onGoTab={setTab} />}
            {tab === 'chat' && <ChatTab onGoTab={setTab} />}
            {tab === 'schedule' && <ScheduleTab onShowOnMap={showEventOnMap} />}
            {tab === 'shift' && <ShiftTab />}
          </div>
        )}

        {toast && (
          <div
            role="status"
            key={toast}
            className="toast-in pointer-events-none pt-safe absolute inset-x-4 top-3 z-30 whitespace-pre-line break-words rounded-2xl border border-line bg-slate-900/95 px-4 py-3 text-center text-sm font-semibold text-white shadow-xl backdrop-blur"
          >
            {toast}
          </div>
        )}
      </main>

      <BottomNav
        tab={tab}
        onChange={setTab}
        pickupDot={pickups.some(
          (p) => (p.is_mine || p.is_my_job) && (p.status === 'accepted' || p.status === 'arrived' || (p.status === 'open' && new Date(p.expires_at).getTime() > now)),
        )}
      />

      {reportOpen && (
        <ReportModal
          hasGps={userPos !== null}
          onAddSpot={() => {
            setReportOpen(false);
            setAddSpotOpen(true);
          }}
          onClose={() => setReportOpen(false)}
          onSubmit={handleReport}
        />
      )}
      {addSpotOpen && <AddSpotModal hasGps={userPos !== null} onClose={() => setAddSpotOpen(false)} onSubmit={handleAddSpot} />}
    </div>
  );
}
