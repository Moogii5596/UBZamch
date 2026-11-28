/**
 * Нэргүй, төхөөрөмж (browser) тус бүрийн тогтвортой дугаар — heartbeat, зан төлөвийн бүртгэл, амьд дохио,
 * 24ц цэгийн санал бүгд ЭНЭ нэг функцээс авна. Хувийн мэдээлэл агуулахгүй (санамсаргүй 32 hex тэмдэгт).
 *
 * Унших дараалал: санах ой → localStorage-ийн үндсэн түлхүүр → хуучин (UBZamch үеийн) түлхүүр → cookie.
 * Олдсон утгыг үндсэн түлхүүр болон cookie-д нэг удаа хуулна. Юу ч олдоогүй үед л шинээр үүсгэж, шууд хадгална.
 */

/** Үндсэн түлхүүр: утга нь шууд мөр (JSON биш). */
export const DEVICE_KEY = 'taxiurtuu_device_id';
/** Ребрэндээс өмнөх түлхүүрүүд. `ubz.deviceId.v1` нь JSON мөр ("…") хэлбэрээр хадгалагдсан байдаг. */
export const LEGACY_DEVICE_KEYS = ['ubz.deviceId.v1', 'ubzamch_device_id', 'ubzamch_device_hash'] as const;
/** localStorage цэвэрлэгдсэн / хаалттай үед нөөц. */
export const DEVICE_COOKIE = 'taxiurtuu_did';

const VALID = /^[A-Za-z0-9_-]{16,64}$/;
const TWO_YEARS_SEC = 63_072_000;

export function isValidDeviceHash(value: unknown): value is string {
  return typeof value === 'string' && VALID.test(value);
}

/** Хадгалсан утгыг уншина: шууд мөр эсвэл JSON мөр ("abc") аль аль нь болно. Буруу бол null. */
export function parseStoredDeviceHash(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let value: unknown = raw.trim();
  if (typeof value === 'string' && value.startsWith('"')) {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  return isValidDeviceHash(value) ? value : null;
}

function storageGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function storageSet(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* хадгалах боломжгүй (хувийн горим, дүүрсэн) — cookie болон санах ой үлдэнэ */
  }
}

function cookieGet(): string | null {
  try {
    if (typeof document === 'undefined') return null;
    const hit = document.cookie.split('; ').find((c) => c.startsWith(`${DEVICE_COOKIE}=`));
    return hit ? hit.slice(DEVICE_COOKIE.length + 1) : null;
  } catch {
    return null;
  }
}

function cookieSet(value: string): void {
  try {
    if (typeof document === 'undefined') return;
    document.cookie = `${DEVICE_COOKIE}=${value}; Max-Age=${TWO_YEARS_SEC}; Path=/; SameSite=Lax`;
  } catch {
    /* cookie хаалттай */
  }
}

function randomHex(bytes: number): string {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
}

let cached: string | null = null;

/**
 * Энэ төхөөрөмжийн дугаар. Хуудсыг хэдэн ч удаа refresh хийсэн ижил утга буцаана;
 * зөвхөн хаана ч хадгалагдаагүй үед (анхны нээлт) шинээр үүсгэнэ.
 */
export function getOrCreateDeviceHash(): string {
  if (cached) return cached;

  const canonical = parseStoredDeviceHash(storageGet(DEVICE_KEY));
  let id = canonical;
  if (!id) {
    for (const key of LEGACY_DEVICE_KEYS) {
      id = parseStoredDeviceHash(storageGet(key));
      if (id) break;
    }
  }
  const fromCookie = parseStoredDeviceHash(cookieGet());
  id ??= fromCookie;
  id ??= randomHex(16);

  // Нэг удаа: үндсэн түлхүүр ба cookie хоёуланд ижил утга байлгана.
  if (canonical !== id) storageSet(DEVICE_KEY, id);
  if (fromCookie !== id) cookieSet(id);
  cached = id;
  return id;
}

/**
 * Автомат browser (deploy-ийн дэлгэцийн зураг авагч, холбоосны урьдчилсан харагдац, тест) эсэх.
 * Тэд хуудас бүрд хоосон хадгалалттай шинэ «төхөөрөмж» болж ирдэг тул идэвхтэй хэрэглэгч, зан төлөвт тоологдохгүй.
 */
export function isAutomatedBrowser(): boolean {
  try {
    if (typeof navigator === 'undefined') return false;
    const ua = navigator.userAgent ?? '';
    // «Googlebot», «bingbot», «Slackbot» … — харин том үсгээр бичсэн «CUBOT» брэндийн утас бот биш.
    return navigator.webdriver === true || /[Bb]ot\b/.test(ua) || /crawl|spider|headless|lighthouse/i.test(ua);
  } catch {
    return false;
  }
}
