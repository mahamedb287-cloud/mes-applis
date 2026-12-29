// Garde la page en mémoire pour qu'elle s'ouvre même sans connexion. Les données n'y passent pas.
const BOITE = 'appli-1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const cle = u.origin + u.pathname;
  e.respondWith((async () => {
    const boite = await caches.open(BOITE + self.registration.scope);
    try {
      const r = await fetch(e.request, { signal: AbortSignal.timeout(6000) });
      if (r.ok) e.waitUntil(boite.put(cle, r.clone()));
      return r;
    } catch (err) {
      const r = await boite.match(cle);
      if (r) return r;
      throw err;
    }
  })());
});
