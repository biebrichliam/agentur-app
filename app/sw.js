// Nur die Oberfläche wird gespeichert, niemals Kundendaten.
const CACHE = 'app-8', SHELL = ['/app/', '/app/app.css', '/app/app.js', '/app/glas.js', '/app/icon-192.png', '/vendor/archivo-latin-standard-normal.woff2'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL))); self.skipWaiting(); });
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== CACHE).map((x) => caches.delete(x)))).then(() => clients.claim())));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !SHELL.includes(u.pathname)) return;
  e.respondWith(fetch(e.request).then((r) => { if (r.ok) { const k = r.clone(); caches.open(CACHE).then((c) => c.put(u.pathname, k)); } return r; }).catch(() => caches.match(u.pathname)));
});
self.addEventListener('push', (e) => { let d = {}; try { d = e.data.json(); } catch {} e.waitUntil(self.registration.showNotification(d.title || 'Neuigkeit', { body: d.body, icon: '/app/icon-192.png', badge: '/app/icon-192.png', data: d.url })); });
self.addEventListener('notificationclick', (e) => {
  e.notification.close(); const url = new URL(e.notification.data || '/app/', location.origin); if (url.origin !== location.origin) return;
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then((w) => { const o = w.find((x) => x.url.includes('/app/')); return o ? o.navigate(url.href).then((x) => (x || o).focus()) : clients.openWindow(url.href); }));
});
