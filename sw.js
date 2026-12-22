// サービスワーカー：画面のファイルを端末に置いて、電波がなくても作れるようにする
// VERSION は js/version.js とそろえる（上げると古いキャッシュが消える）
const VERSION = '0.2.0';
const CACHE = `o1dr-${VERSION}`, FONTS = 'o1dr-fonts';
const FILES = [
  './', 'index.html', 'css/style.css', 'icon.svg', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/apple-180.png', 'vendor/mp4-muxer.mjs',
  ...['app', 'cloud', 'config', 'editor', 'exporter', 'finish', 'music', 'photo', 'player', 'pwa', 'render', 'sky', 'store', 'util', 'version'].map(f => `js/${f}.js`),
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  // 同じ github.io にあるほかのサイトのキャッシュは消さない
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('o1dr-') && k !== CACHE && k !== FONTS).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  // 書体は一度読んだものを使いまわす
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(caches.open(FONTS).then(async c => {
      const hit = await c.match(e.request); if (hit) return hit;
      const r = await fetch(e.request); if (r.ok) c.put(e.request, r.clone()); return r;
    }));
    return;
  }
  // 自分のファイルは、つながるときは最新、だめなら端末のもの。公開データの通信にはさわらない
  if (url.origin !== location.origin || !url.pathname.startsWith(new URL('./', self.registration.scope).pathname)) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => {
    if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, copy))); }
    return r;
  }).catch(async () => (await caches.match(e.request, { ignoreSearch: true })) || (e.request.mode === 'navigate' ? caches.match('index.html') : Response.error())));
});
