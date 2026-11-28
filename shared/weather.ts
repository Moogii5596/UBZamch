/**
 * Улаанбаатарын одоогийн цаг агаар (Open-Meteo, түлхүүргүй) ба хүйтний эрэлтийн дүрэм.
 * Цэвэр функцүүд: /api/weather (сервер) болон Радар (клиент) хоёулаа ашиглана.
 */
export const UB_WEATHER_POINT = { lat: 47.9184, lng: 106.9177 };

export const OPEN_METEO_URL =
  'https://api.open-meteo.com/v1/forecast?latitude=47.9184&longitude=106.9177&current=temperature_2m,weather_code&timezone=Asia%2FUlaanbaatar';

/** Энэ хэмээс доош (багтана) бол «хүйтний эрэлт». */
export const SEVERE_COLD_C = -25;

/** WMO код: цас (71, 73, 75, 77, 85, 86) ба хөлдөх шиврээ / бороо (56, 57, 66, 67). */
export const SNOW_ICE_CODES: readonly number[] = [71, 73, 75, 77, 85, 86, 56, 57, 66, 67];

export interface UbWeather {
  tempC: number;
  weatherCode: number | null;
  /** Open-Meteo-ийн хэмжилтийн цаг (УБ-ын цагаар ISO, секундгүй) — байвал. */
  observedAt: string | null;
}

export function isSnowOrIce(code: number | null | undefined): boolean {
  return typeof code === 'number' && SNOW_ICE_CODES.includes(code);
}

export function isSevereCold(tempC: number | null | undefined): boolean {
  return typeof tempC === 'number' && Number.isFinite(tempC) && tempC <= SEVERE_COLD_C;
}

/** severeWeather = (tempC ≤ −25) ЭСВЭЛ цас / хөлдөх хур тунадасны WMO код. Цаг агаар мэдэгдэхгүй бол false. */
export function isSevereWeather(w: Pick<UbWeather, 'tempC' | 'weatherCode'> | null | undefined): boolean {
  return !!w && (isSevereCold(w.tempC) || isSnowOrIce(w.weatherCode));
}

/** Open-Meteo-ийн хариуг задлана. Температур байхгүй / буруу бол null. */
export function parseOpenMeteo(json: unknown): UbWeather | null {
  const current = (json as { current?: Record<string, unknown> } | null)?.current;
  if (!current || typeof current !== 'object') return null;
  const temp = current.temperature_2m;
  if (typeof temp !== 'number' || !Number.isFinite(temp) || temp < -80 || temp > 60) return null;
  const code = current.weather_code;
  return {
    tempC: temp,
    weatherCode: typeof code === 'number' && Number.isInteger(code) ? code : null,
    observedAt: typeof current.time === 'string' ? current.time : null,
  };
}

/** «-26°C» (тэг орчимд «0°C», хасах тэг гарахгүй). */
export function fmtTemp(tempC: number): string {
  const r = Math.round(tempC);
  return `${r === 0 ? 0 : r}°C`;
}

export interface WeatherBadge {
  text: string;
  severe: boolean;
}

/** Радарын дээд мөрийн badge: «❄️ -26°C · Хүйтний эрэлт өндөр» / «🌨️ -12°C · Цасны эрэлт өндөр» / «-14°C». */
export function weatherBadge(w: UbWeather | null | undefined): WeatherBadge | null {
  if (!w) return null;
  if (isSevereCold(w.tempC)) return { text: `❄️ ${fmtTemp(w.tempC)} · Хүйтний эрэлт өндөр`, severe: true };
  if (isSnowOrIce(w.weatherCode)) return { text: `🌨️ ${fmtTemp(w.tempC)} · Цасны эрэлт өндөр`, severe: true };
  return { text: fmtTemp(w.tempC), severe: false };
}
