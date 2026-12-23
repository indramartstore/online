/* INDRA MART PWA service worker
 * Cache only the app shell. Supabase/API requests are always network-only.
 */
const CACHE_NAME = "indra-mart-category-photo-sync-20261223-1";
const APP_SHELL = [
  "./",
  "./index.html",
  "./style.css",
  "./admin.css",
  "./app.js",
  "./admin.js",
  "./products.js",
  "./mrp-prices.js",
  "./config.js",
  "./policies.html",
  "./manifest.json",
  "./apple-touch-icon.png",
  "./favicon.ico",
  "./favicon-16.png",
  "./favicon-32.png",
  "./favicon-48.png",
  "./pwa-192x192.png",
  "./pwa-512x512.png",
  "./upi-qr.png",
  "./fruits-shared.jpg",
  "./vegetables-shared.jpg",
  "./atta-rice-dal.webp",
  "./dairy.webp",
  "./oil-ghee-masala.webp",
  "./chips-namkeen.webp",
  "./stationery-games.webp",
  "./drinks-juices.webp",
  "./dry-fruits-cereals.webp",
  "./ice-cream.webp",
  "./instant-food.webp",
  "./electronics.webp",
  "./sexual-wellness.webp",
  "./bath-body.webp",
  "./bakery-biscuits.webp",
  "./hair.webp",
  "./cleaners-repellents.webp",
  "./tea-coffee-milk-drinks.webp",
  "./sauces-spreads.webp",
  "./fruits-vegetables.webp",
  "./sweets-chocolates.webp",
  "./feminine-hygiene.webp",
  "./home-lifestyle.webp",
  "./skin-face.webp",
  "./baby-care.webp"
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key.startsWith("indra-mart-") && key !== CACHE_NAME).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.includes("/rest/v1/") || url.pathname.includes("/auth/") || url.pathname.includes("/storage/")) return;

  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(() => caches.match("./index.html")));
    return;
  }

  event.respondWith(
    caches.match(request).then(cached => {
      if (cached) return cached;
      return fetch(request).then(response => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
        }
        return response;
      });
    })
  );
});
