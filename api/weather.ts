/**
 * GET /api/weather — Улаанбаатарын одоогийн цаг агаар (Open-Meteo, API түлхүүргүй).
 * Нэг л эелдэг GET; хариуг CDN 15 минут хадгална (s-maxage=900), тиймээс Open-Meteo руу хамгийн ихдээ
 * 15 минутад нэг хүсэлт очно. Open-Meteo хүрэхгүй бол `ok: false` буцаана — апп цаг агааргүйгээр
 * (зөвхөн автобус зогсох цагийн дүрмээр) үргэлжлүүлнэ. DB, нууц түлхүүр, эрх шаардахгүй.
 */
import type { Req, Res } from './_sync.js';
import { OPEN_METEO_URL, isSevereWeather, parseOpenMeteo } from '../shared/weather.js';

export const WEATHER_CACHE = 'public, s-maxage=900, stale-while-revalidate=1800';
/** Алдааг удаан хадгалахгүй — Open-Meteo сэргэмэгц дахин асууна. */
export const WEATHER_ERROR_CACHE = 'public, s-maxage=60';
const TIMEOUT_MS = 6000;

export default async function handler(req: Req, res: Res): Promise<void> {
  if (req.method && req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET');
    res.status(405).json({ ok: false, error: 'Зөвхөн GET' });
    return;
  }
  try {
    const r = await fetch(OPEN_METEO_URL, {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!r.ok) throw new Error(`Open-Meteo HTTP ${r.status}`);
    const weather = parseOpenMeteo(await r.json());
    if (!weather) throw new Error('Open-Meteo: температур алга');
    res.setHeader('Cache-Control', WEATHER_CACHE);
    res.status(200).json({ ok: true, ...weather, severeWeather: isSevereWeather(weather), source: 'open-meteo.com', fetchedAt: new Date().toISOString() });
  } catch (err) {
    res.setHeader('Cache-Control', WEATHER_ERROR_CACHE);
    res.status(200).json({ ok: false, tempC: null, weatherCode: null, observedAt: null, severeWeather: false, error: err instanceof Error ? err.message : String(err) });
  }
}
