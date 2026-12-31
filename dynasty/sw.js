/* ============================================================
   sw.js — service worker for instant image loads
   ============================================================
   Images are served cache-first: once seen (or warmed in the
   background by ui/preload.js) every logo, portrait, stadium and
   background appears straight from the device cache. The app
   shell stays network-first so code updates arrive as usual.
   ============================================================ */

const IMG_CACHE = 'fd-images-v1';
const SHELL_CACHE = 'fd-shell-v1';
const IMG_RE = /\.(png|jpe?g|webp|gif|svg|ico)(\?|$)/i;

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    try {
      const keys = await caches.keys();
      await Promise.all(keys
        .filter((k) => k.startsWith('fd-') && k !== IMG_CACHE && k !== SHELL_CACHE)
        .map((k) => caches.delete(k)));
    } catch (e) { /* ignore */ }
    try { await self.clients.claim(); } catch (e) { /* ignore */ }
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  const isImage = req.destination === 'image' || IMG_RE.test(url.pathname);
  if (isImage) {
    event.respondWith((async () => {
      const cache = await caches.open(IMG_CACHE);
      const hit = await cache.match(req);
      if (hit) return hit;
      try {
        const res = await fetch(req);
        if (res && (res.ok || res.type === 'opaque')) {
          cache.put(req, res.clone()).catch(() => {});
        }
        return res;
      } catch (e) {
        const fallback = await cache.match(req);
        if (fallback) return fallback;
        throw e;
      }
    })());
    return;
  }

  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate' || req.destination === 'document' || req.destination === 'script' || req.destination === 'style') {
    event.respondWith((async () => {
      const cache = await caches.open(SHELL_CACHE);
      try {
        const res = await fetch(req);
        if (res && res.ok) cache.put(req, res.clone()).catch(() => {});
        return res;
      } catch (e) {
        const hit = await cache.match(req);
        if (hit) return hit;
        throw e;
      }
    })());
  }
});
