/**
 * FarmEZ Service Worker — Smart Caching Layer
 *
 * Caching strategies:
 *   - Immutable media & fonts (images, SVGs, Google Fonts, Font Awesome):
 *       Cache-First (instant 0ms repeat loads)
 *   - Local versioned (?v=...) & unversioned JS/CSS:
 *       Network-First with instant cache fallback (fresh edits apply immediately,
 *       still fast and resilient on slow/flaky connections)
 *   - HTML & Live API / Database calls:
 *       Bypassed (Network-Only — never serve stale HTML, auth, Firestore, or Supabase data)
 */
const CACHE_VERSION = 'farmez-v20261217ac';
const MEDIA_CACHE = `${CACHE_VERSION}-media`;
const ASSET_CACHE = `${CACHE_VERSION}-assets`;

const FONT_CDN_HOSTS = new Set([
  'fonts.googleapis.com',
  'fonts.gstatic.com',
  'cdnjs.cloudflare.com',
]);

const MEDIA_EXT_RE = /\.(?:svg|png|jpe?g|webp|gif|ico|woff2?|ttf)$/i;
const CODE_EXT_RE = /\.(?:css|js|mjs)$/i;

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k.startsWith('farmez-') && k !== MEDIA_CACHE && k !== ASSET_CACHE)
          .map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'FARMEZ_CLEAR_CACHE') {
    event.waitUntil(
      caches.keys().then((keys) =>
        Promise.all(keys.filter((k) => k.startsWith('farmez-')).map((k) => caches.delete(k)))
      )
    );
  }
});

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res && res.ok && !res.redirected) {
    cache.put(request, res.clone()).catch(() => { });
  }
  return res;
}

async function networkFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  try {
    const res = await fetch(request, { cache: 'no-cache' });
    if (res && res.ok && !res.redirected) {
      cache.put(request, res.clone()).catch(() => { });
    }
    return res;
  } catch (e) {
    const hit = await cache.match(request);
    if (hit) return hit;
    throw e;
  }
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try {
    url = new URL(req.url);
  } catch (e) {
    return;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  if (url.pathname.endsWith('/sw.js') || url.pathname === '/sw.js') return;
  if (req.mode === 'navigate' || /\.html?$/i.test(url.pathname)) return;

  // Cross-origin: cache fonts/icon CSS only (never intercept ES-module CDNs)
  if (url.origin !== self.location.origin) {
    if (FONT_CDN_HOSTS.has(url.hostname) && req.destination !== 'script') {
      event.respondWith(cacheFirst(req, MEDIA_CACHE));
    }
    return;
  }

  // Same-origin media/images/SVGs/fonts -> Cache-First (instant)
  if (MEDIA_EXT_RE.test(url.pathname)) {
    event.respondWith(cacheFirst(req, MEDIA_CACHE));
    return;
  }

  // Same-origin JS/CSS: always Network-First with cache revalidation so ES module graphs never mismatch
  if (CODE_EXT_RE.test(url.pathname)) {
    event.respondWith(networkFirst(req, ASSET_CACHE));
  }
});
