import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** Browser-ийн localStorage-ийг дуурайсан, «хуудас дахин ачаалах» хооронд хадгалагддаг сан. */
function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, String(v)),
    removeItem: (k: string) => void data.delete(k),
  };
}

function fakeDocument(initial = '') {
  const jar = new Map<string, string>();
  for (const part of initial.split('; ').filter(Boolean)) jar.set(part.split('=')[0], part.split('=').slice(1).join('='));
  return {
    jar,
    get cookie() {
      return [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
    },
    set cookie(value: string) {
      const [pair] = value.split(';');
      jar.set(pair.split('=')[0], pair.split('=').slice(1).join('='));
    },
  };
}

/** Шинэ хуудас ачаалалт: модулийн санах ой (cache) цэвэр, харин localStorage / cookie хэвээр. */
async function reload() {
  vi.resetModules();
  return import('../src/lib/deviceId');
}

describe('getOrCreateDeviceHash', () => {
  let storage: ReturnType<typeof fakeStorage>;
  let doc: ReturnType<typeof fakeDocument>;

  beforeEach(() => {
    storage = fakeStorage();
    doc = fakeDocument();
    vi.stubGlobal('localStorage', storage);
    vi.stubGlobal('document', doc);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('creates one valid id on first use and saves it immediately', async () => {
    const m = await reload();
    const id = m.getOrCreateDeviceHash();
    expect(id).toMatch(/^[0-9a-f]{32}$/);
    expect(m.isValidDeviceHash(id)).toBe(true);
    expect(storage.data.get(m.DEVICE_KEY)).toBe(id);
    expect(doc.jar.get(m.DEVICE_COOKIE)).toBe(id);
  });

  it('returns the exact same id across repeated calls', async () => {
    const m = await reload();
    const first = m.getOrCreateDeviceHash();
    for (let i = 0; i < 20; i++) expect(m.getOrCreateDeviceHash()).toBe(first);
  });

  it('returns the exact same id across simulated page reloads', async () => {
    const first = (await reload()).getOrCreateDeviceHash();
    for (let i = 0; i < 10; i++) {
      const m = await reload();
      expect(m.getOrCreateDeviceHash()).toBe(first);
    }
    expect([...storage.data.keys()]).toEqual(['taxiurtuu_device_id']);
  });

  it('migrates the legacy UBZamch key (JSON-quoted) instead of generating a new id', async () => {
    const legacy = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';
    storage.data.set('ubz.deviceId.v1', JSON.stringify(legacy));
    const m = await reload();
    expect(m.getOrCreateDeviceHash()).toBe(legacy);
    expect(storage.data.get(m.DEVICE_KEY)).toBe(legacy);
    // Дараагийн ачаалалтад хуучин түлхүүр алга болсон ч ижил.
    storage.data.delete('ubz.deviceId.v1');
    expect((await reload()).getOrCreateDeviceHash()).toBe(legacy);
  });

  it('prefers the canonical key over a legacy one', async () => {
    storage.data.set('taxiurtuu_device_id', 'canonicalcanonical0001');
    storage.data.set('ubz.deviceId.v1', '"legacylegacylegacy0002"');
    expect((await reload()).getOrCreateDeviceHash()).toBe('canonicalcanonical0001');
  });

  it('restores the id from the cookie when localStorage was cleared', async () => {
    const first = (await reload()).getOrCreateDeviceHash();
    storage.data.clear();
    const m = await reload();
    expect(m.getOrCreateDeviceHash()).toBe(first);
    expect(storage.data.get(m.DEVICE_KEY)).toBe(first);
  });

  it('never overwrites a stored id on load', async () => {
    storage.data.set('taxiurtuu_device_id', 'keepmekeepmekeepme01');
    const writes: string[] = [];
    const original = storage.setItem;
    storage.setItem = (k, v) => {
      writes.push(k);
      original(k, v);
    };
    const m = await reload();
    m.getOrCreateDeviceHash();
    m.getOrCreateDeviceHash();
    expect(writes).toEqual([]);
    expect(storage.data.get('taxiurtuu_device_id')).toBe('keepmekeepmekeepme01');
  });

  it('replaces a corrupted stored value once, then stays stable', async () => {
    storage.data.set('taxiurtuu_device_id', 'x');
    const id = (await reload()).getOrCreateDeviceHash();
    expect(id).toMatch(/^[0-9a-f]{32}$/);
    expect((await reload()).getOrCreateDeviceHash()).toBe(id);
  });

  it('stays stable within a page even when storage and cookies are blocked', async () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    });
    vi.stubGlobal('document', undefined);
    const m = await reload();
    const id = m.getOrCreateDeviceHash();
    expect(id).toMatch(/^[0-9a-f]{32}$/);
    expect(m.getOrCreateDeviceHash()).toBe(id);
  });

  it('parses plain and JSON-quoted stored values and rejects junk', async () => {
    const m = await reload();
    expect(m.parseStoredDeviceHash('abcdefabcdefabcdef')).toBe('abcdefabcdefabcdef');
    expect(m.parseStoredDeviceHash('"abcdefabcdefabcdef"')).toBe('abcdefabcdefabcdef');
    expect(m.parseStoredDeviceHash('short')).toBeNull();
    expect(m.parseStoredDeviceHash('"broken')).toBeNull();
    expect(m.parseStoredDeviceHash(null)).toBeNull();
  });
});

describe('isAutomatedBrowser', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('flags webdriver-controlled and crawler browsers, not real ones', async () => {
    const m = await reload();
    vi.stubGlobal('navigator', { webdriver: false, userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/130 Mobile Safari/537.36' });
    expect(m.isAutomatedBrowser()).toBe(false);
    // «CUBOT» брэндийн утас бот биш.
    vi.stubGlobal('navigator', { webdriver: false, userAgent: 'Mozilla/5.0 (Linux; Android 13; CUBOT P60) Chrome/130 Mobile' });
    expect(m.isAutomatedBrowser()).toBe(false);
    vi.stubGlobal('navigator', { webdriver: false, userAgent: 'Mozilla/5.0 (compatible; Googlebot/2.1)' });
    expect(m.isAutomatedBrowser()).toBe(true);
    vi.stubGlobal('navigator', { webdriver: true, userAgent: 'Mozilla/5.0 Chrome/130' });
    expect(m.isAutomatedBrowser()).toBe(true);
    vi.stubGlobal('navigator', { webdriver: false, userAgent: 'Mozilla/5.0 HeadlessChrome/130' });
    expect(m.isAutomatedBrowser()).toBe(true);
    vi.stubGlobal('navigator', { webdriver: false, userAgent: 'facebookexternalhit/1.1 (crawler)' });
    expect(m.isAutomatedBrowser()).toBe(true);
  });
});
