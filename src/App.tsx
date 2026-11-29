import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type L from 'leaflet';
import { CloudSnow, Crosshair, Layers, Plane, Plus, Snowflake } from './components/Icons';
import type { FilterKey, Pin, TabKey, UBEvent } from './types';
import {
  getEvents,
  getTransportSchedules,
  getWeather,
  getLiveError,
  getPins,
  isLive,
  subscribePins,
} from './services/dataService';
import { FILTERS, NAVIGATE_EVENT, UB_CENTER, demandInsight, directionsUrl, getPosition, openDirections, useNow, type NavigateDetail } from './lib/util';
import { ARRIVE_KM, OFF_ROUTE_KM, REROUTE_KM, REROUTE_MIN_MOVE_KM, bearingDeg, fetchRoute, routeProgress, type RouteInfo } from '../shared/route';
import { NavBanner } from './components/NavBanner';
import { haversineKm } from '../shared/topBanner';
import { RouteBar } from './components/RouteBar';
import { BrandMark, Wordmark } from './components/Brand';
import { DriverDock } from './components/DriverDock';
import { TopPicksCard } from './components/TopPicksCard';
import { fetchIntentCounts, getMyIntent, recordIntent } from './services/intents';
import { headingFor, intentTargetFor } from '../shared/driverIntents';
import { CrowdPrompt, type CrowdPromptData } from './components/CrowdPrompt';
import { Welcome } from './components/Welcome';
import { detectPlatform, shouldShowWelcome } from '../shared/welcome';
import { TERMS_ACCEPTED_KEY, TERMS_VERSION, parseAcceptedTerms } from '../shared/terms';
import { isAutomatedBrowser } from './lib/deviceId';
import { addSample, type GpsSample } from '../shared/stationary';
import { answeredAt, fetchReportSummary, markPrompted, promptedKeys, submitReport } from './services/crowdReports';
import { EMPTY_SUMMARY, confirmationText, confirmedYesCounts, delayFlightFor, noReportsFor, promptKey, shouldPromptNow, type CrowdAnswer, type ReportKind, type ReportSummary } from '../shared/crowdReports';
import { SheetClose, SheetGrabber, sheetCls } from './components/ui';
import { HUB_ICON, UTILITY_ICON, ZONE_ICON } from './lib/markerSvg';
import { BottomNav } from './components/BottomNav';
import { MapView, type MapRoute, type MapSpot, type UtilityMarker } from './components/MapView';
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
import { buildZonePins, reconcileWithVenues, zonePinsForFilter } from '../shared/demandZones';
import { buildHubPins, hubById, upcomingFlights, FLIGHT_EXIT_TO_MIN, type TransportSchedule } from '../shared/transportHubs';
import { pickTop, PICK_WEIGHTS, type PickCandidate, type TopPick } from '../shared/topPicks';
import { fmtTemp, isSevereCold, isSevereWeather, type UbWeather } from '../shared/weather';
import { SpotSheet, hubSpot, signalSpot, zoneSpot } from './components/SpotSheet';
import { elevateByConfirmations, mapSignals, type LiveSignal, type ReportSignalType } from '../shared/liveSignals';
import { getSignals, submitSignal, upvoteSignal } from './services/signals';
import { SPOT_CATEGORIES, driverSpotsForFilter, spotLogo, spotStatus, type DriverSpot, type SpotCategory, type SpotSubFilter } from '../shared/driverSpots';
import { addDriverSpot, getDriverSpots, myVote, verifyDriverSpot } from './services/driverSpots';
import { UtilitySheet } from './components/UtilitySheet';
import { AddSpotModal } from './components/AddSpotModal';
import { getPinOverrides } from './services/pinOverrides';
import { BetaConsent } from './components/BetaConsent';
import { SHOW_BETA_CONSENT, isTabHidden } from './lib/features';
import { getConsent, setConsent, setTelemetryUser, startTelemetry, track } from './lib/telemetry';
import { betaUserLabel, shouldAskConsent } from '../shared/betaEvents';
import { applyHubOverrides, applyPinOverrides, applyZoneOverrides, overrideMap, type PinOverride } from '../shared/pinOverrides';
import { usePresenceHeartbeat } from './hooks/usePresenceHeartbeat';
import { ubHeatmap } from '../shared/ubHeatmap';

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

const NO_HEAT: never[] = [];
/** Зан төлөвийн бүртгэл дэх табын нэр. */
const TAB_EVENT_ID: Record<TabKey, string> = { map: 'radar', pickup: 'delivery', chat: 'chat', schedule: 'schedule', shift: 'shift' };

/** 24ц дэд шүүлтүүрийн нэр (emoji-гүй). */
const UTIL_SUB_LABEL: Record<SpotSubFilter, string> = { all: 'Бүгд', tire: 'Дугуй', food_coffee: 'Хоол/Кофе' };

/** Шүүлтүүрийн нарийн (32px) товч: идэвхтэй нь өндөр ялгаралтай цагаан. */
const pillCls = (active: boolean) =>
  `hit-44 h-8 shrink-0 whitespace-nowrap rounded-full border px-3 text-[13px] font-semibold ${
    active ? 'border-paper bg-paper text-ink' : 'border-white/[0.08] bg-pill/95 text-slate-200 active:bg-pill'
  }`;
/** Баруун ирмэгийн дугуй товч (42px). */
const mapBtnCls = 'glass pointer-events-auto grid h-[42px] w-[42px] place-items-center rounded-full text-slate-200 active:bg-ink';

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
  // 24ц жолоочийн үйлчилгээ — эрэлтийн радараас тусдаа давхарга (зөвхөн «24ц» шүүлтүүрт).
  const [rawDriverSpots, setDriverSpots] = useState<DriverSpot[]>([]);
  const [utilSub, setUtilSub] = useState<SpotSubFilter>('all');
  const [selectedUtilityId, setSelectedUtilityId] = useState<string | null>(null);
  const [addSpotOpen, setAddSpotOpen] = useState(false);
  // Админы гараар зассан байршил (/admin → Байршил) — кодын болон хүснэгтийн координатыг дарна.
  const [pinOverrides, setPinOverrides] = useState<PinOverride[]>([]);
  const overrides = useMemo(() => overrideMap(pinOverrides), [pinOverrides]);
  const driverSpots = useMemo(() => applyPinOverrides(rawDriverSpots, overrides), [rawDriverSpots, overrides]);
  // Цагаар жигнэсэн нягтаршлын тойм — анхдагчаар асаалттай, сонголт төхөөрөмж дээр хадгалагдана.
  const [heatOn, setHeatOn] = useState(loadHeatPref);
  const mapRef = useRef<L.Map | null>(null);

  const [live, setLive] = useState(false);

  // Хаалттай туршилт: анхны удаа ил тод зөвшөөрөл асууна; зөвшөөрсөн бол л үйлдлийн бүртгэл ажиллана.
  // Анхны нээлтийн дэлгэц + үйлчилгээний нөхцөл: одоогийн хувилбарыг зөвшөөрөөгүй бол (анх удаа, эсвэл хувилбар
  // солигдсон) харуулна. Зөвшөөрсөн хувилбар зөвхөн энэ төхөөрөмжид хадгалагдана.
  const [acceptedTerms] = useState(() => {
    try {
      return parseAcceptedTerms(localStorage.getItem(TERMS_ACCEPTED_KEY));
    } catch {
      return null;
    }
  });
  const [showWelcome, setShowWelcome] = useState(() =>
    shouldShowWelcome({ acceptedTermsVersion: acceptedTerms, currentTermsVersion: TERMS_VERSION, pathname: window.location.pathname, automated: isAutomatedBrowser() }),
  );
  const closeWelcome = () => {
    try {
      localStorage.setItem(TERMS_ACCEPTED_KEY, TERMS_VERSION);
    } catch {
      /* хадгалах боломжгүй — дараагийн нээлтэд дахин асууна */
    }
    setShowWelcome(false);
  };
  const [askConsent, setAskConsent] = useState(() => SHOW_BETA_CONSENT && shouldAskConsent(getConsent(), window.location.pathname));
  useEffect(() => {
    startTelemetry();
  }, []);
  useEffect(() => {
    setTelemetryUser(betaUserLabel(profile?.full_name));
  }, [profile]);
  useEffect(() => {
    track('tab_view', TAB_EVENT_ID[tab]);
  }, [tab, askConsent]);

  // Идэвхтэй хэрэглэгчийн heartbeat (/admin → Хэрэглэгчид). Координат илгээгдэхгүй — зөвхөн бүдүүн бүсийн нэр.
  usePresenceHeartbeat({ tab, profile, gps: userPos });

  const reload = useCallback(async () => {
    const [nextPins, nextEvents, nextSignals] = await Promise.all([getPins(), getEvents(), getSignals()]);
    setPins(nextPins);
    setEvents(nextEvents);
    setSignals(nextSignals);
    setLive(isLive());
  }, []);

  // «Хэдэн жолооч явж байна»: зөвхөн нийлбэр тоо. Алдвал сүүлийн тоо хэвээр, `intentsStale` = true (жижиг тэмдэг).
  const [intentCounts, setIntentCounts] = useState<Map<string, number>>(() => new Map());
  const [intentsStale, setIntentsStale] = useState(false);
  // «Хүн байна уу?» нийлбэр (Үе шат 4) — ижил хэмнэлээр татна; алдвал сүүлийнх хэвээр.
  const [reportSummary, setReportSummary] = useState<ReportSummary>(EMPTY_SUMMARY);
  const loadIntents = useCallback(async () => {
    const [next, summary] = await Promise.all([fetchIntentCounts(), fetchReportSummary()]);
    if (next) setIntentCounts(next);
    if (summary) setReportSummary(summary);
    // Зөвхөн «явж буй жолооч»-ийн тоо хуучирсан эсэх; баталгааны нийлбэр алдвал сүүлийнх нь чимээгүй хэвээр.
    setIntentsStale(next === null);
  }, []);
  useEffect(() => {
    if (tab !== 'map') return;
    loadIntents();
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') loadIntents();
    }, 60_000);
    return () => window.clearInterval(id);
  }, [tab, loadIntents]);

  useEffect(() => {
    reload();
    const id = window.setInterval(reload, 30_000);
    // Realtime: бусад жолоочийн шинэ цэг, баталгаажуулалт шууд харагдана.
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
      const [nextSchedules, nextWeather, nextSpots, nextOverrides] = await Promise.all([getTransportSchedules(), getWeather(), getDriverSpots(), getPinOverrides()]);
      if (!alive) return;
      setPinOverrides(nextOverrides);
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
  const gpsSamples = useRef<GpsSample[]>([]);
  const startWatch = useCallback(() => {
    if (watchRef.current !== null || !('geolocation' in navigator)) return;
    watchRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        // Зогссон эсэхийг тодорхойлох сүүлийн 60 секундийн дээж — зөвхөн энэ төхөөрөмжийн санах ойд.
        gpsSamples.current = addSample(gpsSamples.current, {
          t: pos.timestamp,
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          speed: typeof pos.coords.speed === 'number' && Number.isFinite(pos.coords.speed) ? pos.coords.speed : null,
          accuracy: Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : null,
        });
        setUserPos([pos.coords.latitude, pos.coords.longitude]);
      },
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

  /**
   * Цэгийг доод хуудсанд дарагдахгүй байхаар харуулна: газрын зургийн төвөөс дээш,
   * харагдах хэсгийн голд (хуудас дэлгэцийн доод ~хагасыг эзэлдэг).
   */
  const focusOn = useCallback((lat: number, lng: number, zoom?: number) => {
    const map = mapRef.current;
    if (!map) return;
    const z = zoom ?? map.getZoom();
    const target = map.unproject(map.project([lat, lng], z).add([0, map.getSize().y * 0.22]), z);
    if (zoom === undefined) map.panTo(target);
    else map.flyTo(target, z);
  }, []);

  const onMapReady = useCallback((map: L.Map | null) => {
    mapRef.current = map;
    // Хэрэглэгч газрын зургийг гараар чирвэл машиныг дагахаа зогсооно («Төвлөрөх» дарж үргэлжлүүлнэ).
    map?.on('dragstart', () => setFollowing(false));
  }, []);

  // Явж буй чиг: дараалсан хоёр GPS цэгээс (8 м-ээс их хөдөлсөн үед) — машины тэмдгийг эргүүлнэ.
  const [heading, setHeading] = useState<number | null>(null);
  const headingFromRef = useRef<[number, number] | null>(null);
  useEffect(() => {
    if (!userPos) return;
    const prev = headingFromRef.current;
    if (!prev) {
      headingFromRef.current = userPos;
      return;
    }
    const a = { lat: prev[0], lng: prev[1] };
    const b = { lat: userPos[0], lng: userPos[1] };
    if (haversineKm(a, b) < 0.008) return;
    headingFromRef.current = userPos;
    setHeading(bearingDeg(a, b));
  }, [userPos]);

  // ── Апп доторх чиглэл: «Очих» дарахад Google Maps руу үсрэхгүй, энэ газрын зураг дээр зам зурна. ──
  const [nav, setNav] = useState<{ lat: number; lng: number; name: string } | null>(null);
  const [route, setRoute] = useState<RouteInfo | null>(null);
  const [navNoGps, setNavNoGps] = useState(false);
  /** Сүүлд зам тооцсон эхлэл цэг — GPS бага зэрэг хөдлөх бүрт дахин асуухгүй. */
  const routeOriginRef = useRef<[number, number] | null>(null);
  const routeAtRef = useRef(0);
  /** Газрын зураг машиныг дагаж байгаа эсэх (чиглүүлгийн үед). */
  const [following, setFollowing] = useState(false);
  const followZoomedRef = useRef(false);
  /** Явж буй замын хүсэлт — шинэ хүсэлт эхлэх, чиглэл зогсох үед л цуцална (GPS шинэчлэгдэх бүрт биш). */
  const routeAbortRef = useRef<AbortController | null>(null);

  /** Зам (эсвэл очих цэг)-ыг дээд мөр, доод самбарт дарагдахгүйгээр бүтнээр харуулна. */
  const fitRoute = useCallback((points: [number, number][]) => {
    const map = mapRef.current;
    if (!map || points.length === 0) return;
    if (points.length === 1) map.flyTo(points[0], 15);
    else map.fitBounds(points, { paddingTopLeft: [36, 130], paddingBottomRight: [64, 170], maxZoom: 16 });
  }, []);

  const stopNav = useCallback(() => {
    setNav(null);
    setRoute(null);
    setNavNoGps(false);
    routeOriginRef.current = null;
    routeAbortRef.current?.abort();
  }, []);

  useEffect(() => {
    const onNavigate = (e: Event) => {
      const d = (e as CustomEvent<NavigateDetail>).detail;
      setTab('map');
      setSelectedId(null);
      setSelectedPickupId(null);
      setSelectedVenueId(null);
      setSelectedSpotId(null);
      setSelectedUtilityId(null);
      setRoute(null);
      setNavNoGps(false);
      routeOriginRef.current = null;
      followZoomedRef.current = false;
      setFollowing(true);
      routeAbortRef.current?.abort();
      setNav({ lat: d.lat, lng: d.lng, name: d.name ?? 'Очих цэг' });
      startWatch();
      // GPS хараахан байхгүй бол нэг удаа асууна; олдохгүй бол зөвхөн очих цэгийг харуулна.
      void getPosition().then((pos) => {
        if (pos) setUserPos(pos);
        else {
          setNavNoGps(true);
          mapRef.current?.flyTo([d.lat, d.lng], 15);
        }
      });
    };
    window.addEventListener(NAVIGATE_EVENT, onNavigate);
    return () => window.removeEventListener(NAVIGATE_EVENT, onNavigate);
  }, [startWatch]);

  // GPS хөдлөх бүрт: хүрсэн эсэхийг шалгаж, хангалттай холдсон бол замыг дахин тооцно.
  useEffect(() => {
    if (!nav || !userPos) return;
    const me = { lat: userPos[0], lng: userPos[1] };
    if (routeOriginRef.current && haversineKm(me, nav) < ARRIVE_KM) {
      setToast(`${nav.name} — хүрлээ`);
      stopNav();
      return;
    }
    const last = routeOriginRef.current;
    if (last) {
      // Зам байгаа бол: замаас хазайсан (эргэлт алдсан) үед л дахин тооцно. Шулуун ойролцооллын үед: хэсэг явсны дараа дахин оролдоно.
      const moved = haversineKm(me, { lat: last[0], lng: last[1] });
      const stale = route && !route.approx ? moved >= REROUTE_MIN_MOVE_KM && routeProgress(me, route).offKm > OFF_ROUTE_KM : moved >= REROUTE_KM;
      if (!stale || Date.now() - routeAtRef.current < 5000) return;
    }
    routeOriginRef.current = userPos;
    routeAtRef.current = Date.now();
    setNavNoGps(false);
    routeAbortRef.current?.abort();
    const ctrl = new AbortController();
    routeAbortRef.current = ctrl;
    void fetchRoute(me, nav, ctrl.signal).then((next) => {
      if (!next) return;
      setRoute(next);
    });
  }, [nav, userPos, route, stopNav, setToast]);

  const progress = useMemo(
    () => (nav && route && userPos ? routeProgress({ lat: userPos[0], lng: userPos[1] }, route) : null),
    [nav, route, userPos],
  );

  // Дагах горим: GPS шинэчлэгдэх бүрт газрын зураг машин дээр төвлөрнө (эхний удаа гудамжны түвшинд ойртуулна).
  useEffect(() => {
    const map = mapRef.current;
    if (!nav || !following || !userPos || !map) return;
    if (!followZoomedRef.current) {
      followZoomedRef.current = true;
      map.setView(userPos, 17, { animate: true });
    } else map.panTo(userPos, { animate: true });
  }, [nav, following, userPos]);

  // Чиглүүлгийн үед дэлгэц унтрахгүй (дэмждэг хөтөч дээр).
  const navActive = nav !== null;
  useEffect(() => {
    if (!navActive || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let alive = true;
    const acquire = () => {
      if (document.visibilityState !== 'visible') return;
      navigator.wakeLock.request('screen').then(
        (l) => {
          if (alive) lock = l;
          else void l.release();
        },
        () => {},
      );
    };
    acquire();
    document.addEventListener('visibilitychange', acquire);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', acquire);
      void lock?.release().catch(() => {});
    };
  }, [navActive]);

  // Зам дээр яваа үед машин замын чигийг харна (GPS-ийн чичиргээнээс тогтвортой).
  const carHeading = progress && !route?.approx && progress.offKm < 0.03 ? progress.bearing : heading;

  const mapRoute = useMemo<MapRoute | null>(
    () => (nav ? { dest: [nav.lat, nav.lng], name: nav.name, path: progress?.ahead ?? route?.path ?? null, approx: route?.approx ?? false } : null),
    [nav, route, progress],
  );

  const visiblePins = useMemo(
    () => (filter === 'all' ? pins : filter === 'hot' || filter === 'event' || filter === 'traffic' ? pins.filter((p) => p.category === filter) : []),
    [pins, filter],
  );
  const selected = pins.find((p) => p.id === selectedId) ?? null;

  // Радар дээр зөвхөн нээлттэй, нийтийн дуудлагууд таксины цэгээр харагдана.
  const mapPickups = useMemo(
    () =>
      filter === 'all' && !isTabHidden('pickup')
        ? pickups.filter(
            (p) => p.scope === 'public' && p.status === 'open' && new Date(p.expires_at).getTime() > now,
          )
        : [],
    [pickups, filter, now],
  );
  const selectedPickup = pickups.find((p) => p.id === selectedPickupId) ?? null;

  // Газарт суурилсан радар: эвентүүдийг газраар нь бүлэглэж, тарах цагаас төлвийг тооцно.
  // «Жолооч нар баталлаа»: сүүлийн 30 минутын «Хүн байна уу?» → «Байна» (≥ 2, «Байхгүй» олонх биш) бол тайван цэг
  // ногоон радар болно. Хуучин «Үнэн байна» товчийг сольсон (Үе шат 4) — нэг л баталгаажуулалтын систем.
  const confirmCounts = useMemo(() => confirmedYesCounts(reportSummary), [reportSummary]);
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
  const venuePins = useMemo(() => applyPinOverrides(elevateByConfirmations(baseVenuePins, confirmCounts), overrides), [baseVenuePins, confirmCounts, overrides]);
  const venueMode = filter === 'event' ? 'full' : filter === 'all' ? 'subtle' : 'hidden';
  const selectedVenue = venuePins.find((v) => v.id === selectedVenueId) ?? null;

  // Буудал (вокзал, автобусны буудал, нисэх буудал) ба давтагддаг эрэлтийн бүсүүд.
  const hubPins = useMemo(() => applyHubOverrides(elevateByConfirmations(buildHubPins(schedules, now), confirmCounts), overrides), [schedules, now, confirmCounts, overrides]);
  const zonePins = useMemo(() => applyZoneOverrides(elevateByConfirmations(buildZonePins(now, weather), confirmCounts), overrides), [now, weather, confirmCounts, overrides]);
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
          icon: HUB_ICON[h.hub.defaultType],
          kind: 'hub',
          state: h.state,
          minutes: h.active?.status.minutesToPeak ?? null,
          crowd: h.crowd,
          flight,
          driverConfirmed: h.driverConfirmed,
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
        icon: ZONE_ICON[z.zone.kind],
        kind: 'zone',
        state: z.state,
        minutes: z.minutesToStart,
        crowd: z.zone.crowd,
        driverConfirmed: z.driverConfirmed,
        dim: false,
      });
    }
    return out;
  }, [hubPins, shownZones, filter]);
  // Нисэх буудал: хуваарьгүй үед ч товч нь ажиллана; гараар зассан байршил байвал тэр.
  const airport = useMemo(() => {
    const base = hubById('airport');
    const o = overrides.get('hub:airport');
    return base && o ? { ...base, lat: o.lat, lng: o.lng } : base;
  }, [overrides]);
  const selectedSpot = useMemo(() => {
    if (!selectedSpotId) return null;
    const hub = hubPins.find((h) => h.id === selectedSpotId);
    if (hub) return hubSpot(hub, now);
    const zone = zonePins.find((z) => z.id === selectedSpotId);
    if (zone) return zoneSpot(zone);
    const signal = liveSignals.find((s) => `sig:${s.id}` === selectedSpotId);
    return signal ? signalSpot(signal, now) : null;
  }, [selectedSpotId, hubPins, zonePins, liveSignals, now]);


  // «Одоо очих шилдэг 3»: эвент тарах, нислэгийн зорчигч гарах, буудал, эрэлтийн бүс (шөнийн амьдрал орно), амьд дохио.
  const topPicks = useMemo<TopPick[]>(() => {
    const list: PickCandidate[] = [];
    for (const v of venuePins) {
      if (v.state === 'idle' || (v.minutesToEnd === null && !v.driverConfirmed)) continue;
      list.push({ id: v.id, kind: 'venue', name: v.shortName, lat: v.lat, lng: v.lng, crowd: v.crowd, minutesToExit: v.state === 'peak' ? 0 : (v.minutesToEnd ?? 0), confirmed: v.driverConfirmed });
    }
    // Нислэг тус бүр: зорчигч гарах цонх (буултаас +30…+45 мин) хүртэлх минут; гарч байх үед ≤ 0.
    if (airport) {
      for (const f of upcomingFlights(schedules, now, PICK_WEIGHTS.maxLeadMin + FLIGHT_EXIT_TO_MIN)) {
        const s = f.schedule;
        list.push({
          id: `flight:${s.id}@${f.scheduledAt}`,
          kind: 'flight',
          name: s.flightNo ? `${s.origin ?? s.label} · ${s.flightNo}` : s.label,
          lat: airport.lat,
          lng: airport.lng,
          crowd: s.crowd,
          minutesToExit: (f.exitFrom - now) / 60_000,
          flightNo: s.flightNo ?? null,
        });
      }
    }
    for (const h of hubPins) {
      if (h.hub.id === 'airport' || h.state === 'idle' || !h.active) continue;
      list.push({ id: h.id, kind: 'hub', name: h.hub.shortName, lat: h.hub.lat, lng: h.hub.lng, crowd: h.crowd, minutesToExit: h.state === 'peak' ? 0 : h.active.status.minutesToPeak, confirmed: h.driverConfirmed });
    }
    for (const z of zonePins) {
      if (z.state === 'idle') continue;
      list.push({ id: z.id, kind: 'zone', name: z.zone.shortName, lat: z.lat, lng: z.lng, crowd: z.zone.crowd, minutesToExit: z.state === 'peak' ? 0 : (z.minutesToStart ?? PICK_WEIGHTS.maxLeadMin), confirmed: z.driverConfirmed });
    }
    for (const sg of liveSignals) {
      if (sg.type !== 'surge') continue;
      list.push({ id: `sig:${sg.id}`, kind: 'signal', name: sg.note ?? 'Жолоочийн дохио', lat: sg.lat, lng: sg.lng, crowd: null, minutesToExit: 0 });
    }
    const withDrivers = list.map((c) => ({ ...c, driversHeading: headingFor(intentCounts, c.id), noReports: noReportsFor(reportSummary, intentTargetFor(c.id)) }));
    return pickTop(withDrivers, userPos ? { lat: userPos[0], lng: userPos[1] } : null);
  }, [venuePins, hubPins, zonePins, liveSignals, schedules, airport, now, userPos, intentCounts, reportSummary]);

  // «Хүн байна уу?»: идэвхтэй санаатай жолооч цэгээсээ ~300 м-т ойртоход нэг удаа асууна (Үе шат 4).
  const [crowdPrompt, setCrowdPrompt] = useState<CrowdPromptData | null>(null);
  useEffect(() => {
    if (tab !== 'map' || crowdPrompt || !userPos) return;
    const intent = getMyIntent(now);
    if (!intent || intent.lat === undefined || intent.lng === undefined) return;
    const check = { intent: { targetId: intent.targetId, expiresAt: intent.expiresAt, lat: intent.lat, lng: intent.lng }, pos: { lat: userPos[0], lng: userPos[1] }, now, answeredAt: answeredAt(now), promptedKeys: promptedKeys(now) };
    // Жолоодлогын аюулгүй байдал: зөвхөн зогссон үед (хурд < 8 км/ц 10 сек, эсвэл 15 сек шилжилтгүй). 300 м дотор
    // хөдөлж байвал асуухгүй — санаа хүчинтэй хугацаанд зогсохыг нь хүлээнэ (дараагийн GPS / цагийн шалгалтаар).
    if (!shouldPromptNow({ ...check, now: Date.now() }, gpsSamples.current)) return;
    const key = promptKey(check.intent);
    markPrompted(key, intent.expiresAt);
    const nearFlights = intent.targetId === 'hub:airport'
      ? upcomingFlights(schedules, now - 15 * 60_000, 105).map((f) => ({ flightNo: f.schedule.flightNo, scheduledAt: f.scheduledAt }))
      : [];
    setCrowdPrompt({
      key,
      targetId: intent.targetId,
      name: intent.name ?? pinMeta(intent.targetId)?.name ?? 'Энэ газар',
      delayFlightNo: intent.targetId === 'hub:airport' ? delayFlightFor(nearFlights, now, intent.flightNo ?? null) : null,
    });
    // pinMeta / schedules өөрчлөгдөхөд дахин шалгах шаардлагагүй — байршил ба цаг л шийднэ.
  }, [userPos, now, tab, crowdPrompt]);

  const dismissCrowdPrompt = useCallback(() => setCrowdPrompt(null), []);

  /** Хариултын үеийн таамаг — админы «таамаг ↔ баталгаа» харьцуулалтад. */
  function predictionFor(targetId: string): { crowd: number | null; state: 'peak' | 'surge' | 'idle' | null } {
    const v = venuePins.find((x) => x.id === targetId);
    if (v) return { crowd: v.crowd, state: v.state };
    const h = hubPins.find((x) => x.id === targetId);
    if (h) return { crowd: h.crowd, state: h.state };
    const z = zonePins.find((x) => x.id === targetId);
    if (z) return { crowd: z.zone.crowd, state: z.state };
    return { crowd: null, state: targetId.startsWith('sig:') ? 'peak' : null };
  }

  function answerCrowd(answer: CrowdAnswer) {
    const p = crowdPrompt;
    if (!p) return;
    setCrowdPrompt(null);
    const kind: ReportKind = p.targetId.startsWith('hub:') ? 'hub' : p.targetId.startsWith('zone:') ? 'zone' : p.targetId.startsWith('sig:') ? 'signal' : 'venue';
    const pred = predictionFor(p.targetId);
    // Шууд тоонд нэмж харуулна; сервер (эсвэл дахин илгээлт) дараагийн татахад баталгаажуулна.
    setReportSummary((s) => {
      const next: ReportSummary = { targets: new Map(s.targets), delays: new Map(s.delays) };
      if (answer === 'delayed' && p.delayFlightNo) {
        const d = next.delays.get(p.delayFlightNo) ?? { n: 0, lastAt: 0 };
        next.delays.set(p.delayFlightNo, { n: d.n + 1, lastAt: Date.now() });
      } else if (answer !== 'delayed') {
        const t = next.targets.get(p.targetId) ?? { yes: 0, no: 0, lastAt: 0 };
        next.targets.set(p.targetId, { yes: t.yes + (answer === 'yes' ? 1 : 0), no: t.no + (answer === 'no' ? 1 : 0), lastAt: Date.now() });
      }
      return next;
    });
    setToast('Баярлалаа!');
    track('verify_click', p.name, answer);
    // Амьд дохио: «Байна» нь хуучин «Үнэн байна»-ны адил +1 ба +10 мин нас өгнө (үүссэнээс 60 мин хүртэл).
    if (answer === 'yes' && p.targetId.startsWith('sig:')) void upvoteSignal(p.targetId.slice(4)).then(() => reload()).catch(() => {});
    void submitReport({ targetId: p.targetId, name: p.name, kind, answer, flightNo: answer === 'delayed' ? p.delayFlightNo : null, predictedCrowd: pred.crowd, predictedState: pred.state }).then((o) => {
      if (o !== 'failed') void loadIntents();
    });
  }

  const heatAllowed = HEAT_FILTERS.includes(filter);
  // Загвар минутын нарийвчлалтай тул 10 секунд тутам дахин тооцохгүй.
  const heatMinute = Math.floor(now / 60_000);
  const heat = useMemo(() => ubHeatmap(heatMinute * 60_000, weather), [heatMinute, weather]);
  const heatPoints = heatOn && heatAllowed ? heat.points : NO_HEAT;

  function toggleHeat() {
    const next = !heatOn;
    try {
      localStorage.setItem(HEAT_KEY, next ? 'on' : 'off');
    } catch {
      /* хадгалах боломжгүй бол зөвхөн энэ удаад */
    }
    track('heatmap_toggle', next ? 'on' : 'off');
    setHeatOn(next);
  }

  /** Цэгийн нэр, ангилал — зан төлөвийн бүртгэлд (координат биш). */
  function pinMeta(id: string): { name: string; category: string } | null {
    const v = venuePins.find((x) => x.id === id);
    if (v) return { name: v.name, category: v.official ? v.category : 'event' };
    const h = hubPins.find((x) => x.id === id);
    if (h) return { name: h.hub.name, category: 'hub' };
    const z = zonePins.find((x) => x.id === id);
    if (z) return { name: z.zone.name, category: 'demand' };
    const s = liveSignals.find((x) => `sig:${x.id}` === id);
    if (s) return { name: s.title, category: 'signal' };
    const u = driverSpots.find((x) => x.id === id);
    if (u) return { name: u.name, category: '24h' };
    const p = pins.find((x) => x.id === id);
    return p ? { name: p.name, category: p.category } : null;
  }
  function trackPin(event: 'pin_open' | 'verify_click', id: string) {
    const m = pinMeta(id);
    track(event, m?.name ?? null, m?.category ?? null);
  }
  /** «Очих» / «Чиглэх»: энэ газрын зураг дээр зам зурж, аль цэг рүү очсоныг бүртгэнэ. */
  function navigateTo(id: string, lat: number, lng: number, flightNo: string | null = null) {
    openDirections(lat, lng, pinMeta(id) ?? undefined);
    // Эрэлтийн цэг рүү «Очих» → санаа бүртгэнэ (өмнөхийг солино). Тоог шууд шинэчилж, дараа нь серверээс татна.
    const target = intentTargetFor(id);
    if (!target) return;
    const prev = getMyIntent()?.targetId ?? null;
    if (prev !== target) {
      setIntentCounts((m) => {
        const next = new Map(m);
        if (prev) next.set(prev, Math.max(0, (next.get(prev) ?? 0) - 1));
        next.set(target, (next.get(target) ?? 0) + 1);
        return next;
      });
    }
    // Хязгаарт хүрвэл (нэг цагт 10 солилт) сервер өмнөхийг хэвээр үлдээнэ — бодит тоог дахин татаад
    // түр нэмсэн тоог буцаана; анхааруулга харуулахгүй.
    const name = pinMeta(target)?.name ?? pinMeta(id)?.name ?? (target === 'hub:airport' ? 'Нисэх буудал' : 'Цэг');
    // Нислэгийг дарсан бол нисэх буудлын (засварласан) байршил руу — ойртолтын асуулт тэр цэгээр шалгагдана.
    const at = target === 'hub:airport' && airport ? { lat: airport.lat, lng: airport.lng } : { lat, lng };
    void recordIntent(target, { ...at, name, flightNo }).then((outcome) => (outcome === 'failed' ? setIntentsStale(true) : loadIntents()));
  }

  const utilityMarkers = useMemo<UtilityMarker[]>(
    () =>
      driverSpotsForFilter(driverSpots, filter, utilSub).map((s) => ({
        id: s.id,
        name: s.name,
        lat: s.lat,
        lng: s.lng,
        icon: UTILITY_ICON[s.category],
        logo: spotLogo(s.name),
        status: spotStatus(s, now),
      })),
    [driverSpots, filter, utilSub, now],
  );
  const selectedUtility = driverSpots.find((s) => s.id === selectedUtilityId) ?? null;

  function selectUtility(id: string) {
    trackPin('pin_open', id);
    setSelectedId(null);
    setSelectedPickupId(null);
    setSelectedVenueId(null);
    setSelectedSpotId(null);
    setSelectedUtilityId(id);
    const u = driverSpots.find((x) => x.id === id);
    if (u) focusOn(u.lat, u.lng);
  }

  async function handleUtilityVote(id: string, status: 'open' | 'closed') {
    track('verify_click', pinMeta(id)?.name ?? null, status === 'open' ? '24h_open' : '24h_closed');
    try {
      const res = await verifyDriverSpot(id, status);
      setDriverSpots(await getDriverSpots());
      setToast(res.added ? 'Баярлалаа! Тэмдэглэлээ.' : 'Та энэ цэгт саяхан санал өгсөн байна.');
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
      track('report_submit', '24h_spot', input.category);
      setFilter('utility');
      setUtilSub('all');
      selectUtility(spot.id);
      focusOn(spot.lat, spot.lng, 15);
      setToast('Цэг нэмэгдлээ. Админ баталгаажуулна. Баярлалаа!');
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Илгээж чадсангүй. Сүлжээгээ шалгаад дахин оролдоно уу.');
    }
  }

  const severeWeather = isSevereWeather(weather);
  const heatCaption = heatOn && heatAllowed ? `Нягтаршил: ${heat.periodLabel}` : null;

  function selectSpot(id: string) {
    trackPin('pin_open', id);
    setSelectedUtilityId(null);
    setSelectedId(null);
    setSelectedPickupId(null);
    setSelectedVenueId(null);
    setSelectedSpotId(id);
    const s = spots.find((x) => x.id === id) ?? liveSignals.find((x) => `sig:${x.id}` === id);
    if (s) focusOn(s.lat, s.lng);
  }

  /** Шилдэг 3-ын мөр: тухайн цэгийн дэлгэрэнгүйг нээнэ (нислэг → нисэх буудал). */
  function openTopPick(p: TopPick) {
    const c = p.candidate;
    setFilter('all');
    if (c.kind === 'venue') selectVenue(c.id);
    else selectSpot(c.kind === 'flight' ? 'hub:airport' : c.id);
    focusOn(c.lat, c.lng, 15);
  }

  function selectVenue(id: string) {
    trackPin('pin_open', id);
    setSelectedUtilityId(null);
    setSelectedSpotId(null);
    setSelectedId(null);
    setSelectedPickupId(null);
    setSelectedVenueId(id);
    const v = venuePins.find((x) => x.id === id);
    if (v) focusOn(v.lat, v.lng);
  }
  const insight = demandInsight(new Date(now));

  function selectPickup(id: string) {
    track('pin_open', 'Хүргэлтийн дуудлага', 'pickup');
    setSelectedUtilityId(null);
    setSelectedSpotId(null);
    setSelectedId(null);
    setSelectedVenueId(null);
    setSelectedPickupId(id);
    const p = pickups.find((x) => x.id === id);
    if (p) focusOn(p.pickup_lat, p.pickup_lng);
  }

  function selectPin(id: string) {
    trackPin('pin_open', id);
    setSelectedUtilityId(null);
    setSelectedSpotId(null);
    setSelectedPickupId(null);
    setSelectedVenueId(null);
    setSelectedId(id);
    const pin = pins.find((p) => p.id === id);
    if (pin) focusOn(pin.lat, pin.lng);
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
      track('report_submit', type, 'signal');
      await reload();
      setReportOpen(false);
      setFilter('all');
      setSelectedId(null);
      setSelectedPickupId(null);
      setSelectedVenueId(null);
      setSelectedSpotId(`sig:${signal.id}`);
      focusOn(signal.lat, signal.lng, 15);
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
    focusOn(venue?.lat ?? event.lat, venue?.lng ?? event.lng, 15);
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
            userHeading={carHeading}
            route={mapRoute}
            onSelect={selectPin}
            onReady={onMapReady}
          />
        </div>

        {tab === 'map' && (
          <>
            <div className="pt-safe pointer-events-none absolute inset-x-0 top-0 z-10">
              {nav ? (
                <NavBanner progress={progress} approx={route?.approx ?? false} destName={nav.name} />
              ) : (
                <>
              {/* 1-р мөр (44px): нэр · температур · шууд / демо төлөв. Газрын зургийг хаах цул хана байхгүй. */}
              <header className="glass pointer-events-auto mx-3 mt-2 flex h-11 items-center gap-2 rounded-2xl pl-3.5 pr-3">
                <BrandMark size={24} />
                <Wordmark />
                <span className="ml-auto flex items-center gap-3">
                  {weather && (
                    <span
                      title={severeWeather ? (isSevereCold(weather.tempC) ? 'Хүйтний эрэлт өндөр' : 'Цасны эрэлт өндөр') : 'Улаанбаатарын одоогийн цаг агаар (Open-Meteo)'}
                      className={`flex items-center gap-1 text-[13px] font-semibold tabular-nums ${severeWeather ? 'text-sky-200' : 'text-slate-300'}`}
                    >
                      {severeWeather && (isSevereCold(weather.tempC) ? <Snowflake size={14} strokeWidth={1.75} aria-hidden /> : <CloudSnow size={14} strokeWidth={1.75} aria-hidden />)}
                      {fmtTemp(weather.tempC)}
                    </span>
                  )}
                  {weather && <span className="h-4 w-px bg-white/10" aria-hidden />}
                  {live ? (
                    <span className="flex items-center gap-1.5 text-[13px] font-medium text-slate-300" title="Жолооч нарын мэдээлэл шууд шинэчлэгдэж байна">
                      <span className="h-1.5 w-1.5 rounded-full bg-hot" aria-hidden />
                      Шууд
                    </span>
                  ) : (
                    <button
                      type="button"
                      aria-label="Демо дата — шалтгааныг харах"
                      onClick={() => setToast(`Шууд өгөгдөлд холбогдоогүй тул жишээ өгөгдөл харуулж байна.\n[${getLiveError() ?? 'шалтгаан тодорхойгүй'}]`)}
                      className="hit-44 flex h-8 items-center gap-1.5 text-[13px] font-medium text-slate-300"
                    >
                      <span className="h-1.5 w-1.5 rounded-full bg-taxi" aria-hidden />
                      Демо
                    </button>
                  )}
                </span>
              </header>
              <div
                ref={chipRowRef}
                className="no-scrollbar scroll-fade-x pointer-events-auto mt-2 flex gap-1.5 overflow-x-auto py-1 pl-3 pr-8"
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
                        track('filter_click', f.key);
                        setFilter(f.key);
                        setSelectedId(null);
                        setSelectedPickupId(null);
                        setSelectedVenueId(null);
                        setSelectedSpotId(null);
                        setSelectedUtilityId(null);
                        if (f.key === 'utility') {
                          const pts = driverSpotsForFilter(driverSpots, 'utility', utilSub).map((u) => [u.lat, u.lng] as [number, number]);
                          if (pts.length > 1) mapRef.current?.fitBounds(pts, { paddingTopLeft: [30, 150], paddingBottomRight: [64, 130], maxZoom: 15 });
                        }
                        // «Буудал»: зөвхөн хотын зангилаанууд (нисэх буудал 30 км өмнө — тусдаа chip-ээр очно).
                        if (f.key === 'hub') {
                          const city: [number, number][] = [
                            ...hubPins.filter((h) => h.hub.id !== 'airport').map((h) => [h.hub.lat, h.hub.lng] as [number, number]),
                            ...zonePins.filter((z) => z.zone.category === 'transit_hub').map((z) => [z.lat, z.lng] as [number, number]),
                          ];
                          if (city.length > 1) mapRef.current?.fitBounds(city, { paddingTopLeft: [30, 150], paddingBottomRight: [64, 130] });
                        }
                      }}
                      className={pillCls(active)}
                    >
                      {f.label}
                    </button>
                  );
                })}
              </div>
              {filter === 'utility' && (
                <div className="no-scrollbar scroll-fade-x pointer-events-auto flex gap-1.5 overflow-x-auto py-1 pl-3 pr-8" role="tablist" aria-label="Үйлчилгээний төрөл">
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
                        className={pillCls(active)}
                      >
                        {UTIL_SUB_LABEL[c]}
                      </button>
                    );
                  })}
                </div>
              )}
              {filter === 'hub' && airport && (
                <div className="flex py-1 pl-3">
                  <button
                    type="button"
                    onClick={() => {
                      if (hubPins.some((h) => h.id === 'hub:airport')) {
                        selectSpot('hub:airport');
                        focusOn(airport.lat, airport.lng, 13);
                      } else mapRef.current?.flyTo([airport.lat, airport.lng], 13);
                    }}
                    className={`pointer-events-auto flex items-center gap-1.5 tabular-nums ${pillCls(false)}`}
                  >
                    <Plane size={14} strokeWidth={1.75} aria-hidden />
                    Нисэх (30 км)
                  </button>
                </div>
              )}
                </>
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
                  onNavigate={() => navigateTo(selectedUtility.id, selectedUtility.lat, selectedUtility.lng)}
                  onClose={() => setSelectedUtilityId(null)}
                />
              </div>
            ) : selectedSpot ? (
              <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20">
                <SpotSheet
                  key={selectedSpot.id}
                  spot={selectedSpot}
                  gps={userPos}
                  heading={intentTargetFor(selectedSpot.id) ? headingFor(intentCounts, selectedSpot.id) : null}
                  confirmation={confirmationText(reportSummary.targets.get(intentTargetFor(selectedSpot.id) ?? ''))}
                  headingStale={intentsStale}
                  onNavigate={() => navigateTo(selectedSpot.id, selectedSpot.lat, selectedSpot.lng)}
                  onClose={() => setSelectedSpotId(null)}
                />
              </div>
            ) : selectedVenue ? (
              <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20">
                <VenueSheet
                  key={selectedVenue.id}
                  venue={selectedVenue}
                  now={now}
                  gps={userPos}
                  heading={headingFor(intentCounts, selectedVenue.id)}
                  confirmation={confirmationText(reportSummary.targets.get(selectedVenue.id))}
                  headingStale={intentsStale}
                  onNavigate={() => navigateTo(selectedVenue.id, selectedVenue.lat, selectedVenue.lng)}
                  onClose={() => setSelectedVenueId(null)}
                />
              </div>
            ) : selectedPickup ? (
              <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20">
                <section role="dialog" aria-label="Хүргэлтийн дуудлага" className={sheetCls}>
                  <SheetGrabber />
                  <div className="mb-3 flex items-start justify-between gap-3">
                    <h2 className="text-lg font-bold leading-snug text-white">Хүргэлтийн дуудлага</h2>
                    <SheetClose onClose={() => setSelectedPickupId(null)} />
                  </div>
                  <PickupCard pickup={selectedPickup} now={now} />
                </section>
              </div>
            ) : selected ? (
              <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20">
                <PinSheet
                  pin={selected}
                  now={now}
                  gps={userPos}
                  onClose={() => setSelectedId(null)}
                  onNavigate={() => navigateTo(selected.id, selected.lat, selected.lng)}
                />
              </div>
            ) : (
              <div className="pointer-events-none absolute inset-x-3 bottom-3 z-10 flex flex-col gap-2.5">
                <div className="flex items-end justify-between">
                  <a
                    href="https://www.openstreetmap.org/copyright"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="pointer-events-auto rounded bg-ink/70 px-1.5 py-0.5 text-[9px] leading-none text-slate-400"
                  >
                    © OpenStreetMap
                  </a>
                  {/* Баруун ирмэгийн удирдлага — эрхий хуруунд ойр, доод самбарын яг дээр. */}
                  <div className="flex flex-col items-center gap-2.5">
                    {heatAllowed && (
                      <button
                        type="button"
                        onClick={toggleHeat}
                        aria-pressed={heatOn}
                        aria-label="Нягтаршлын тойм"
                        title="Цаг, гарагаар тооцсон ерөнхий чиг — амьд эрэлт биш"
                        className={`${mapBtnCls} ${heatOn ? '!border-taxi/60 !text-taxi' : ''}`}
                      >
                        <Layers size={20} strokeWidth={1.75} aria-hidden />
                      </button>
                    )}
                    <button type="button" onClick={locateMe} aria-label="Миний байршил" className={mapBtnCls}>
                      <Crosshair size={20} strokeWidth={1.75} className={locating ? 'animate-pulse text-white' : ''} aria-hidden />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        track('report_open', filter === 'utility' ? '24h_spot' : 'signal');
                        if (filter === 'utility') setAddSpotOpen(true);
                        else setReportOpen(true);
                      }}
                      aria-label={filter === 'utility' ? '24ц цэг нэмэх' : 'Мэдээлэл оруулах'}
                      className="pointer-events-auto grid h-12 w-12 place-items-center rounded-full bg-taxi text-ink shadow-[0_2px_8px_rgba(0,0,0,0.5)] active:brightness-90"
                    >
                      <Plus size={24} strokeWidth={2.25} aria-hidden />
                    </button>
                  </div>
                </div>
                {nav ? (
                  <RouteBar
                    name={nav.name}
                    route={route}
                    progress={progress}
                    noGps={navNoGps}
                    following={following}
                    onShow={() => {
                      setFollowing(false);
                      fitRoute(progress?.ahead ?? route?.path ?? [[nav.lat, nav.lng]]);
                    }}
                    onRecenter={() => {
                      followZoomedRef.current = false;
                      setFollowing(true);
                    }}
                    onStop={stopNav}
                    externalUrl={directionsUrl(nav.lat, nav.lng)}
                  />
                ) : (
                  <>
                {filter !== 'utility' && (
                  <TopPicksCard
                    picks={topPicks}
                    hasGps={userPos !== null}
                    onOpen={openTopPick}
                    onGo={(p) => navigateTo(p.candidate.id, p.candidate.lat, p.candidate.lng, p.candidate.flightNo ?? null)}
                  />
                )}
                <DriverDock
                  pick={filter === 'utility' ? null : (topPicks[0] ?? null)}
                  calmTitle={filter === 'utility' ? '24ц үйлчилгээний цэгүүд' : insight.title}
                  heatCaption={heatCaption}
                  onOpen={() => topPicks[0] && openTopPick(topPicks[0])}
                  onGo={() => topPicks[0] && navigateTo(topPicks[0].candidate.id, topPicks[0].candidate.lat, topPicks[0].candidate.lng, topPicks[0].candidate.flightNo ?? null)}
                  onCalm={() => setToast(filter === 'utility' ? 'Дугуй засвар, хоол / кофе — 24 цаг ажилладаг цэгүүд. Шинэ цэгийг + товчоор нэмнэ.' : `${insight.title}\n${insight.text}`)}
                />
                  </>
                )}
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

        {/* «Хүн байна уу?» — нээлттэй картын (z-20) дээр, шүүлтүүрийн мөрийн яг доор; газрын зургийг хаахгүй. */}
        {tab === 'map' && crowdPrompt && (
          <div className="pt-safe pointer-events-none absolute inset-x-0 top-0 z-30">
            <div className="mt-[104px]">
              <CrowdPrompt prompt={crowdPrompt} onAnswer={answerCrowd} onDismiss={dismissCrowdPrompt} />
            </div>
          </div>
        )}

        {toast && (
          <div
            role="status"
            key={toast}
            className="toast-in glass pointer-events-none pt-safe absolute inset-x-3 top-2 z-30 whitespace-pre-line break-words rounded-2xl px-4 py-3 text-center text-sm font-semibold text-white"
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
      {showWelcome && !askConsent && (
        <Welcome
          platform={detectPlatform(navigator.userAgent, navigator.platform ?? '', navigator.maxTouchPoints ?? 0)}
          installed={window.matchMedia?.('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true}
          termsUpdated={acceptedTerms !== null}
          onStart={closeWelcome}
        />
      )}
      {askConsent && (
        <BetaConsent
          onAccept={() => {
            setConsent('accepted');
            setAskConsent(false);
          }}
          onDecline={() => {
            setConsent('minimal');
            setAskConsent(false);
          }}
        />
      )}
      {addSpotOpen && <AddSpotModal hasGps={userPos !== null} onClose={() => setAddSpotOpen(false)} onSubmit={handleAddSpot} />}
    </div>
  );
}
