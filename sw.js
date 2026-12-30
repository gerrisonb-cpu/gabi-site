/* GABI service worker.
   Documents are network-first and revalidated, so a newly published page — including
   a new Green Brief — is shown while the visitor is online. A copy is stored only
   as an offline fallback. Publishing HTML does not require a service-worker change.
   Static assets are stale-while-revalidate. CSS and JS already carry a ?v= query,
   so a publish that bumps it is a new cache key.
   Cross-origin requests (analytics, the sign-up endpoint) and non-GET requests
   are not intercepted.
   Bump CACHE when this strategy changes. Activation deletes every other cache. */
var CACHE = "gabi-v2";
var PRECACHE = [
  "/",
  "/offline.html",
  "/assets/css/site.css?v=21",
  "/assets/js/signup.js?v=4",
  "/assets/css/fonts.css?v=5",
  "/assets/js/page-scroll.js?v=2",
  "/assets/js/theme.js?v=4",
  "/assets/fonts/jost-normal-latin.woff2",
  "/assets/fonts/jost-normal-latin-ext.woff2",
  "/assets/fonts/literata-normal-latin.woff2",
  "/assets/fonts/literata-normal-latin-ext.woff2",
  "/assets/fonts/literata-italic-latin.woff2",
  "/assets/fonts/literata-italic-latin-ext.woff2",
  "/assets/img/gabi-logo-240.png?v=2",
  "/assets/img/gabi-logo-240.webp?v=2",
  "/assets/img/gabi-logo-480.png?v=2",
  "/assets/img/gabi-logo-480.webp?v=2",
  "/assets/img/favicon-32.png",
  "/favicon.ico",
  "/apple-touch-icon.png",
  "/assets/img/icon-192.png",
  "/assets/img/icon-512.png",
  "/assets/img/icon-maskable-192.png",
  "/assets/img/icon-maskable-512.png"
];

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      return cache.addAll(PRECACHE);
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (key) {
        return key !== CACHE;
      }).map(function (key) {
        return caches.delete(key);
      }));
    }).then(function () {
      return self.clients.claim();
    })
  );
});

function isDocument(request) {
  if (request.mode === "navigate") return true;
  if (request.destination === "document") return true;
  var accept = request.headers.get("accept") || "";
  return accept.indexOf("text/html") !== -1;
}

function isStaticAsset(url) {
  return /\.(?:css|js|mjs|png|jpe?g|webp|gif|svg|ico|woff2)$/i.test(url.pathname);
}

/* Cache Storage rejects Request objects whose mode is "navigate", and a Vary
   header on GitHub Pages responses can make a later match miss. Store and
   look up a plain same-origin GET for the URL. */
function cacheKey(request) {
  return new Request(request.url, { credentials: "same-origin" });
}

function store(request, response) {
  if (!response || !response.ok || response.type !== "basic" || response.redirected) return;
  var copy = response.clone();
  caches.open(CACHE).then(function (cache) {
    return cache.put(cacheKey(request), copy);
  }).catch(function () {});
}

function fromCache(request) {
  return caches.match(cacheKey(request), { ignoreVary: true });
}

function networkFirst(request) {
  return fetch(request.url, { cache: "no-cache", credentials: "same-origin" }).then(function (fresh) {
    store(request, fresh);
    return fresh;
  }).catch(function () {
    return fromCache(request).then(function (cached) {
      if (cached) return cached;
      return caches.match("/offline.html").then(function (offline) {
        return offline || Response.error();
      });
    });
  });
}

function staleWhileRevalidate(request) {
  return caches.open(CACHE).then(function (cache) {
    return cache.match(cacheKey(request), { ignoreVary: true }).then(function (cached) {
      var network = fetch(request).then(function (fresh) {
        store(request, fresh);
        return fresh;
      }).catch(function () {
        return cached || Response.error();
      });
      return cached || network;
    });
  });
}

self.addEventListener("fetch", function (event) {
  var request = event.request;
  if (request.method !== "GET") return;
  var url;
  try {
    url = new URL(request.url);
  } catch (err) {
    return;
  }
  if (url.origin !== self.location.origin) return;
  if (url.pathname === "/sw.js") return;

  if (isDocument(request)) {
    event.respondWith(networkFirst(request));
    return;
  }
  if (isStaticAsset(url)) {
    event.respondWith(staleWhileRevalidate(request));
  }
});
