/**
 * shared/venues.ts-ийн координатыг Google Places API (Text Search, New)-тай тулгана.
 *
 * Ажиллуулах:
 *   GOOGLE_MAPS_API_KEY=... node --experimental-strip-types scripts/check-venues.ts
 * (Түлхүүрийг environment-ийн Network secrets-д `places.googleapis.com`, header `X-Goog-Api-Key`-ээр
 *  хадгалсан бол env хувьсагчгүйгээр ч ажиллана — proxy header-ийг нэмнэ.)
 *
 * Гаралт: газар бүрийн одоогийн ба Google-ийн координат, зөрүү (м). `--json` бол JSON.
 * Файлыг өөрчлөхгүй — зөрүүг хүн харж байж засна.
 */
import { VENUES, distanceMeters } from '../shared/venues.ts';

const KEY = process.env.GOOGLE_MAPS_API_KEY?.trim() ?? '';
const UB = { latitude: 47.9188, longitude: 106.9176 };
const FLAG_M = 150;

interface Place {
  displayName?: { text: string };
  formattedAddress?: string;
  location?: { latitude: number; longitude: number };
}

async function search(query: string): Promise<Place[]> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Goog-FieldMask': 'places.displayName,places.formattedAddress,places.location',
  };
  if (KEY) headers['X-Goog-Api-Key'] = KEY;
  const res = await fetch('https://places.googleapis.com/v1/places:searchText', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      textQuery: `${query}, Ulaanbaatar`,
      languageCode: 'mn',
      regionCode: 'MN',
      maxResultCount: 3,
      locationBias: { circle: { center: UB, radius: 25000 } },
    }),
  });
  if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 300)}`);
  const json = (await res.json()) as { places?: Place[] };
  return json.places ?? [];
}

const rows: unknown[] = [];
for (const v of VENUES) {
  // Эхлээд бүтэн нэр, олдохгүй бол эхний Латин alias.
  const queries = [v.name, ...v.aliases.filter((a) => /[a-z]/.test(a)).slice(0, 1)];
  let best: Place | null = null;
  for (const q of queries) {
    const places = await search(q);
    if (places[0]?.location) { best = places[0]; break; }
  }
  const loc = best?.location;
  const dist = loc ? Math.round(distanceMeters(v, { lat: loc.latitude, lng: loc.longitude })) : null;
  const row = {
    venue: v.name,
    current: `${v.lat}, ${v.lng}`,
    google: loc ? `${loc.latitude.toFixed(4)}, ${loc.longitude.toFixed(4)}` : '—',
    googleName: best?.displayName?.text ?? '—',
    address: best?.formattedAddress ?? '',
    distanceM: dist,
    flag: dist === null ? 'NOT FOUND' : dist > FLAG_M ? 'CHECK' : 'ok',
  };
  rows.push(row);
  if (!process.argv.includes('--json')) {
    console.log(`${row.flag.padEnd(9)} ${String(dist ?? '').padStart(6)} м  ${v.name}  →  ${row.googleName} (${row.google})  ${row.address}`);
  }
}
if (process.argv.includes('--json')) console.log(JSON.stringify(rows, null, 2));
