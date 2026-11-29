/**
 * Google Maps JS API-г зөвхөн хэрэгтэй үед (түгжрэлийн давхарга анх асаахад) нэг удаа ачаална.
 * Түлхүүр нь хөтөч дээр ил харагдах тул Google Cloud Console дээр HTTP referrer-ээр
 * (апп-ын домэйн) болон «Maps JavaScript API»-аар хязгаарласан байх ёстой.
 * Түлхүүр тохируулаагүй бол давхаргын товч огт харагдахгүй.
 */
export const GOOGLE_MAPS_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() ?? '';
export const TRAFFIC_AVAILABLE = GOOGLE_MAPS_KEY !== '';

const CALLBACK = '__ubzGoogleMapsReady';
const TIMEOUT_MS = 15_000;

let pending: Promise<void> | null = null;

export function loadGoogleMaps(): Promise<void> {
  if (!TRAFFIC_AVAILABLE) return Promise.reject(new Error('VITE_GOOGLE_MAPS_API_KEY тохируулаагүй'));
  if (pending) return pending;
  pending = new Promise<void>((resolve, reject) => {
    const w = window as unknown as Record<string, unknown>;
    const script = document.createElement('script');
    const fail = (message: string) => {
      clearTimeout(timer);
      script.remove();
      delete w[CALLBACK];
      pending = null; // дараагийн асаалтад дахин оролдоно
      reject(new Error(message));
    };
    const timer = setTimeout(() => fail('Google Maps ачаалах хугацаа хэтэрлээ'), TIMEOUT_MS);
    w[CALLBACK] = () => {
      clearTimeout(timer);
      delete w[CALLBACK];
      resolve();
    };
    const params = new URLSearchParams({ key: GOOGLE_MAPS_KEY, v: 'weekly', loading: 'async', callback: CALLBACK, language: 'mn', region: 'MN' });
    script.src = `https://maps.googleapis.com/maps/api/js?${params}`;
    script.async = true;
    script.onerror = () => fail('Google Maps ачаалагдсангүй');
    document.head.appendChild(script);
  });
  return pending;
}
