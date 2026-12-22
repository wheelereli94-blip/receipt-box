// Receipt Box service worker: lets the app open with no signal and be installed.
// Bump CACHE_VERSION whenever any file in APP_SHELL changes, so phones pick up the update.
// Paths are relative so the app works from any folder (for example /receipt-box/ on GitHub Pages).

const CACHE_VERSION = 'v10';
const CACHE_NAME = `receipt-box-${CACHE_VERSION}`;

const APP_SHELL = [
  './',
  'index.html',
  'styles.css',
  'manifest.webmanifest',
  'privacy.html',
  'js/app.js',
  'js/db.js',
  'js/gemini.js',
  'js/image.js',
  'js/logic.js',
  'js/report-link.js',
  'js/by5-link.js',
  'js/config.js',
  'js/track.js',
  'js/errors.js',
  'js/referral.js',
  'js/webhook.js',
  'js/embed.js',
  'js/embed-early.js',
  'js/extras.js',
  'js/onboarding.js',
  'js/keyhelp.js',
  'js/freetries.js',
  'embed.html',
  'llms.txt',
  'sitemap.xml',
  'js/share.js',
  'js/cta.js',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
];

// Never cache calls to Google Gemini: they carry the visitor's key and photo.
const NETWORK_ONLY_HOSTS = ['generativelanguage.googleapis.com'];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(APP_SHELL.map((path) => new Request(path, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names
      .filter((n) => n.startsWith('receipt-box-') && n !== CACHE_NAME)
      .map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (NETWORK_ONLY_HOSTS.includes(url.hostname)) return; // straight to the network, never cached
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    // Page loads (including ones with ?query or #hash) get the cached app page.
    const cached = req.mode === 'navigate'
      ? (await cache.match(req, { ignoreSearch: true })) || (await cache.match('./'))
      : await cache.match(req);
    if (cached) return cached;
    try {
      return await fetch(req);
    } catch (e) {
      if (req.mode === 'navigate') {
        const shell = await cache.match('index.html');
        if (shell) return shell;
      }
      throw e;
    }
  })());
});
