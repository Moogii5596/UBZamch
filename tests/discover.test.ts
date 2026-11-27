import { describe, expect, it } from 'vitest';
import { extractScriptUrls, extractSitemapUrls, formatDiscovery, rankScripts, scanBundle } from '../api/_discover';

describe('extractScriptUrls / rankScripts', () => {
  const html = `<script async src="https://www.googletagmanager.com/gtag/js?id=G-X"></script>
    <link rel="modulepreload" crossorigin href="/assets/vendor-9f.js">
    <script type="module" crossorigin src="/assets/index-Dk3.js"></script>`;

  it('resolves script and modulepreload URLs', () => {
    expect(extractScriptUrls(html, 'https://ticket.mn/')).toEqual([
      'https://www.googletagmanager.com/gtag/js?id=G-X',
      'https://ticket.mn/assets/vendor-9f.js',
      'https://ticket.mn/assets/index-Dk3.js',
    ]);
  });

  it('puts the app bundle first and analytics last', () => {
    const ranked = rankScripts(extractScriptUrls(html, 'https://ticket.mn/'), 'https://ticket.mn');
    expect(ranked[0]).toBe('https://ticket.mn/assets/index-Dk3.js');
    expect(ranked[2]).toContain('googletagmanager');
  });
});

describe('scanBundle', () => {
  const js = `var e={VITE_API_URL:"https://backend.ticket.mn/api",apiBase:"/api/v2"};
    axios.get(e.VITE_API_URL+"/event/list");axios.get("/api/show/"+id+"/schedule");
    const img="/static/event-banner.png";const gql="https://gw.example.org/graphql";
    const doc="http://www.w3.org/2000/svg";import("./chunk-A1.js")`;
  const scan = scanBundle(js);

  it('finds config values and API URLs, ignoring noise', () => {
    expect(scan.config).toEqual(['VITE_API_URL=https://backend.ticket.mn/api', 'apiBase=/api/v2']);
    expect(scan.apiUrls).toContain('https://backend.ticket.mn/api');
    expect(scan.apiUrls).toContain('https://gw.example.org/graphql');
    expect(scan.apiUrls.join(' ')).not.toContain('w3.org');
  });

  it('finds event-related endpoint paths but not static assets', () => {
    expect(scan.endpoints).toEqual(expect.arrayContaining(['/event/list', '/api/show/', '/api/v2']));
    expect(scan.endpoints.join(' ')).not.toContain('.png');
  });

  it('reports framework hints', () => {
    expect(scan.hints).toEqual(expect.arrayContaining(['GraphQL', 'axios']));
    expect(scan.hints.join(' ')).toContain('lazy chunks');
  });
});

describe('formatDiscovery', () => {
  it('produces a compact multi-line summary within the limit', () => {
    const text = formatDiscovery({
      scripts: ['https://ticket.mn/assets/index.js'],
      sitemap: { status: 200, urls: extractSitemapUrls('<loc>https://ticket.mn/event/1</loc><loc>https://ticket.mn/about</loc>') },
      bundles: [{ url: 'https://ticket.mn/assets/index.js', status: 200, bytes: 4096, truncated: false, scan: scanBundle('x'.repeat(10) + '"/api/events"'.repeat(1)) }],
    });
    expect(text.split('\n')[0]).toBe('[SPA оношилгоо]');
    expect(text).toContain('sitemap.xml: 200 → /event/1, /about');
    expect(text).toContain('bundle /assets/index.js: HTTP 200, 4KB');
    expect(text).toContain('/api/events');

    const long = formatDiscovery({ scripts: Array.from({ length: 6 }, (_, i) => `https://ticket.mn/${'a'.repeat(400)}${i}.js`), sitemap: { status: 404, urls: [] }, bundles: [] });
    expect(long.length).toBeLessThanOrEqual(1500);
  });
});
