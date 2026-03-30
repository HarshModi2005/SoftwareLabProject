// Service Worker for Offline-First PWA caching (production build uses /assets/* — populated on first load via SWR below)
const CACHE_NAME = 'hospital-pwa-v4';
const PRECACHE_URLS = ['/', '/index.html', '/manifest.json'];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.all(
        PRECACHE_URLS.map((url) =>
          cache.add(url).catch(() => {
            /* avoid failed precache blocking install */
          })
        )
      )
    )
  );
  // Activate immediately for updates
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  // Clean up older caches
  event.waitUntil(
    caches.keys().then(keyList =>
      Promise.all(keyList.map(key => {
        if (key !== CACHE_NAME) {
          return caches.delete(key);
        }
      }))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', event => {
  // Navigation fallback to index.html (SPA)
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request).catch(() => caches.match('/index.html'))
    );
    return;
  }

  // API calls - Network First, fall back to offline response
  if (event.request.url.includes('/api/')) {
    event.respondWith(
        fetch(event.request).catch(() => {
            // Return cached data if available for GET requests
            if (event.request.method === 'GET') {
              return caches.match(event.request).then(cached => {
                return cached || new Response(JSON.stringify({ error: 'offline' }), {
                  headers: { 'Content-Type': 'application/json' }
                });
              });
            }
            return new Response(JSON.stringify({ error: 'offline' }), { 
                headers: { 'Content-Type': 'application/json' } 
            });
        })
    );
    return;
  }

  // Assets - Stale While Revalidate
  event.respondWith(
    caches.match(event.request).then(cachedResponse => {
      const fetchPromise = fetch(event.request).then(networkResponse => {
        caches.open(CACHE_NAME).then(cache => cache.put(event.request, networkResponse.clone()));
        return networkResponse;
      });
      return cachedResponse || fetchPromise;
    })
  );
});
