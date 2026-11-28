import { useEffect, useRef } from 'react';
import L from 'leaflet';
import { useMap } from 'react-leaflet';
import { thermalColor } from '../../shared/ubHeatmap';

export interface HeatLayerPoint {
  lat: number;
  lng: number;
  /** 0..1 */
  weight: number;
  /** Толбоны радиус метрээр (анхдагч 700 м). */
  radiusM?: number;
}

interface Props {
  points: HeatLayerPoint[];
  /** Давхаргын нийт тунгалаг байдал — цэг, гудамжны нэр дээр нь тод үлдэхийн тулд намуухан. */
  opacity?: number;
  /** Дэлгэц дээрх хамгийн бага радиус, px. */
  minRadiusPx?: number;
}

/** Эрчим (alpha 0..255) → өнгө, урьдчилан тооцсон хүснэгт. */
const PALETTE: Uint8ClampedArray = (() => {
  const table = new Uint8ClampedArray(256 * 4);
  for (let a = 0; a < 256; a++) {
    const t = a / 255;
    const [r, g, b] = thermalColor(t);
    table[a * 4] = r;
    table[a * 4 + 1] = g;
    table[a * 4 + 2] = b;
    // Захаараа зөөлөн уусна, давхцал ихтэй хэсэгт л бүрэн өнгөтэй.
    table[a * 4 + 3] = Math.round(255 * Math.min(1, t * 1.35));
  }
  return table;
})();

/**
 * Leaflet-ийн overlayPane дээрх HTML5 Canvas дулааны давхарга (гадны plugin-гүй).
 * Цэг бүрийг радиал градиентаар «эрчим» болгон зурж, дараа нь палитраар будна.
 * pointer-events: none — цэг дарах, газрын зураг чирэхэд хэзээ ч саад болохгүй.
 * moveend / zoomend / resize дээр дахин зурна; zoom хөдөлгөөний үед түр нуугдана.
 */
export function CanvasHeatLayer({ points, opacity = 0.48, minRadiusPx = 22 }: Props) {
  const map = useMap();
  const latest = useRef({ points, minRadiusPx });
  latest.current = { points, minRadiusPx };
  const redrawRef = useRef<() => void>(() => {});

  useEffect(() => {
    const pane = map.getPanes().overlayPane;
    const canvas = L.DomUtil.create('canvas', 'ubz-heat leaflet-zoom-hide') as HTMLCanvasElement;
    canvas.style.position = 'absolute';
    canvas.style.pointerEvents = 'none';
    // SVG цагираг, тэмдэглэгээний доор байхаар pane-ийн эхэнд.
    pane.insertBefore(canvas, pane.firstChild);

    let frame = 0;
    const draw = () => {
      frame = 0;
      const size = map.getSize();
      // Том дэлгэцэн дээр пикселийн тоог хязгаарлана (будалт пиксел бүрээр явдаг).
      const scale = Math.min(1, 900 / Math.max(size.x, size.y));
      const w = Math.max(1, Math.round(size.x * scale));
      const h = Math.max(1, Math.round(size.y * scale));
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
      canvas.style.width = `${size.x}px`;
      canvas.style.height = `${size.y}px`;
      L.DomUtil.setPosition(canvas, map.containerPointToLayerPoint([0, 0]));

      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      ctx.clearRect(0, 0, w, h);
      const { points: pts, minRadiusPx: minR } = latest.current;
      if (pts.length === 0) return;

      const zoom = map.getZoom();
      let drawn = 0;
      for (const p of pts) {
        if (!(p.weight > 0)) continue;
        // Метр → пиксел (Web Mercator, тухайн өргөрөгт).
        const metersPerPx = (40075016.686 * Math.cos((p.lat * Math.PI) / 180)) / 2 ** (zoom + 8);
        const r = Math.max(minR, (p.radiusM ?? 700) / metersPerPx) * scale;
        const c = map.latLngToContainerPoint([p.lat, p.lng]);
        const x = c.x * scale;
        const y = c.y * scale;
        if (x < -r || y < -r || x > w + r || y > h + r) continue;
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        const a = Math.min(1, p.weight) * 0.6;
        g.addColorStop(0, `rgba(0,0,0,${a})`);
        g.addColorStop(0.55, `rgba(0,0,0,${a * 0.45})`);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
        drawn++;
      }
      if (drawn === 0) return;

      const image = ctx.getImageData(0, 0, w, h);
      const data = image.data;
      for (let i = 3; i < data.length; i += 4) {
        const a = data[i];
        if (a === 0) continue;
        const k = a * 4;
        data[i - 3] = PALETTE[k];
        data[i - 2] = PALETTE[k + 1];
        data[i - 1] = PALETTE[k + 2];
        data[i] = PALETTE[k + 3];
      }
      ctx.putImageData(image, 0, 0);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(draw);
    };
    redrawRef.current = schedule;

    map.on('moveend zoomend resize viewreset', schedule);
    schedule();
    return () => {
      map.off('moveend zoomend resize viewreset', schedule);
      if (frame) cancelAnimationFrame(frame);
      redrawRef.current = () => {};
      canvas.remove();
    };
  }, [map]);

  // Цэгүүд солигдоход дахин зурна; тунгалаг байдлыг CSS-ээр.
  useEffect(() => {
    redrawRef.current();
  }, [points, minRadiusPx]);
  useEffect(() => {
    const canvas = map.getPanes().overlayPane.querySelector<HTMLCanvasElement>('canvas.ubz-heat');
    if (canvas) canvas.style.opacity = String(opacity);
  }, [map, opacity]);

  return null;
}
