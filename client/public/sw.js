/**
 * EduFinix CRM Service Worker
 *
 * Caching Policy:
 * 1. App Shell & Static Assets (JS, CSS, icons, fonts): Cache-first with network fallback / stale-while-revalidate.
 * 2. Navigation requests: Network-first with offline.html fallback.
 * 3. SENSITIVE APIS: Strictest NO-CACHE rule.
 *    - /api/* is NEVER cached in the service worker.
 *    - Auth routes, login, logout, refresh, lead data, notes, payments, follow-ups, reports are ALWAYS network-only.
 *    - Never serve stale authenticated CRM data.
 */

const CACHE_VERSION = 'edufinix-crm-v1';
const STATIC_CACHE = `${CACHE_VERSION}-static`;
const OFFLINE_URL = '/offline.html';

// Critical static assets for offline app shell
const PRECACHE_ASSETS = [
  '/',
  '/index.html',
  '/offline.html',
  '/manifest.webmanifest',
  '/favicon.ico',
  '/favicon.svg',
  '/favicon-16x16.png',
  '/favicon-32x32.png',
  '/apple-touch-icon.png',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/maskable-icon-512x512.png',
  '/edufinix-logo.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then((cache) => {
      return cache.addAll(PRECACHE_ASSETS);
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== STATIC_CACHE) {
            return caches.delete(key);
          }
          return null;
        })
      );
    }).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // 1. NON-GET requests: Bypass service worker cache completely
  if (request.method !== 'GET') {
    return;
  }

  // 2. CRITICAL SECURITY GUARD:
  // Strictly bypass cache for all API routes, authentication, reports, uploads
  if (url.pathname.startsWith('/api/') || url.pathname.includes('/auth/')) {
    event.respondWith(fetch(request));
    return;
  }

  // 3. Navigation requests (HTML pages):
  // Network-first policy. If network fails (e.g. offline), serve offline.html
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(async () => {
        const cache = await caches.open(STATIC_CACHE);
        const cachedOffline = await cache.match(OFFLINE_URL);
        return cachedOffline || new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain' } });
      })
    );
    return;
  }

  // 4. Static Assets (CSS, JS, Fonts, Images) from same origin:
  // Stale-while-revalidate strategy
  if (url.origin === self.location.origin) {
    const isStaticAsset =
      url.pathname.startsWith('/assets/') ||
      url.pathname.endsWith('.js') ||
      url.pathname.endsWith('.css') ||
      url.pathname.endsWith('.png') ||
      url.pathname.endsWith('.ico') ||
      url.pathname.endsWith('.svg') ||
      url.pathname.endsWith('.woff2');

    if (isStaticAsset) {
      event.respondWith(
        caches.open(STATIC_CACHE).then(async (cache) => {
          const cachedResponse = await cache.match(request);
          const fetchPromise = fetch(request)
            .then((networkResponse) => {
              if (networkResponse && networkResponse.status === 200) {
                cache.put(request, networkResponse.clone());
              }
              return networkResponse;
            })
            .catch(() => null);

          return cachedResponse || fetchPromise;
        })
      );
      return;
    }
  }

  // Default: Pass through to network
  event.respondWith(fetch(request));
});

// Support communication from client (e.g., skip waiting when user clicks "Update")
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});
