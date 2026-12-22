// Receipt Box service worker: lets the app open with no signal and be installed.
// Bump CACHE_VERSION whenever any file in APP_SHELL changes, so phones pick up the update.
// Paths are relative so the app works from any folder (for example /receipt-box/ on GitHub Pages).

const CACHE_VERSION = 'v11';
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

  // Fresh files when online, so an update shows on the very next visit; the saved copy when offline.
  // Page loads are fetched and saved without their ?query, so it never leaves the device.
  const page = req.mode === 'navigate';
  const key = page ? url.origin + url.pathname : req;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    try {
      const res = await fetch(key);
      if (res.ok && res.type === 'basic') cache.put(key, res.clone()).catch(() => { /* storage full */ });
      return res;
    } catch (e) {
      const saved = (await cache.match(key, { ignoreSearch: page })) || (page && (await cache.match('./')));
      if (saved) return saved;
      throw e;
    }
  })());
});
