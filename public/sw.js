/*
 * Service worker of the installed web app (PWA).
 *  - Pages (navigations): network first, so every deploy shows up at once; the last page
 *    loaded is kept only to open the app without a connection (it then shows its own errors).
 *  - /assets/* (Vite files, the name changes with every build): cache first.
 *  - Everything else (Supabase API, other sites, POSTs) is not touched: always live.
 */
const VERSION = 'v1';
const PAGES = `ahc-pages-${VERSION}`;
const ASSETS = `ahc-assets-${VERSION}`;
const MAX_ASSETS = 80;

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keep = new Set([PAGES, ASSETS]);
      for (const key of await caches.keys()) if (!keep.has(key)) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

async function trim(cache, max) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - max; i++) await cache.delete(keys[i]);
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // Supabase data on the backup route (src/lib/supabaseRoute.ts): always live, never kept.
  if (url.pathname.startsWith('/supabase/')) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(request);
          if (response.ok) (await caches.open(PAGES)).put('/', response.clone());
          return response;
        } catch (error) {
          const cached = await (await caches.open(PAGES)).match('/');
          if (cached) return cached;
          throw error;
        }
      })(),
    );
    return;
  }

  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(ASSETS);
        const cached = await cache.match(request);
        if (cached) return cached;
        const response = await fetch(request);
        if (response.ok) {
          await cache.put(request, response.clone());
          trim(cache, MAX_ASSETS);
        }
        return response;
      })(),
    );
  }
});
