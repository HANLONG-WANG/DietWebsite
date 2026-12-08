// Private journal shell, scoped to this origin. API data and images use their own
// access checks. Cache only the shell and its build-addressed, same-origin assets.
const shellCache = "daily-balance-shell-v1";
const isAsset = (url) =>
  url.origin === self.location.origin &&
  url.pathname.startsWith("/_next/static/");
self.addEventListener("install", (event) =>
  event.waitUntil(self.skipWaiting()),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(self.clients.claim()),
);
self.addEventListener("message", (event) => {
  if (
    event.data?.type !== "cache-journal" ||
    !event.source ||
    new URL(event.source.url).origin !== self.location.origin
  )
    return;
  event.waitUntil(
    (async () => {
      const cache = await caches.open(shellCache);
      const response = await fetch("/", { cache: "no-store" });
      if (!response.ok || response.redirected) return;
      await cache.addAll(
        event.data.assets.filter((value) => isAsset(new URL(value))),
      );
      await cache.put("/", response);
    })(),
  );
});
self.addEventListener("fetch", (event) => {
  const req = event.request,
    url = new URL(req.url);
  if (url.origin !== self.location.origin || req.method !== "GET") return;
  if (url.pathname === "/signout-with-chatgpt") {
    event.waitUntil(caches.delete(shellCache));
    return;
  }
  if (req.mode === "navigate" && url.pathname === "/") {
    event.respondWith(
      fetch(req).catch(async (error) => {
        const cached = await caches.match("/", { cacheName: shellCache });
        if (cached) return cached;
        throw error;
      }),
    );
  } else if (isAsset(url))
    event.respondWith(
      (async () => {
        const cache = await caches.open(shellCache),
          cached = await cache.match(req);
        if (cached) return cached;
        const response = await fetch(req);
        if (response.ok) await cache.put(req, response.clone());
        return response;
      })(),
    );
});
