self.addEventListener('push', (event) => {
  let payload = {
    title: 'Peri Peri Chicken Tofo',
    body: 'Novo alerta recebido!',
    url: '/',
    tag: `periperi-alert-${Date.now()}`,
  };
  try {
    if (event.data) {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    }
  } catch {
    if (event.data) {
      payload.body = event.data.text();
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      vibrate: [320, 100, 320, 100, 500],
      silent: false,
      requireInteraction: true,
      renotify: true,
      tag: payload.tag || `periperi-alert-${Date.now()}`,
      timestamp: Date.now(),
      data: { url: payload.url || '/' },
    })
  );
});

self.addEventListener('message', (event) => {
  if (!event.data || event.data.type !== 'SHOW_BG_NOTIFICATION') return;
  const payload = event.data.payload || {};
  event.waitUntil(
    self.registration.showNotification(payload.title || 'Peri Peri Chicken Tofo', {
      body: payload.body || '',
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      vibrate: payload.urgent
        ? [350, 100, 350, 100, 500]
        : [180, 80, 220],
      silent: false,
      requireInteraction: Boolean(payload.urgent),
      renotify: true,
      tag: payload.tag || `periperi-${Date.now()}`,
      timestamp: Date.now(),
      data: { url: payload.url || '/' },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          client.focus();
          if ('navigate' in client && targetUrl && targetUrl !== '/') {
            return client.navigate(targetUrl).catch(() => client);
          }
          return client;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
