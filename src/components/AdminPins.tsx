import { useCallback, useEffect, useMemo, useState } from 'react';
import L from 'leaflet';
import { AttributionControl, MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import {
  PIN_OVERRIDE_CATEGORIES,
  PIN_OVERRIDE_CATEGORY_LABEL,
  buildPinDirectory,
  fmtLatLng,
  googleMapsUrl,
  inOverrideBounds,
  overrideMap,
  parseLatLng,
  searchPinDirectory,
  type PinDirectoryEntry,
  type PinOverride,
  type PinOverrideCategory,
} from '../../shared/pinOverrides';
import { rowToSpot, type DriverSpot } from '../../shared/driverSpots';
import { distanceMeters } from '../../shared/venues';
import { iconSvg, type IconName } from '../lib/iconPaths';
import { UB_CENTER } from '../lib/util';
import { adminListDriverSpots } from '../services/social';
import { getDriverSpots } from '../services/driverSpots';
import { deletePinOverride, getPinOverrides, savePinOverride } from '../services/pinOverrides';
import { Check, ChevronUp, Copy, ExternalLink, Icon, MapPin, Move, Save, Search, Undo } from './Icons';
import { Notice } from './ui';

const CATEGORY_ICON: Record<PinOverrideCategory, IconName> = { venue: 'music', hub: 'bus', zone: 'flame', spot: 'wrench' };

const dotIcons = new Map<string, L.DivIcon>();
function dotIcon(overridden: boolean): L.DivIcon {
  const key = String(overridden);
  let icon = dotIcons.get(key);
  if (!icon) {
    icon = L.divIcon({ className: '', html: `<div class="ubz-edit-dot${overridden ? ' ubz-edit-dot-on' : ''}"></div>`, iconSize: [14, 14], iconAnchor: [7, 7] });
    dotIcons.set(key, icon);
  }
  return icon;
}

function targetIcon(category: PinOverrideCategory, dragging: boolean): L.DivIcon {
  return L.divIcon({
    className: '',
    html: `<div class="ubz-m ubz-sel${dragging ? ' ubz-m-drag' : ''}" style="--c:${dragging ? '#F59E0B' : '#F4F5F7'}">${iconSvg(CATEGORY_ICON[category])}</div>`,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
  });
}

const ghostIcon = L.divIcon({ className: '', html: '<div class="ubz-edit-ghost"></div>', iconSize: [18, 18], iconAnchor: [9, 9] });

/** Сонгосон цэг рүү газрын зургийг аваачна; чирэх горимд газрын зураг дээр товшиход цэг тийш үсэрнэ. */
function MapControl({ focus, onPick }: { focus: { lat: number; lng: number; key: string } | null; onPick: ((lat: number, lng: number) => void) | null }) {
  const map = useMap();
  useEffect(() => {
    if (focus) {
      // Цэг засварын самбарт дарагдахгүй: утсан дээр самбар доод талыг, компьютер дээр баруун доод буланг эзэлдэг.
      const zoom = Math.max(map.getZoom(), 17);
      const size = map.getSize();
      const shift: [number, number] = [size.x >= 700 ? 160 : 0, size.y * 0.24];
      map.flyTo(map.unproject(map.project([focus.lat, focus.lng], zoom).add(shift), zoom), zoom, { duration: 0.6 });
    }
    // Зөвхөн сонголт солигдоход / координат буулгахад төвлөрнө (чирэх бүрд биш).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.key, map]);
  useMapEvents({ click: (e) => onPick?.(e.latlng.lat, e.latlng.lng) });
  return null;
}

/**
 * /admin → «Байршил»: бүх ангиллын цэгийн лавлах + газрын зураг. Цэгийг чирж (эсвэл координат буулгаж)
 * зөв орц, зогсоол дээр тавиад хадгалахад Радар тэр байршлыг кодын координатын оронд харуулна.
 */
export function AdminPins({ pin }: { pin: string }) {
  const [overrides, setOverrides] = useState<PinOverride[]>([]);
  const [spots, setSpots] = useState<DriverSpot[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<PinOverrideCategory | 'all'>('all');
  const [listOpen, setListOpen] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dragOn, setDragOn] = useState(false);
  const [draft, setDraft] = useState<{ lat: number; lng: number } | null>(null);
  const [focusKey, setFocusKey] = useState(0);
  const [paste, setPaste] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const [nextOverrides, nextSpots] = await Promise.all([
      getPinOverrides(),
      // Админ жагсаалт (нуусан цэг ч орно); хүрэхгүй бол нийтийн жагсаалт.
      adminListDriverSpots(pin)
        .then((rows) => rows.map(rowToSpot).filter((s): s is DriverSpot => s !== null))
        .catch(() => getDriverSpots()),
    ]);
    setOverrides(nextOverrides);
    setSpots(nextSpots);
    setLoading(false);
  }, [pin]);

  useEffect(() => {
    void load();
  }, [load]);

  const directory = useMemo(() => buildPinDirectory(spots, overrideMap(overrides)), [spots, overrides]);
  const shown = useMemo(() => searchPinDirectory(directory, query, category), [directory, query, category]);
  const selected = directory.find((e) => e.targetId === selectedId) ?? null;
  const position = selected ? (draft ?? { lat: selected.lat, lng: selected.lng }) : null;
  const movedM = selected && draft ? Math.round(distanceMeters(draft, { lat: selected.lat, lng: selected.lng })) : 0;

  function select(entry: PinDirectoryEntry) {
    setSelectedId(entry.targetId);
    setDraft(null);
    setDragOn(false);
    setPaste('');
    setMessage(null);
    setFocusKey((k) => k + 1);
    // Утсан дээр жагсаалт газрын зургийг дарахгүй.
    if (window.matchMedia('(max-width: 767px)').matches) setListOpen(false);
  }

  const place = useCallback((lat: number, lng: number) => {
    if (!inOverrideBounds(lat, lng)) {
      setMessage({ tone: 'error', text: 'Байршил Улаанбаатарын хүрээнээс гадуур байна.' });
      return;
    }
    setDraft({ lat, lng });
    setMessage(null);
  }, []);

  function snapToPaste() {
    const p = parseLatLng(paste);
    if (!p) {
      setMessage({ tone: 'error', text: 'Координат уншигдсангүй. Жишээ: 47.9184, 106.9177 (эсвэл Google Maps-ийн холбоос).' });
      return;
    }
    place(p.lat, p.lng);
    setDragOn(true);
    setFocusKey((k) => k + 1);
  }

  async function save() {
    if (!selected || !draft || busy) return;
    setBusy(true);
    try {
      const saved = await savePinOverride(pin, { targetId: selected.targetId, category: selected.category, name: selected.name, lat: draft.lat, lng: draft.lng });
      setOverrides((list) => [...list.filter((o) => o.targetId !== saved.targetId), saved]);
      setDraft(null);
      setDragOn(false);
      setMessage({ tone: 'ok', text: `Хадгаллаа: ${fmtLatLng(saved.lat, saved.lng)}. Радар дээр шинэ байршлаар харагдана.` });
    } catch (err) {
      setMessage({ tone: 'error', text: err instanceof Error ? err.message : 'Хадгалж чадсангүй.' });
    }
    setBusy(false);
  }

  async function reset() {
    if (!selected || busy) return;
    setBusy(true);
    try {
      await deletePinOverride(pin, selected.targetId);
      setOverrides((list) => list.filter((o) => o.targetId !== selected.targetId));
      setDraft(null);
      setDragOn(false);
      setFocusKey((k) => k + 1);
      setMessage({ tone: 'ok', text: 'Анхны байршилд буцаалаа.' });
    } catch (err) {
      setMessage({ tone: 'error', text: err instanceof Error ? err.message : 'Буцааж чадсангүй.' });
    }
    setBusy(false);
  }

  async function copyCoords() {
    if (!position) return;
    try {
      await navigator.clipboard.writeText(fmtLatLng(position.lat, position.lng));
      setMessage({ tone: 'ok', text: 'Координат хуулагдлаа.' });
    } catch {
      setMessage({ tone: 'error', text: 'Хуулж чадсангүй — координатыг гараар сонгож хуулна уу.' });
    }
  }

  // Дүрс тогтвортой байх ёстой: чирэх үед шинэ divIcon өгвөл Leaflet цэгийн DOM-ыг сольж, чирэлт тасарна.
  const selectedCategory = selected?.category ?? null;
  const selectedIcon = useMemo(() => (selectedCategory ? targetIcon(selectedCategory, dragOn) : null), [selectedCategory, dragOn]);
  const overriddenCount = directory.filter((e) => e.overridden).length;
  const focus = position ? { ...position, key: `${selectedId}:${focusKey}` } : null;

  return (
    <div className="grid gap-3 md:grid-cols-[320px_minmax(0,1fr)]">
      {/* Лавлах */}
      <section className="min-w-0 rounded-2xl border border-white/[0.08] bg-card" aria-label="Цэгийн лавлах">
        <button
          type="button"
          onClick={() => setListOpen((o) => !o)}
          aria-expanded={listOpen}
          className="flex min-h-12 w-full items-center gap-2 px-4 text-left text-[15px] font-bold text-white md:pointer-events-none"
        >
          <MapPin size={18} className="text-slate-400" />
          <span className="flex-1 tabular-nums">
            Бүх цэг ({directory.length}) <span className="font-medium text-slate-400">· зассан {overriddenCount}</span>
          </span>
          <ChevronUp size={18} className={`text-slate-400 transition-transform md:hidden ${listOpen ? '' : 'rotate-180'}`} />
        </button>
        <div className={`${listOpen ? 'block' : 'hidden'} border-t border-white/[0.08] p-3 md:block`}>
          <label className="relative block">
            <span className="sr-only">Цэг хайх</span>
            <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Нэрээр хайх"
              className="h-11 w-full rounded-xl border border-white/10 bg-ink/60 pl-10 pr-3 text-[15px] text-white placeholder:text-slate-500 focus:border-white/40 focus:outline-none"
            />
          </label>
          <div className="no-scrollbar mt-2 flex gap-1.5 overflow-x-auto" role="tablist" aria-label="Ангилал">
            {(['all', ...PIN_OVERRIDE_CATEGORIES] as const).map((c) => (
              <button
                key={c}
                type="button"
                role="tab"
                aria-selected={category === c}
                onClick={() => setCategory(c)}
                className={`h-8 shrink-0 whitespace-nowrap rounded-full border px-3 text-[13px] font-semibold ${
                  category === c ? 'border-paper bg-paper text-ink' : 'border-white/[0.08] bg-pill text-slate-200'
                }`}
              >
                {c === 'all' ? 'Бүгд' : PIN_OVERRIDE_CATEGORY_LABEL[c]}
              </button>
            ))}
          </div>
          <ul className="mt-2 max-h-[38dvh] divide-y divide-white/[0.06] overflow-y-auto md:max-h-[calc(100dvh-340px)]">
            {loading && <li className="py-3 text-sm text-slate-400">Ачаалж байна…</li>}
            {!loading && shown.length === 0 && <li className="py-3 text-sm text-slate-400">Тохирох цэг алга.</li>}
            {shown.map((e) => {
              const active = e.targetId === selectedId;
              return (
                <li key={e.targetId}>
                  <button
                    type="button"
                    onClick={() => select(e)}
                    aria-current={active ? 'true' : undefined}
                    className={`flex min-h-12 w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left ${active ? 'bg-white/[0.08]' : 'active:bg-white/[0.05]'}`}
                  >
                    <Icon name={CATEGORY_ICON[e.category]} size={16} className={`shrink-0 ${e.overridden ? 'text-taxi' : 'text-slate-500'}`} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-white">{e.name}</span>
                      <span className="block truncate text-xs tabular-nums text-slate-400">
                        {PIN_OVERRIDE_CATEGORY_LABEL[e.category]} · {fmtLatLng(e.lat, e.lng)}
                      </span>
                    </span>
                    {e.overridden && <span className="shrink-0 rounded-md border border-taxi/40 px-1.5 py-0.5 text-[11px] font-semibold text-taxi">Зассан</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      {/* Газрын зураг + засварын самбар */}
      <section className="relative isolate h-[78dvh] min-h-[460px] overflow-hidden rounded-2xl border border-white/[0.08] md:h-[calc(100dvh-170px)]" aria-label="Байршил засах газрын зураг">
        <MapContainer center={UB_CENTER} zoom={13} minZoom={10} zoomControl={false} attributionControl={false} className="ubz-map-light h-full w-full">
          <AttributionControl position="topright" prefix={false} />
          <TileLayer url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" maxZoom={19} attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' />
          <MapControl focus={focus} onPick={selected && dragOn ? place : null} />
          {directory
            .filter((e) => e.targetId !== selectedId)
            .map((e) => (
              <Marker key={e.targetId} position={[e.lat, e.lng]} icon={dotIcon(e.overridden)} title={e.name} eventHandlers={{ click: () => select(e) }} />
            ))}
          {selected && draft && <Marker position={[selected.lat, selected.lng]} icon={ghostIcon} interactive={false} zIndexOffset={900} />}
          {selected && position && selectedIcon && (
            <Marker
              key={`${selected.targetId}:${dragOn}`}
              position={[position.lat, position.lng]}
              icon={selectedIcon}
              draggable={dragOn}
              zIndexOffset={2000}
              title={selected.name}
              eventHandlers={{
                drag: (e) => {
                  const p = (e.target as L.Marker).getLatLng();
                  setDraft({ lat: p.lat, lng: p.lng });
                },
                dragend: (e) => {
                  const p = (e.target as L.Marker).getLatLng();
                  place(p.lat, p.lng);
                },
              }}
            />
          )}
        </MapContainer>

        <div className="glass absolute inset-x-2 bottom-2 z-[1000] rounded-2xl p-3 md:inset-x-auto md:right-3 md:bottom-3 md:w-[360px]">
          {!selected ? (
            <p className="flex items-center gap-2 text-sm text-slate-300">
              <MapPin size={16} className="shrink-0 text-slate-400" />
              Жагсаалтаас эсвэл газрын зураг дээрх цэгээс сонгоно уу.
            </p>
          ) : (
            <div className="space-y-2.5">
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-bold leading-tight text-white">{selected.name}</p>
                  <p className="mt-0.5 text-xs text-slate-400">
                    {PIN_OVERRIDE_CATEGORY_LABEL[selected.category]}
                    {selected.overridden ? ' · гараар зассан' : ' · анхны байршил'}
                    {draft && <span className="font-semibold tabular-nums text-taxi"> · {movedM} м зөөсөн</span>}
                  </p>
                </div>
                <button
                  type="button"
                  aria-pressed={dragOn}
                  onClick={() => {
                    setDragOn((on) => !on);
                    setMessage(null);
                  }}
                  className={`flex h-10 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-[13px] font-semibold ${
                    dragOn ? 'border-taxi bg-taxi text-ink' : 'border-white/10 bg-pill text-slate-100'
                  }`}
                >
                  <Move size={16} />
                  Чирж засах
                </button>
              </div>

              {dragOn && (
                <p role="alert" className="flex items-start gap-2 rounded-xl border border-taxi/40 bg-taxi/10 px-3 py-2 text-[13px] leading-snug text-amber-100">
                  <MapPin size={16} className="mt-0.5 shrink-0 text-taxi" />
                  Газрын зураг дээр чирж зөв орц, зогсоол дээр нь тавиад «Хадгалах» дарна уу.
                </p>
              )}

              <div className="flex items-center gap-2">
                <p className="min-w-0 flex-1 truncate text-base font-bold tabular-nums text-white" aria-live="polite" data-testid="live-coords">
                  {position ? fmtLatLng(position.lat, position.lng) : ''}
                </p>
                <button type="button" onClick={copyCoords} aria-label="Координат хуулах" title="Координат хуулах" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-white/10 bg-pill text-slate-200">
                  <Copy size={16} />
                </button>
                {position && (
                  <a
                    href={googleMapsUrl(position.lat, position.lng)}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Google Maps-аар харах"
                    title="Google Maps-аар харах"
                    className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-white/10 bg-pill text-slate-200"
                  >
                    <ExternalLink size={16} />
                  </a>
                )}
              </div>

              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  snapToPaste();
                }}
              >
                <input
                  value={paste}
                  onChange={(e) => setPaste(e.target.value)}
                  placeholder="47.1234, 106.1234 эсвэл Google Maps холбоос"
                  aria-label="Координат буулгах"
                  className="h-10 min-w-0 flex-1 rounded-xl border border-white/10 bg-ink/60 px-3 text-sm tabular-nums text-white placeholder:text-slate-500 focus:border-white/40 focus:outline-none"
                />
                <button type="submit" disabled={paste.trim() === ''} className="h-10 shrink-0 rounded-xl border border-white/10 bg-pill px-3 text-[13px] font-semibold text-slate-100 disabled:opacity-40">
                  Байрлуулах
                </button>
              </form>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={save}
                  disabled={!draft || busy}
                  className="flex h-12 min-w-0 flex-1 items-center justify-center gap-2 rounded-xl bg-paper px-3 text-[15px] font-bold text-ink disabled:opacity-40"
                >
                  <Save size={18} />
                  {busy ? 'Хадгалж байна…' : 'Шинэ байршил хадгалах'}
                </button>
                {(selected.overridden || draft) && (
                  <button
                    type="button"
                    onClick={draft ? () => setDraft(null) : reset}
                    disabled={busy}
                    aria-label={draft ? 'Чирснийг болих' : 'Анхны байршилд буцаах'}
                    title={draft ? 'Чирснийг болих' : 'Анхны байршилд буцаах'}
                    className="grid h-12 w-12 shrink-0 place-items-center rounded-xl border border-white/10 bg-pill text-slate-200 disabled:opacity-40"
                  >
                    <Undo size={18} />
                  </button>
                )}
              </div>

              {message && (
                <p role="status" className={`flex items-start gap-2 text-[13px] font-semibold leading-snug ${message.tone === 'ok' ? 'text-hot' : 'text-alert'}`}>
                  {message.tone === 'ok' && <Check size={16} className="mt-0.5 shrink-0" />}
                  {message.text}
                </p>
              )}
            </div>
          )}
        </div>
      </section>

      {!loading && directory.length === 0 && <Notice tone="warn">Цэгийн лавлах хоосон байна.</Notice>}
    </div>
  );
}
