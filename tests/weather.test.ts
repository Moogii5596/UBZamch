import { afterEach, describe, expect, it, vi } from 'vitest';
import handler, { WEATHER_CACHE } from '../api/weather';
import { OPEN_METEO_URL, SNOW_ICE_CODES, isSevereWeather, parseOpenMeteo, weatherBadge } from '../shared/weather';

function call(method = 'GET'): Promise<{ status: number; body: Record<string, unknown>; headers: Record<string, string> }> {
  return new Promise((resolve) => {
    let status = 200;
    const headers: Record<string, string> = {};
    const res = {
      status(code: number) {
        status = code;
        return res;
      },
      json(body: unknown) {
        resolve({ status, body: body as Record<string, unknown>, headers });
      },
      setHeader(name: string, value: string) {
        headers[name.toLowerCase()] = value;
      },
    };
    void handler({ method, headers: {} }, res);
  });
}

const openMeteo = (current: Record<string, unknown>) => new Response(JSON.stringify({ latitude: 47.9, longitude: 106.9, current }), { status: 200, headers: { 'content-type': 'application/json' } });

afterEach(() => vi.unstubAllGlobals());

describe('severeWeather', () => {
  it('is true at −25 °C and colder', () => {
    expect(isSevereWeather({ tempC: -25, weatherCode: 0 })).toBe(true);
    expect(isSevereWeather({ tempC: -27.4, weatherCode: 1 })).toBe(true);
    expect(isSevereWeather({ tempC: -24.9, weatherCode: 0 })).toBe(false);
    expect(isSevereWeather({ tempC: -14, weatherCode: 3 })).toBe(false);
  });

  it('is true for every snow / freezing-precipitation WMO code, whatever the temperature', () => {
    expect([...SNOW_ICE_CODES].sort((a, b) => a - b)).toEqual([56, 57, 66, 67, 71, 73, 75, 77, 85, 86]);
    for (const code of SNOW_ICE_CODES) expect(isSevereWeather({ tempC: -3, weatherCode: code })).toBe(true);
    for (const code of [0, 1, 2, 3, 45, 51, 61, 63, 80, 95]) expect(isSevereWeather({ tempC: -3, weatherCode: code })).toBe(false);
  });

  it('is false when the weather is unknown', () => {
    expect(isSevereWeather(null)).toBe(false);
    expect(isSevereWeather(undefined)).toBe(false);
    expect(isSevereWeather({ tempC: -10, weatherCode: null })).toBe(false);
  });
});

describe('weatherBadge', () => {
  it('is loud when severe and subtle otherwise', () => {
    expect(weatherBadge({ tempC: -26.2, weatherCode: 0, observedAt: null })).toEqual({ text: '❄️ -26°C · Хүйтний эрэлт өндөр', severe: true });
    expect(weatherBadge({ tempC: -12, weatherCode: 73, observedAt: null })).toEqual({ text: '🌨️ -12°C · Цасны эрэлт өндөр', severe: true });
    expect(weatherBadge({ tempC: -14, weatherCode: 2, observedAt: null })).toEqual({ text: '-14°C', severe: false });
    expect(weatherBadge({ tempC: -0.2, weatherCode: 0, observedAt: null })?.text).toBe('0°C');
    expect(weatherBadge(null)).toBeNull();
  });
});

describe('parseOpenMeteo', () => {
  it('reads temperature and weather code', () => {
    expect(parseOpenMeteo({ current: { time: '2026-11-28T10:00', temperature_2m: -18.3, weather_code: 71 } })).toEqual({ tempC: -18.3, weatherCode: 71, observedAt: '2026-11-28T10:00' });
  });

  it('rejects malformed payloads', () => {
    expect(parseOpenMeteo(null)).toBeNull();
    expect(parseOpenMeteo({})).toBeNull();
    expect(parseOpenMeteo({ current: { temperature_2m: 'cold' } })).toBeNull();
    expect(parseOpenMeteo({ current: { temperature_2m: 999 } })).toBeNull();
    expect(parseOpenMeteo({ current: { temperature_2m: -5 } })).toEqual({ tempC: -5, weatherCode: null, observedAt: null });
  });
});

describe('GET /api/weather', () => {
  it('makes a single keyless GET to Open-Meteo for Ulaanbaatar and caches at the CDN', async () => {
    const fetchMock = vi.fn(async () => openMeteo({ time: '2026-12-20T08:00', temperature_2m: -27.1, weather_code: 0 }));
    vi.stubGlobal('fetch', fetchMock);
    const r = await call();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.open-meteo.com/v1/forecast?latitude=47.9184&longitude=106.9177&current=temperature_2m,weather_code&timezone=Asia%2FUlaanbaatar');
    expect(url).toBe(OPEN_METEO_URL);
    expect(url).not.toMatch(/key|token/i);
    expect(init.method ?? 'GET').toBe('GET');
    expect(r.status).toBe(200);
    expect(r.headers['cache-control']).toBe('public, s-maxage=900, stale-while-revalidate=1800');
    expect(WEATHER_CACHE).toBe(r.headers['cache-control']);
    expect(r.body).toMatchObject({ ok: true, tempC: -27.1, weatherCode: 0, severeWeather: true });
  });

  it('reports mild weather as not severe', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => openMeteo({ temperature_2m: -14, weather_code: 3 })));
    expect((await call()).body).toMatchObject({ ok: true, tempC: -14, severeWeather: false });
  });

  it('falls back gracefully when Open-Meteo is down, without caching the failure for long', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('busy', { status: 503 })));
    const down = await call();
    expect(down.status).toBe(200);
    expect(down.body).toMatchObject({ ok: false, tempC: null, severeWeather: false });
    expect(down.headers['cache-control']).toBe('public, s-maxage=60');

    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('network'); }));
    expect((await call()).body).toMatchObject({ ok: false, tempC: null, error: 'network' });

    vi.stubGlobal('fetch', vi.fn(async () => openMeteo({ weather_code: 3 })));
    expect((await call()).body).toMatchObject({ ok: false });
  });

  it('rejects non-GET methods without calling Open-Meteo', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    expect((await call('POST')).status).toBe(405);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
