// Rete prima di tutto; la copia salvata serve solo quando manca la connessione.
const CACHE = "space-v7";
const FILES = ["./", "manifest.webmanifest", "css/style.css", "css/img/earth_bg.jpg", "data/sky.json", "icons/icon-192.png", "vendor/leaflet/leaflet.js", "vendor/leaflet/leaflet.css", "vendor/satellite/satellite.min.js", "vendor/astronomy/astronomy.browser.min.js", "js/config.js", "js/app.js", "js/nasa.js", "js/extra.js", "js/more.js", "js/place.js", "js/starmap.js", "js/explore.js"];
self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)));
});
self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => clients.claim()));
});
self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || new URL(request.url).origin !== location.origin) return;
  event.respondWith(
    fetch(request).then((response) => {
      if (response.ok) {
        const copy = response.clone();
        event.waitUntil(caches.open(CACHE).then((c) => c.put(request, copy)));
      }
      return response;
    }).catch(async () => (await caches.match(request)) ?? Response.error())
  );
});

self.addEventListener("push", (event) => {
  const data = event.data?.json() ?? {};
  event.waitUntil(self.registration.showNotification(data.title ?? "Space Dashboard",
    { body: data.body, icon: "icons/icon-192.png" }));
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(clients.openWindow("./"));
});
