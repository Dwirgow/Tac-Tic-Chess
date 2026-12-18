const CACHE_NAME = 'tactic-chess-v1';

const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png'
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
  'www.gstatic.com'
];

// CDN statiques autorisés dans le cache hors-ligne (React, Tailwind, Stockfish, pièces, sons, polices)
const CACHEABLE_CDN_HOSTS = [
  'cdn.tailwindcss.com',
  'cdnjs.cloudflare.com',
  'cdn.jsdelivr.net',
  'raw.githubusercontent.com',
  'fonts.googleapis.com',
  'fonts.gstatic.com',
  'images.chesscomfiles.com',
  'upload.wikimedia.org'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .catch(() => {})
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

  // Laisse passer en direct les APIs dynamiques et les gros CSV (déjà gérés par IndexedDB)
  if (
    NETWORK_ONLY_HOSTS.some((h) => url.hostname.includes(h)) ||
    url.pathname.endsWith('.csv')
  ) {
    return;
  }

  const isSameOrigin = url.origin === self.location.origin;
  const isNavigation = req.mode === 'navigate' || (isSameOrigin && url.pathname.endsWith('.html'));

  // 1. Page principale : Réseau d'abord (mises à jour immédiates), Cache si hors-ligne
  if (isNavigation) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('./index.html', copy));
          }
          return res;
        })
        .catch(() => caches.match('./index.html').then((cached) => cached || caches.match('./')))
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
