// ─── CBT SIMULATOR SERVICE WORKER v2 ─────────────────────────────────────────
// Cache-first strategy for all assets. Updates in background.
const CACHE = "cbt-v2";

// All external assets the app needs — cached on first fetch
const PRECACHE_URLS = [
  "./",
  "./index.html",
  "./manifest.json",
  "https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/katex.min.css",
  "https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/katex.min.js",
  "https://unpkg.com/react@18/umd/react.production.min.js",
  "https://unpkg.com/react-dom@18/umd/react-dom.production.min.js",
  "https://unpkg.com/@babel/standalone/babel.min.js",
];

// ── Install: cache shell immediately ─────────────────────────────────────────
self.addEventListener("install", e => {
  self.skipWaiting(); // activate immediately
  e.waitUntil(
    caches.open(CACHE).then(cache =>
      // Cache what we can; don't fail install if CDN is unreachable
      Promise.allSettled(
        PRECACHE_URLS.map(url =>
          cache.add(url).catch(err => console.warn("[SW] Failed to precache:", url, err))
        )
      )
    )
  );
});

// ── Activate: remove old caches ───────────────────────────────────────────────
self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys.filter(k => k !== CACHE).map(k => {
          console.log("[SW] Deleting old cache:", k);
          return caches.delete(k);
        })
      )
    ).then(() => self.clients.claim()) // take control of all open tabs
  );
});

// ── Fetch: cache-first, network fallback ─────────────────────────────────────
self.addEventListener("fetch", e => {
  // Only handle GET requests
  if (e.request.method !== "GET") return;

  // Skip chrome-extension and non-http requests
  const url = e.request.url;
  if (!url.startsWith("http")) return;

  e.respondWith(
    caches.match(e.request).then(cached => {
      if (cached) {
        // Serve from cache immediately; revalidate in background
        revalidate(e.request);
        return cached;
      }
      // Not in cache — fetch from network and cache for next time
      return fetchAndCache(e.request);
    }).catch(() => {
      // Network + cache both failed — return offline fallback for navigation
      if (e.request.mode === "navigate") {
        return caches.match("./index.html");
      }
      return new Response("Offline", { status: 503, statusText: "Service Unavailable" });
    })
  );
});

// Fetch from network and add to cache (silently fails if network is down)
function fetchAndCache(request) {
  return fetch(request).then(response => {
    // Only cache successful, non-opaque responses
    if (!response || response.status !== 200 || response.type === "error") {
      return response;
    }
    const clone = response.clone();
    caches.open(CACHE).then(cache => cache.put(request, clone)).catch(() => {});
    return response;
  });
}

// Background revalidation — update cache without blocking the response
function revalidate(request) {
  fetchAndCache(request).catch(() => {}); // silent — we already served from cache
}

// ── Message handler: force update ────────────────────────────────────────────
self.addEventListener("message", e => {
  if (e.data === "SKIP_WAITING") self.skipWaiting();
  if (e.data === "CLEAR_CACHE") {
    caches.delete(CACHE).then(() => {
      e.ports[0] && e.ports[0].postMessage("CACHE_CLEARED");
    });
  }
});
