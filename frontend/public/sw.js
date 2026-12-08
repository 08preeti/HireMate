/* HireMate Service Worker: keeps the installed app usable offline without ever serving stale pages. */
const CACHE_NAME = "hiremate-v3";
const PRECACHE = ["/manifest.json", "/logo192.png", "/logo512.png"];

// Every `respondWith` branch must resolve to a real Response. Returning
// `undefined` (the old behaviour on a cache miss) makes the browser log
// "Failed to convert value to 'Response'" and drops the request.
const offlinePage = () =>
  new Response(
    "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>HireMate — Offline</title></head><body style=\"font-family:system-ui,sans-serif;padding:2rem;text-align:center\"><h1>You are offline</h1><p>Reconnect to the internet and try again.</p></body></html>",
    { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } },
  );

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE).catch(() => {})));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))),
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Only same-origin GETs. The API, map tiles and fonts live on other origins and are never touched.
  if (request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;

  // Next.js build files have content-hashed names, so they never change and can be served from cache.
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      caches
        .match(request)
        .then(
          (cached) =>
            cached ||
            fetch(request).then((response) => {
              if (response.ok) {
                const copy = response.clone();
                caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => {});
              }
              return response;
            }),
        )
        .catch(() => Response.error()),
    );
    return;
  }

  // Everything else (pages, icons): the network first, so a new deploy is picked up at once; the cache only covers being offline.
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok && request.destination !== "") {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => {});
        }
        return response;
      })
      .catch(() =>
        caches.match(request).then(
          (cached) =>
            cached ||
            // Never fall back to a different route's HTML: hydrating the home
            // page for /admin would produce a React hydration mismatch.
            (request.mode === "navigate" ? offlinePage() : Response.error()),
        ),
      ),
  );
});

// Push notifications (future use)
self.addEventListener("push", (event) => {
  const data = event.data?.json() || {};
  event.waitUntil(
    self.registration.showNotification(data.title || "HireMate", {
      body: data.body || "New job available near you!",
      icon: "/logo192.png",
      badge: "/logo192.png",
      data: { url: data.url || "/" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(clients.openWindow(event.notification.data?.url || "/"));
});
