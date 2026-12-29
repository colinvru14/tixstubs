/* Shows notifications in the browser (see api/lib/web-push.php). It does nothing else: no page or file is kept here. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  const sent = event.data ? event.data.json() : {};
  event.waitUntil(
    self.registration.showNotification(sent.title || 'CrowdNote', {
      body: sent.body || '',
      icon: '/logo192.png',
      data: { url: sent.url || '/' },
      silent: Boolean(sent.quiet),
      ...(sent.tag ? { tag: sent.tag, renotify: !sent.quiet } : {}), // in place of the one before it
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data.url, self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (windows) => {
      const open = windows.find((w) => new URL(w.url).origin === self.location.origin);
      if (!open) return self.clients.openWindow(url);
      await open.focus();
      open.postMessage({ open: url }); // the app goes there itself, without loading again
      return undefined;
    }),
  );
});
