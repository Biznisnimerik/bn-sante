// Kreye pa scripts/build.mjs. Vèsyon an chanje otomatikman lè yon fichye chanje.
const CACHE = 'bnpharma-__VERSION__';
const FILES = __FILES__;
// Si yon sèl fichye pa telechaje, enstalasyon an echwe nèt: pa gen vèsyon mwatye.
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('bnpharma-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('message', (e) => { if (e.data === 'SKIP_WAITING') self.skipWaiting(); });
// Sèlman fichye app la. Done Supabase yo pa janm antre nan cache sa a.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin || /^\/(api|\.well-known)\//.test(url.pathname)) return;
  // OCR (gwo fichye): cache apa ki pa efase lè app la mete ajou; telechaje yon sèl fwa, apre sa mache san entènèt.
  if (url.pathname.includes('/public/vendor/ocr/')) {
    e.respondWith(caches.open('bn-ocr-v1').then(async (cache) => {
      const hit = await cache.match(e.request, { ignoreSearch: true });
      if (hit) return hit;
      const res = await fetch(e.request);
      if (res.ok) cache.put(e.request, res.clone());
      return res;
    }));
    return;
  }
  e.respondWith(caches.open(CACHE).then(async (cache) =>
    (await cache.match(e.request.mode === 'navigate' ? './index.html' : e.request, { ignoreSearch: true, ignoreVary: true })) || fetch(e.request)));
});
