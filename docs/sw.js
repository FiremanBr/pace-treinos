// Service worker do Pace: recebe as notificações da análise de cada corrida.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { corpo: e.data ? e.data.text() : '' }; }
  const titulo = d.titulo || 'Pace · nova corrida';
  e.waitUntil(self.registration.showNotification(titulo, {
    body: d.corpo || 'Sua corrida foi analisada.',
    icon: 'icon-192.png',
    badge: 'badge-96.png',
    tag: d.tag || 'pace-corrida',
    renotify: true,
    data: { url: d.url || './' },
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const alvo = new URL(e.notification.data?.url || './', self.registration.scope).href;
  e.waitUntil((async () => {
    const abas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of abas) {
      if (c.url.startsWith(self.registration.scope)) {
        await c.focus();
        c.postMessage({ tipo: 'abrir', url: alvo });
        return;
      }
    }
    await self.clients.openWindow(alvo);
  })());
});
