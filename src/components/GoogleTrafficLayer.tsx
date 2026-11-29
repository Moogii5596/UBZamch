import { useEffect, useRef } from 'react';
import L from 'leaflet';
import { useMap } from 'react-leaflet';
import { loadGoogleMaps } from '../lib/googleMaps';

const PANE = 'ubzTraffic';

/** Апп-ын шөнийн өнгөнд ойр Google суурь зураг — түгжрэлийн ногоон/шар/улаан шугам л тод үлдэнэ. */
const DARK_STYLE: google.maps.MapTypeStyle[] = [
  { elementType: 'geometry', stylers: [{ color: '#15171c' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#7c8591' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#0b0c0e' }] },
  { elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi', stylers: [{ visibility: 'off' }] },
  { featureType: 'transit', stylers: [{ visibility: 'off' }] },
  { featureType: 'administrative', elementType: 'geometry', stylers: [{ color: '#2a2e36' }] },
  { featureType: 'landscape.man_made', elementType: 'geometry', stylers: [{ color: '#181b20' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#2a2e36' }] },
  { featureType: 'road', elementType: 'geometry.stroke', stylers: [{ color: '#1b1e24' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#373c46' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#0d1b2a' }] },
];

interface Props {
  /** Давхарга бэлэн болсон (true) / ачаалагдаагүй, унтарсан (false). */
  onStatus: (ready: boolean) => void;
  onError: (message: string) => void;
}

/**
 * Google-ийн бодит цагийн түгжрэл (TrafficLayer). Google-ийн нөхцөлөөр түгжрэлийг зөвхөн Google-ийн
 * суурь зураг дээр үзүүлэх тул асаалттай үед OSM-ийн дээр Google суурь зураг давхарлана.
 * Тусдаа pane ашиглана — tilePane-ийн шөнийн `invert` шүүлтүүр түгжрэлийн өнгийг гажуудуулахгүй.
 */
export function GoogleTrafficLayer({ onStatus, onError }: Props) {
  const map = useMap();
  const cb = useRef({ onStatus, onError });
  cb.current = { onStatus, onError };

  useEffect(() => {
    let cancelled = false;
    let layer: L.GridLayer | null = null;
    if (!map.getPane(PANE)) {
      const pane = map.createPane(PANE);
      pane.style.zIndex = '210'; // tilePane (200)-ийн дээр, overlayPane (400)-ийн доор
      pane.style.pointerEvents = 'none';
    }
    // Plugin-ий эх (ESM) файлыг шууд авна: package-ийн «browser» хувилбар нь глобал `L` шаарддаг IIFE.
    // Эх файлын төгсгөл мөн глобал `L`-ийг уншдаг тул урьдчилан тавина.
    (window as unknown as { L?: typeof L }).L ??= L;
    // Түлхүүр буруу / домэйн зөвшөөрөгдөөгүй / квот дууссан үед Google энэ глобал функцийг дуудна.
    const w = window as unknown as { gm_authFailure?: () => void };
    w.gm_authFailure = () => {
      if (!cancelled) cb.current.onError('Google Maps түлхүүр зөвшөөрөгдсөнгүй');
    };
    Promise.all([loadGoogleMaps(), import('leaflet.gridlayer.googlemutant/src/Leaflet.GoogleMutant.mjs')])
      .then(([, mod]) => {
        if (cancelled) return;
        const mutant = new mod.default({ type: 'roadmap', styles: DARK_STYLE, pane: PANE, maxZoom: 19 });
        mutant.addGoogleLayer('TrafficLayer');
        mutant.addTo(map);
        layer = mutant;
        cb.current.onStatus(true);
      })
      .catch((err: unknown) => {
        if (!cancelled) cb.current.onError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      cancelled = true;
      delete w.gm_authFailure;
      layer?.remove();
      cb.current.onStatus(false);
    };
  }, [map]);

  return null;
}
