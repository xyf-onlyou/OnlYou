const CACHE_NAME = 'zika-pwa-v13';

const APP_SHELL = [
  './',
  './index.html',
  './manifest.webmanifest?v=13',
  './favicon.png?v=13',
  './favicon.ico?v=13',
  './icons/icon-192.png?v=13',
  './icons/icon-512.png?v=13',
  './icons/icon-maskable-192.png?v=13',
  './icons/icon-maskable-512.png?v=13',
  './icons/apple-touch-icon.png?v=13',
];

const DEV_PREFIXES = ['/@', '/src/', '/node_modules/', '/__vite'];

function isDevRequest(url) {
  return DEV_PREFIXES.some((prefix) => url.pathname.startsWith(prefix));
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(APP_SHELL);

    // Cache the built JS/CSS referenced by index.html, so the installed app
    // can still open offline after the first visit.
    try {
      const indexResponse = await fetch('./index.html', { cache: 'no-cache' });
      const html = await indexResponse.text();
      const assets = [];
      for (const match of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
        const raw = match[1];
        if (raw.startsWith('http') || raw.startsWith('//') || raw.startsWith('data:')) continue;
        const url = new URL(raw, self.location.href);
        if (url.origin !== self.location.origin) continue;
        if (isDevRequest(url)) continue;
        assets.push(url.pathname + url.search);
      }
      await cache.addAll([...new Set(assets)]);
    } catch (error) {
      console.warn('[sw] precache assets failed', error);
    }

    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    // 只清理旧版 PWA 资源缓存；本地数据缓存（zika-local-data-*）必须保留
    await Promise.all(
      keys
        .filter((key) => key.startsWith('zika-pwa-') && key !== CACHE_NAME)
        .map((key) => caches.delete(key)),
    );
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (isDevRequest(url)) return;

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        const cache = await caches.open(CACHE_NAME);
        cache.put(request, response.clone());
        return response;
      } catch {
        const cache = await caches.open(CACHE_NAME);
        return (
          (await cache.match(request)) ||
          (await cache.match('./index.html')) ||
          (await cache.match('./')) ||
          Response.error()
        );
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request);
    if (cached) return cached;

    try {
      const response = await fetch(request);
      if (response && response.ok) {
        cache.put(request, response.clone());
      }
      return response;
    } catch {
      return (await cache.match('./index.html')) || Response.error();
    }
  })());
});
