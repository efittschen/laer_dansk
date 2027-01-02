/* Service worker: makes the hosted app work offline.
   - The page itself and the word list: newest version from the network, saved copy if offline or slow.
     So replacing index.html or vocab.txt on the server is enough to update the app.
   - The same for the other text files of a language (MORE).
   - Fonts, icons, manifest: saved copy first, refreshed in the background.
   Learning progress is in localStorage; nothing here touches it. */
/* SPRACHE-ANFANG: in jeder Sprache ein anderer Name, später nie ändern */
const APP = 'aprende-espanol';
const MORE = ['talks.txt', 'words.txt']; // weitere Textdateien der Sprache, z. B. 'talks.txt'
/* SPRACHE-ENDE */
const CACHE = APP + '-v1';
const PAGE = './';
const WORDS = 'vocab.txt';
const FILES = [
  PAGE,
  WORDS,
  ...MORE,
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
const SLOW = 3000; // ms to wait for the network before using the saved copy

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
      .then(keys => Promise.all(keys.filter(k => k.startsWith(APP + '-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

/* Fetch from the network and keep good answers for next time. */
async function refresh(url) {
  const res = await fetch(url, { cache: 'no-cache' });
  if (res.ok && !res.redirected) await (await caches.open(CACHE)).put(url, res.clone());
  return res;
}

async function newest(url, net, since) {
  const saved = await caches.match(url, { cacheName: CACHE });
  if (!saved) return net;
  const good = net.then(r => (r.ok && !r.redirected ? r : saved), () => saved);
  return Promise.race([good, new Promise(r => setTimeout(r, Math.max(0, SLOW - (Date.now() - since)), saved))]);
}

/* Opening the page asks for the word list straight away, so the two load side by side
   and together wait no longer than SLOW. */
let words = null;

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const here = url.origin + url.pathname;

  if (e.request.mode === 'navigate') {
    if (here !== abs(PAGE) && here !== abs('index.html')) return;
    const since = Date.now(), net = refresh(abs(PAGE));
    words = { since, net: refresh(abs(WORDS)) };
    e.waitUntil(Promise.allSettled([net, words.net]));
    e.respondWith(newest(abs(PAGE), net, since));
    return;
  }

  if (here === abs(WORDS)) {
    const { since, net } = words || { since: Date.now(), net: refresh(here) };
    words = null;
    e.waitUntil(net.catch(() => {}));
    e.respondWith(newest(here, net, since));
    return;
  }

  if (!FILES.some(f => abs(f) === here)) return;
  const net = refresh(here);
  e.waitUntil(net.catch(() => {}));
  if (MORE.some(f => abs(f) === here)) {
    e.respondWith(newest(here, net, Date.now()));
    return;
  }
  e.respondWith(caches.match(here, { cacheName: CACHE }).then(saved => saved || net));
});
