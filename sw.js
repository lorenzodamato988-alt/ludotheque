// Fonctionnement hors ligne : l'appli et ses données restent dans le téléphone.
// Pages et code : internet d'abord (pour recevoir les mises à jour), sinon la copie gardée.
// Données (codes, full sets, catalogues) : la copie gardée d'abord.
const VERSION = 'ludo-web-11';
const SHELL = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/app.js', 'js/add.js', 'js/data.js', 'js/db.js', 'js/edit.js', 'js/io.js', 'js/scan.js', 'js/sets.js',
  'js/ss.js', 'js/intro.js', 'js/fiche.js', 'js/filters.js', 'js/ludo.js', 'js/trophies.js', 'js/burst.js', 'js/share.js', 'js/store.js', 'js/ui.js', 'js/util.js', 'lib/zxing.min.js',
  'img/ludo_coucou.webp', 'img/ludo_joie.webp', 'img/ludo_telephone.webp',
  'img/fonds/atari2600.jpg',
  'img/fonds/c64.jpg',
  'img/fonds/dreamcast.jpg',
  'img/fonds/gameboy.jpg',
  'img/fonds/gamecube.jpg',
  'img/fonds/gamegear.jpg',
  'img/fonds/gamewatch.jpg',
  'img/fonds/gba.jpg',
  'img/fonds/gbc.jpg',
  'img/fonds/jaguar.jpg',
  'img/fonds/mastersystem.jpg',
  'img/fonds/megacd.jpg',
  'img/fonds/megadrive.jpg',
  'img/fonds/n64.jpg',
  'img/fonds/neogeo.jpg',
  'img/fonds/nes.jpg',
  'img/fonds/ps2.jpg',
  'img/fonds/ps3.jpg',
  'img/fonds/ps4.jpg',
  'img/fonds/psp.jpg',
  'img/fonds/psvita.jpg',
  'img/fonds/psx.jpg',
  'img/fonds/saturn.jpg',
  'img/fonds/sega32x.jpg',
  'img/fonds/snes.jpg',
  'img/fonds/switch.jpg',
  'img/fonds/wiiu.jpg',
  'img/fonds/xbox.jpg',
  'img/fonds/xbox360.jpg',
  'img/bg_borne.jpg', 'img/bg_pixel.png', 'img/bg_kawaii.jpg', 'img/bg_girly_dark.jpg', 'img/bg_sakura.jpg', 'img/bg_ludo.jpg', 'img/bg_ludo_large.jpg',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-32.png',
  'data/catalog.json', 'data/codes.tsv',
  "data/fullsets/atari2600.json",
  "data/fullsets/c64.json",
  "data/fullsets/dreamcast.json",
  "data/fullsets/extras.json",
  "data/fullsets/gameboy.json",
  "data/fullsets/gamecube.json",
  "data/fullsets/gamegear.json",
  "data/fullsets/gamewatch.json",
  "data/fullsets/gba.json",
  "data/fullsets/gbc.json",
  "data/fullsets/index.json",
  "data/fullsets/jaguar.json",
  "data/fullsets/mastersystem.json",
  "data/fullsets/megacd.json",
  "data/fullsets/megadrive.json",
  "data/fullsets/n64.json",
  "data/fullsets/neogeo.json",
  "data/fullsets/nes.json",
  "data/fullsets/ps2.json",
  "data/fullsets/ps3.json",
  "data/fullsets/ps4.json",
  "data/fullsets/psp.json",
  "data/fullsets/psvita.json",
  "data/fullsets/psx.json",
  "data/fullsets/saturn.json",
  "data/fullsets/sega32x.json",
  "data/fullsets/snes.json",
  "data/fullsets/switch.json",
  "data/fullsets/wiiu.json",
  "data/fullsets/xbox.json",
  "data/fullsets/xbox360.json",
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // relais, images : internet seulement
  if (url.pathname.includes('/video/')) return; // vidéos : Safari les lit par morceaux, on laisse faire le navigateur
  const isData = url.pathname.includes('/data/') || url.pathname.includes('/icons/') || url.pathname.includes('/img/') || url.pathname.includes('/lib/');
  if (isData) {
    e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(r => {
      if (r.ok) { const copy = r.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); }
      return r;
    })));
  } else {
    e.respondWith(fetch(e.request).then(r => {
      if (r.ok) { const copy = r.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); }
      return r;
    }).catch(() => caches.match(e.request).then(hit => hit || caches.match('index.html'))));
  }
});
