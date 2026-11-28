import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type L from 'leaflet';
import { LocateFixed, Plus, X } from 'lucide-react';
import type { FilterKey, NewReport, Pin, TabKey, UBEvent } from './types';
import {
  ReportCooldownError,
  addReport,
  confirmPin,
  getEvents,
  getLiveError,
  getPins,
  isLive,
  reportCooldownLeft,
  subscribePins,
} from './services/dataService';
import { FILTERS, UB_CENTER, demandInsight, getPosition, useNow } from './lib/util';
import { Brand } from './components/Brand';
import { BottomNav } from './components/BottomNav';
import { MapView } from './components/MapView';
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
  const { toast, notify: setToast, pickups } = useSocial();
  const [selectedPickupId, setSelectedPickupId] = useState<string | null>(null);
  const [events, setEvents] = useState<UBEvent[]>([]);
  const [selectedVenueId, setSelectedVenueId] = useState<string | null>(null);
  const mapRef = useRef<L.Map | null>(null);

  const [live, setLive] = useState(false);

  const reload = useCallback(async () => {
    const [nextPins, nextEvents] = await Promise.all([getPins(), getEvents()]);
    setPins(nextPins);
    setEvents(nextEvents);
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

  const onMapReady = useCallback((map: L.Map | null) => {
    mapRef.current = map;
  }, []);

  const visiblePins = useMemo(
    () => (filter === 'all' ? pins : pins.filter((p) => p.category === filter)),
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
  const venuePins = useMemo(
    () =>
      buildVenuePins(
        events.map((e) => ({ id: e.id, title: e.name, venue: e.venue, lat: e.lat, lng: e.lng, startsAt: e.startsAt, endsAt: e.endsAt, crowd: e.crowd })),
        now,
      ),
    [events, now],
  );
  const venueMode = filter === 'event' ? 'full' : filter === 'all' ? 'subtle' : 'hidden';
  const selectedVenue = venuePins.find((v) => v.id === selectedVenueId) ?? null;

  function selectVenue(id: string) {
    setSelectedId(null);
    setSelectedPickupId(null);
    setSelectedVenueId(id);
    const v = venuePins.find((x) => x.id === id);
    if (v) mapRef.current?.panTo([v.lat, v.lng]);
  }
  const insight = demandInsight(new Date(now));

  function selectPickup(id: string) {
    setSelectedId(null);
    setSelectedVenueId(null);
    setSelectedPickupId(id);
    const p = pickups.find((x) => x.id === id);
    if (p) mapRef.current?.panTo([p.pickup_lat, p.pickup_lng]);
  }

  function selectPin(id: string) {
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
      mapRef.current?.flyTo(pos, 15);
    } else {
      setUserPos(null);
      mapRef.current?.flyTo(UB_CENTER, 14);
      setToast('Байршил тогтоож чадсангүй — Сүхбаатарын талбайг харууллаа');
    }
  }

  const cooldownToast = (seconds: number) =>
    setToast(`Дараагийн мэдээллээ ${seconds} секундын дараа оруулна уу.`);

  function openReport() {
    const wait = reportCooldownLeft();
    if (wait > 0) cooldownToast(wait);
    else setReportOpen(true);
  }

  async function handleReport(report: NewReport) {
    try {
      const pin = await addReport(report);
      await reload();
      setReportOpen(false);
      setFilter('all');
      setSelectedId(pin.id);
      mapRef.current?.flyTo([pin.lat, pin.lng], 15);
      setToast('Мэдээлэл нэмэгдлээ. Баярлалаа!');
    } catch (err) {
      setReportOpen(false);
      if (err instanceof ReportCooldownError) cooldownToast(err.secondsLeft);
      else setToast('Илгээж чадсангүй. Сүлжээгээ шалгаад дахин оролдоно уу.');
    }
  }

  function showEventOnMap(event: UBEvent) {
    // Эвентийн газрын цэгийг сонгоно (эвент бүр тусдаа цэг биш, газраараа бүлэглэгдсэн).
    const venue = venuePins.find((v) => v.events.some((e) => e.id === event.id));
    setTab('map');
    setFilter('event');
    setSelectedPickupId(null);
    setSelectedId(null);
    setSelectedVenueId(venue?.id ?? null);
    mapRef.current?.flyTo(venue ? [venue.lat, venue.lng] : [event.lat, event.lng], 15);
  }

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
            venues={venuePins}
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
                  onDemoClick={() =>
                    setToast(`Шууд өгөгдөлд холбогдоогүй тул жишээ өгөгдөл харуулж байна.\n[${getLiveError() ?? 'шалтгаан тодорхойгүй'}]`)
                  }
                />
              </header>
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
              <div
                className="no-scrollbar pointer-events-auto mt-2 flex gap-2 overflow-x-auto px-4"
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
                      }}
                      className={`h-12 shrink-0 whitespace-nowrap rounded-full border px-4 text-sm font-bold ${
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
            </div>

            {selectedVenue ? (
              <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20">
                <VenueSheet
                  key={selectedVenue.id}
                  venue={selectedVenue}
                  now={now}
                  onClose={() => setSelectedVenueId(null)}
                  onConfirmed={() => setToast('Баярлалаа! Баталгаажууллаа 👍')}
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
                <button
                  type="button"
                  onClick={locateMe}
                  aria-label="Миний байршил"
                  className="pointer-events-auto grid h-14 w-14 place-items-center rounded-full border border-line bg-card text-white shadow-lg active:bg-ink"
                >
                  <LocateFixed size={24} className={locating ? 'animate-pulse text-taxi' : ''} />
                </button>
                <button
                  type="button"
                  onClick={openReport}
                  className="pointer-events-auto flex h-16 items-center gap-2 rounded-full bg-taxi pl-4 pr-5 text-base font-extrabold text-ink shadow-[0_6px_24px_rgba(245,158,11,0.45)] active:brightness-90"
                >
                  <Plus size={26} strokeWidth={3} aria-hidden />
                  Мэдээлэл оруулах
                </button>
              </div>
            )}
          </>
        )}

        {tab !== 'map' && (
          <div className="absolute inset-0 z-10 overflow-y-auto overscroll-contain bg-ink">
            {tab === 'pickup' && <PickupTab onGoTab={setTab} />}
            {tab === 'chat' && <ChatTab onGoTab={setTab} />}
            {tab === 'schedule' && <ScheduleTab onShowOnMap={showEventOnMap} />}
            {tab === 'shift' && <ShiftTab />}
          </div>
        )}

        {toast && (
          <div
            role="status"
            className="pointer-events-none pt-safe absolute inset-x-4 top-3 z-30 whitespace-pre-line break-words rounded-2xl border border-line bg-slate-900 px-4 py-3 text-center text-sm font-semibold text-white shadow-xl"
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
          getMapCenter={getMapCenter}
          onClose={() => setReportOpen(false)}
          onSubmit={handleReport}
        />
      )}
    </div>
  );
}
