// Nur die App-Hülle, immer zuerst aus dem Netz. Wetter- und Lawinendaten werden nie zwischengespeichert.
const N = 'radar-3';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(clients.claim()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.includes('/daten/')) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const k = r.clone(); caches.open(N).then(c => c.put(e.request, k)); } return r; }).catch(() => caches.match(e.request)));
});
