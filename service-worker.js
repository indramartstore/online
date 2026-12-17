/* INDRA MART PWA service worker
 * Cache only the app shell. Supabase/API requests are always network-only.
 */
const CACHE_NAME = "indra-mart-no-auto-checkout-20261217-3";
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
  "./indra-mart-192.png",
  "./indra-mart-512.png",
  "./indra-mart-maskable-512.png",
  "./upi-qr.png",
  "./images/fruits-shared.jpg",
  "./images/vegetables-shared.jpg",
  "./category-photos/atta-rice-dal.webp",
  "./category-photos/baby-care.webp",
  "./category-photos/bakery-biscuits.webp",
  "./category-photos/bath-body.webp",
  "./category-photos/chips-namkeen.webp",
  "./category-photos/cleaners-repellents.webp",
  "./category-photos/dairy.webp",
  "./category-photos/drinks-juices.webp",
  "./category-photos/dry-fruits-cereals.webp",
  "./category-photos/electronics.webp",
  "./category-photos/feminine-hygiene.webp",
  "./category-photos/fruits-vegetables.webp",
  "./category-photos/hair.webp",
  "./category-photos/home-lifestyle.webp",
  "./category-photos/ice-cream.webp",
  "./category-photos/instant-food.webp",
  "./category-photos/oil-ghee-masala.webp",
  "./category-photos/sauces-spreads.webp",
  "./category-photos/sexual-wellness.webp",
  "./category-photos/skin-face.webp",
  "./category-photos/stationery-games.webp",
  "./category-photos/sweets-chocolates.webp",
  "./category-photos/tea-coffee-milk-drinks.webp"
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
