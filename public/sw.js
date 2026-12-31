/*
 * AZLA service worker. Deliberately small:
 *  - pages, API answers and Supabase or LiveKit traffic are never stored;
 *  - only build files with a hash in their name, the icons and the offline page are cached;
 *  - icons keep their names between releases, so the network is asked first for them.
 */
const CACHE = "azla-v3";
const SHELL = ["/offline.html", "/icons/icon-192.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(names.filter((n) => n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  // Pages always come from the network, so a new deployment is seen at once.
  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(() => caches.match("/offline.html")));
    return;
  }

  if (url.pathname.startsWith("/icons/")) {
    event.respondWith(
      fetch(request).then((response) => {
        if (response.ok) {
          const copy = response.clone();
          event.waitUntil(caches.open(CACHE).then((cache) => cache.put(request, copy)));
        }
        return response;
      }).catch(() => caches.match(request).then((hit) => hit || Response.error())),
    );
    return;
  }

  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      caches.match(request).then((hit) => hit || fetch(request).then((response) => {
        if (response.ok) {
          const copy = response.clone();
          event.waitUntil(caches.open(CACHE).then(async (cache) => {
            await cache.put(request, copy);
            // Old builds are dropped, oldest first, so the cache cannot grow without end.
            const keys = await cache.keys();
            const builds = keys.filter((k) => new URL(k.url).pathname.startsWith("/_next/static/"));
            await Promise.all(builds.slice(0, Math.max(0, builds.length - 120)).map((k) => cache.delete(k)));
          }));
        }
        return response;
      })),
    );
  }
});
