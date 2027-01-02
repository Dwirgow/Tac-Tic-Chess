const CACHE_NAME = 'tactic-chess-v3';

const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './privacy.html',
  './icon-192.png',
  './icon-512.png'
];

// Scripts critiques pré-chargés dès l'installation pour le mode hors-ligne Android
const PRECACHE_CDNS = [
  'https://cdn.tailwindcss.com',
  'https://cdnjs.cloudflare.com/ajax/libs/react/18.2.0/umd/react.production.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/react-dom/18.2.0/umd/react-dom.production.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/babel-standalone/7.23.6/babel.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/chess.js/0.10.3/chess.min.js'
];

// Domaines dynamiques à ne jamais mettre en cache (Firebase, API Chess.com, relais CORS)
const NETWORK_ONLY_HOSTS = [
  'api.chess.com',
  'api.allorigins.win',
  'corsproxy.io',
  'firestore.googleapis.com',
  'identitytoolkit.googleapis.com',
  'securetoken.googleapis.com',
  'firebaseinstallations.googleapis.com',
  'www.gstatic.com',
  'registry.npmjs.org'
];

// CDN statiques autorisés dans le cache hors-ligne (React, Tailwind, Stockfish WASM, pièces, sons, polices)
const CACHEABLE_CDN_HOSTS = [
  'cdn.tailwindcss.com',
  'cdnjs.cloudflare.com',
  'cdn.jsdelivr.net',
  'unpkg.com',
  'raw.githubusercontent.com',
  'fonts.googleapis.com',
  'fonts.gstatic.com',
  'upload.wikimedia.org'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(async (cache) => {
        await Promise.allSettled(APP_SHELL.map((url) => cache.add(url)));
        await Promise.allSettled(
          PRECACHE_CDNS.map((url) =>
            fetch(url, { mode: 'cors' })
              .then((res) => (res && res.ok ? cache.put(url, res) : null))
              .catch(() => null)
          )
        );
      })
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try {
    url = new URL(req.url);
  } catch (e) {
    return;
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  // Laisse passer en direct les APIs dynamiques, assetlinks.json et les gros CSV (gérés par IndexedDB)
  if (
    NETWORK_ONLY_HOSTS.some((h) => url.hostname.includes(h)) ||
    url.pathname.endsWith('.csv') ||
    url.pathname.includes('/.well-known/')
  ) {
    return;
  }

  const isSameOrigin = url.origin === self.location.origin;
  const isNavigation = req.mode === 'navigate' || (isSameOrigin && url.pathname.endsWith('.html'));

  // 1. Pages HTML : Réseau d'abord (mises à jour immédiates), Cache si hors-ligne
  if (isNavigation) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() =>
          caches.match(req)
            .then((cached) => cached || caches.match('./index.html'))
            .then((cached) => cached || caches.match('./'))
        )
    );
    return;
  }

  // 2. Fichiers locaux et CDN statiques : Cache immédiat + mise à jour silencieuse
  const isCacheableCdn = CACHEABLE_CDN_HOSTS.some((h) => url.hostname.includes(h));
  if (isSameOrigin || isCacheableCdn) {
    event.respondWith(
      caches.match(req).then((cached) => {
        const networkFetch = fetch(req)
          .then((res) => {
            if (res && (res.status === 200 || res.type === 'opaque')) {
              const copy = res.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
            }
            return res;
          })
          .catch(() => cached);

        return cached || networkFetch;
      })
    );
  }
});
