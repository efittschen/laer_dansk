/* Service worker: makes the hosted app work offline.
   - The page itself: newest version from the network, saved copy if offline or slow.
     So replacing index.html on the server is enough to update the app.
   - Fonts, icons, manifest: saved copy first, refreshed in the background.
   Learning progress is in localStorage; nothing here touches it. */
const CACHE = 'laer-dansk-v1';
const PAGE = './';
const FILES = [
  PAGE,
  'manifest.webmanifest',
  'fonts/fira-sans-400.woff2',
  'fonts/fira-sans-500.woff2',
  'fonts/fira-sans-600.woff2',
  'fonts/fira-sans-700.woff2',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png'
];
const SLOW = 3000; // ms to wait for the network before showing the saved page

const abs = p => new URL(p, self.registration.scope).href;

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE)
      .then(c => c.addAll(FILES.map(f => new Request(abs(f), { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('laer-dansk-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

/* Fetch from the network and keep good answers for next time. */
async function refresh(url) {
  const res = await fetch(url, { cache: 'no-cache' });
  if (res.ok && !res.redirected) await (await caches.open(CACHE)).put(url, res.clone());
  return res;
}

async function page(net) {
  const saved = await caches.match(abs(PAGE), { cacheName: CACHE });
  if (!saved) return net;
  const good = net.then(r => (r.ok && !r.redirected ? r : saved), () => saved);
  return Promise.race([good, new Promise(r => setTimeout(r, SLOW, saved))]);
}

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const here = url.origin + url.pathname;

  if (e.request.mode === 'navigate') {
    if (here !== abs(PAGE) && here !== abs('index.html')) return;
    const net = refresh(abs(PAGE));
    e.waitUntil(net.catch(() => {}));
    e.respondWith(page(net));
    return;
  }

  if (!FILES.some(f => abs(f) === here)) return;
  const net = refresh(here);
  e.waitUntil(net.catch(() => {}));
  e.respondWith(caches.match(here, { cacheName: CACHE }).then(saved => saved || net));
});
