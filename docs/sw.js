// Service Worker for 개발자의칵테일 (Developer's Cocktail) PWA
// Enables offline launch on iOS Safari "Add to Home Screen" & mobile browsers
// while always fetching the latest recipes/UI when online.

const CACHE_VERSION = 'dev-cocktail-pwa-v13';

const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './vendor/marked.min.js',
  './bundled-db.js',
  './db-manifest.json',
  './bundled-recipes.js',
  './recipes-manifest.json',
  './images/app-icon-192.png',
  './images/app-icon-512.png',
  './images/app-icon.svg',
  './images/recipes/amaretto-sour-hero.svg',
  './images/recipes/amaretto-stone-sour-hero.svg',
  './images/recipes/balalaika-hero.svg',
  './images/recipes/bay-breeze-hero.jpg',
  './images/recipes/bees-knees-hero.jpg',
  './images/recipes/black-russian-hero.svg',
  './images/recipes/bloody-mary-hero.svg',
  './images/recipes/cable-car-hero.svg',
  './images/recipes/calvados-cocktail-hero.svg',
  './images/recipes/calvados-collins-hero.jpg',
  './images/recipes/calvados-mojito-hero.jpg',
  './images/recipes/calvados-mule-hero.jpg',
  './images/recipes/calvados-sidecar-hero.svg',
  './images/recipes/calvados-tonic-hero.jpg',
  './images/recipes/cantarito-hero.svg',
  './images/recipes/cointreau-fizz-hero.svg',
  './images/recipes/cointreau-mule-hero.svg',
  './images/recipes/cosmopolitan-hero.svg',
  './images/recipes/cuba-libre-hero.jpg',
  './images/recipes/cuba-libre-step.svg',
  './images/recipes/daiquiri-hero.svg',
  './images/recipes/dirty-shirley-hero.jpg',
  './images/recipes/disaronno-fizz-hero.svg',
  './images/recipes/el-diablo-hero.svg',
  './images/recipes/french-75-hero.svg',
  './images/recipes/french-connection-hero.svg',
  './images/recipes/fuzzy-navel-hero.jpg',
  './images/recipes/gin-basil-smash-hero.svg',
  './images/recipes/gin-fizz-hero.svg',
  './images/recipes/gin-tonic-hero.svg',
  './images/recipes/godfather-hero.svg',
  './images/recipes/godfather-step.svg',
  './images/recipes/gold-rush-hero.svg',
  './images/recipes/highball-hero.svg',
  './images/recipes/highball-step.svg',
  './images/recipes/honeymoon-hero.svg',
  './images/recipes/hot-toddy-hero.svg',
  './images/recipes/irish-coffee-hero.svg',
  './images/recipes/john-daly-hero.jpg',
  './images/recipes/juan-collins-hero.svg',
  './images/recipes/kahlua-milk-hero.svg',
  './images/recipes/kahlua-sour-hero.svg',
  './images/recipes/long-island-iced-tea-hero.jpg',
  './images/recipes/lynchburg-lemonade-hero.jpg',
  './images/recipes/mai-tai-hero.svg',
  './images/recipes/manhattan-hero.svg',
  './images/recipes/margarita-hero.svg',
  './images/recipes/matador-hero.svg',
  './images/recipes/mint-julep-hero.svg',
  './images/recipes/mojito-hero.svg',
  './images/recipes/mojito-step.svg',
  './images/recipes/moscow-mule-hero.jpg',
  './images/recipes/negroni-hero.jpg',
  './images/recipes/old-fashioned-hero.svg',
  './images/recipes/paloma-hero.jpg',
  './images/recipes/peach-crush-hero.svg',
  './images/recipes/peach-crush-step.svg',
  './images/recipes/pegu-club-hero.svg',
  './images/recipes/pina-colada-hero.jpg',
  './images/recipes/pineapple-daiquiri-hero.svg',
  './images/recipes/ranch-water-hero.jpg',
  './images/recipes/rum-collins-hero.jpg',
  './images/recipes/rum-punch-hero.svg',
  './images/recipes/salty-dog-hero.svg',
  './images/recipes/sea-breeze-hero.svg',
  './images/recipes/sex-on-the-beach-hero.svg',
  './images/recipes/sex-on-the-beach-step.svg',
  './images/recipes/southside-hero.svg',
  './images/recipes/tequila-sour-hero.svg',
  './images/recipes/tequila-sunrise-hero.jpg',
  './images/recipes/vodka-collins-hero.svg',
  './images/recipes/vodka-sour-hero.svg',
  './images/recipes/vodka-tonic-hero.svg',
  './images/recipes/whiskey-sour-hero.svg',
  './images/recipes/whisky-apple-hero.jpg',
  './images/recipes/white-lady-hero.svg',
  './images/recipes/xyz-between-the-sheets-hero.svg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) =>
      Promise.allSettled(
        CORE_ASSETS.map((url) =>
          cache.add(new Request(url, { cache: 'reload' })).catch(() => null)
        )
      )
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_VERSION)
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

const RUNTIME_CDN_HOSTS = new Set([
  'fonts.googleapis.com',
  'fonts.gstatic.com',
  'cdnjs.cloudflare.com'
]);

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Never intercept GitHub API / raw update checks
  if (url.hostname === 'api.github.com' || url.hostname === 'raw.githubusercontent.com') {
    return;
  }

  // Same-origin requests
  if (url.origin === self.location.origin) {
    const isNavigation = req.mode === 'navigate' || url.pathname.endsWith('/') || url.pathname.endsWith('/index.html');
    const isDynamicData = url.pathname.endsWith('.js') || url.pathname.endsWith('.json') || url.pathname.endsWith('.html');

    if (isNavigation || isDynamicData) {
      // Network-first bypassing HTTP max-age disk cache so newly deployed Pages bundles apply immediately
      event.respondWith(
        fetch(new Request(req, { cache: 'no-cache' }))
          .then((res) => {
            if (res && res.ok && res.type !== 'opaque') {
              const copy = res.clone();
              // Store under clean pathname key so query-busted URLs (?v=..., ?t=...) match offline too
              const cleanUrl = new URL(url.pathname, url.origin).href;
              caches.open(CACHE_VERSION).then((cache) => {
                cache.put(cleanUrl, copy).catch(() => {});
              });
            }
            return res;
          })
          .catch(async () => {
            const cache = await caches.open(CACHE_VERSION);
            const cached = await cache.match(req, { ignoreSearch: true });
            if (cached) return cached;
            if (isNavigation) {
              const fallback = await cache.match('./index.html', { ignoreSearch: true });
              if (fallback) return fallback;
            }
            return new Response('Offline', { status: 503, statusText: 'Offline' });
          })
      );
      return;
    }

    // Images & static assets: cache-first with background refresh (stale-while-revalidate)
    event.respondWith(
      caches.open(CACHE_VERSION).then(async (cache) => {
        const cached = await cache.match(req, { ignoreSearch: true });
        const networkPromise = fetch(req)
          .then((res) => {
            if (res && res.ok) {
              const cleanUrl = new URL(url.pathname, url.origin).href;
              cache.put(cleanUrl, res.clone()).catch(() => {});
            }
            return res;
          })
          .catch(() => null);

        return cached || (await networkPromise) || new Response('', { status: 404 });
      })
    );
    return;
  }

  // External fonts / FontAwesome CDN: stale-while-revalidate so icons & fonts stay crisp offline
  if (RUNTIME_CDN_HOSTS.has(url.hostname)) {
    event.respondWith(
      caches.open(CACHE_VERSION).then(async (cache) => {
        const cached = await cache.match(req);
        const networkPromise = fetch(req)
          .then((res) => {
            if (res && (res.ok || res.type === 'opaque')) {
              cache.put(req, res.clone()).catch(() => {});
            }
            return res;
          })
          .catch(() => null);

        return cached || (await networkPromise) || new Response('', { status: 503 });
      })
    );
  }
});
