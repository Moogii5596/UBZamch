import { useMemo, useState } from 'react';
import L from 'leaflet';
import { MapContainer, Marker, Popup, TileLayer } from 'react-leaflet';
import { zoneHeatPoints, type ZoneHeatPoint } from '../../shared/ubZones';
import type { OnlineZone, ZoneHistoryRow } from '../../shared/zoneHistory';
import { fmtHour } from '../../shared/zoneHistory';
import { CanvasHeatLayer } from './CanvasHeatLayer';

type Mode = 'history' | 'online';

const badgeCache = new Map<string, L.DivIcon>();

/** Бүсийн тоотой дугуй тэмдэг — их жолоочтой бүс арай том. */
function badgeIcon(count: number, weight: number): L.DivIcon {
  const size = weight >= 0.75 ? 34 : weight >= 0.45 ? 30 : 26;
  const text = count > 999 ? '999+' : String(count);
  const key = `${size}|${text}`;
  let icon = badgeCache.get(key);
  if (!icon) {
    icon = L.divIcon({
      className: '',
      html: `<div class="ubz-zone-badge" style="width:${size}px;height:${size}px">${text}</div>`,
      iconSize: [size, size],
      iconAnchor: [size / 2, size / 2],
    });
    badgeCache.set(key, icon);
  }
  return icon;
}

const pill = (active: boolean) =>
  `h-9 shrink-0 whitespace-nowrap rounded-full border px-2.5 text-xs font-bold ${active ? 'border-taxi bg-taxi text-ink' : 'border-line bg-ink/50 text-slate-200 active:bg-ink'}`;

interface Props {
  /** Одоогийн шүүлтүүрээр (хугацаа, цагийн үе, зөвхөн нэвтэрсэн) ирсэн түүхэн бүсүүд. */
  zones: ZoneHistoryRow[];
  onlineByZone: OnlineZone[];
}

/**
 * Бүсийн дулааны зураг: 15 бүсийн ТӨВ дээр толбо + тоотой тэмдэг (хэн нэгний бодит байршил биш).
 * «Түүхэн тархалт» нь дээрх шүүлтүүртэй автоматаар синк; «Одоо онлайн» нь сүүлийн 3 минут.
 */
export function AdminZoneMap({ zones, onlineByZone }: Props) {
  const [mode, setMode] = useState<Mode>('history');
  const byId = useMemo(() => new Map(zones.map((z) => [z.zone_id, z])), [zones]);
  const points = useMemo<ZoneHeatPoint[]>(
    () => zoneHeatPoints(mode === 'history' ? zones.map((z) => ({ zone_id: z.zone_id, count: z.unique_devices })) : onlineByZone),
    [mode, zones, onlineByZone],
  );

  return (
    <div className="overflow-hidden rounded-2xl bg-card">
      <div className="flex items-center justify-between gap-2 px-3 py-2">
        <h4 className="min-w-0 truncate text-xs font-semibold uppercase tracking-wide text-slate-400">Зураг</h4>
        <div className="flex gap-1.5" role="tablist" aria-label="Зургийн горим">
          <button type="button" role="tab" aria-selected={mode === 'history'} className={pill(mode === 'history')} onClick={() => setMode('history')}>
            Түүхэн тархалт
          </button>
          <button type="button" role="tab" aria-selected={mode === 'online'} className={pill(mode === 'online')} onClick={() => setMode('online')}>
            Одоо онлайн
          </button>
        </div>
      </div>
      <div className="relative h-[260px]">
        <MapContainer center={[47.912, 106.905]} zoom={11} minZoom={9} maxZoom={15} zoomControl={false} attributionControl className="h-full w-full">
          <TileLayer
            url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
            maxZoom={19}
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          />
          {points.length > 0 && <CanvasHeatLayer points={points} opacity={0.52} minRadiusPx={34} />}
          {points.map((p) => {
            const row = byId.get(p.zoneId);
            return (
              <Marker key={`${mode}:${p.zoneId}`} position={[p.lat, p.lng]} icon={badgeIcon(p.count, p.weight)} title={p.label}>
                <Popup>
                  <strong>{p.label}</strong>
                  <br />
                  {mode === 'online' ? (
                    <>Одоо онлайн: {p.count}</>
                  ) : row ? (
                    <>
                      Жолооч: {row.unique_devices} (нэвтэрсэн {row.logged_in_devices} · зочин {row.guest_devices})
                      <br />
                      Ping: {row.total_pings}
                      {row.peak_hour !== null && (
                        <>
                          <br />
                          Оргил: {fmtHour(row.peak_hour)}
                        </>
                      )}
                    </>
                  ) : (
                    <>Жолооч: {p.count}</>
                  )}
                </Popup>
              </Marker>
            );
          })}
        </MapContainer>
        {points.length === 0 && (
          <div className="pointer-events-none absolute inset-0 z-[500] grid place-items-center bg-ink/55 px-6 text-center">
            <p className="rounded-xl bg-ink/90 px-3 py-2 text-sm font-semibold text-slate-200">
              {mode === 'history' ? 'Сонгосон хугацаанд байршлын дата байхгүй байна' : 'Одоогоор GPS-тэй онлайн хэрэглэгч алга'}
            </p>
          </div>
        )}
      </div>
      <p className="px-3 py-2 text-[11px] text-slate-500">Тэмдэг нь бүсийн төв дээр байрлана — хэн нэгний яг байршил биш.</p>
    </div>
  );
}
