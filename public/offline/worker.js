// Increment this version whenever the offline reader's static assets change.
const CACHE = "tengo-offline-reader-v11";
const ASSETS = ["/offline/index.html", "/offline/style.css", "/offline/study.js", "/offline/pack-store.js", "/offline/manifest.webmanifest", "/tengo-apple-touch.png", "/tengo-icon-192.png", "/tengo-icon-512.png"];

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const files = await Promise.all(ASSETS.map(async path => {
      const request = new Request(new URL(path, self.location.origin), {cache: "reload", credentials: "omit"});
      const response = await fetch(request);
      const type = response.headers.get("Content-Type") ?? "";
      const expected = path.endsWith(".html") ? /text\/html/i :
        path.endsWith(".css") ? /text\/css/i :
        path.endsWith(".webmanifest") ? /application\/(?:manifest\+json|json)/i :
        path.endsWith(".png") ? /image\/png/i : /javascript|ecmascript/i;
      if (!response.ok || response.redirected || !expected.test(type)) throw new Error("Offline asset unavailable");
      return {request, response};
    }));
    await Promise.all(files.map(({request,response}) => cache.put(request,response)));
    await self.skipWaiting();
  })());
});
self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith("tengo-offline-reader-") && name !== CACHE).map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});
self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || url.search || !ASSETS.includes(url.pathname)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    return await cache.match(url.pathname) || fetch(request);
  })());
});
