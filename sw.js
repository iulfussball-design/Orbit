/* ORBIT Calendar Service Worker
 * All scheduled reminders are delivered by Cloudflare Web Push.
 * Do not use setTimeout here: a service worker may be suspended at any time.
 */
const SW_VERSION = 'orbit-calendar-v1.3.0';
const WORKER_URL = 'https://aged-flower-e1d3.iulfussball-design.workers.dev';
const VAPID_PUBLIC_KEY = 'BDcLErH_zwdvPuPwxxhcDQNNNlKeklB0rd5lxCU42WEmzWkEeD568vGpke5pyq5aVopNvicaW1zikmzCJJIFLdg';

function base64UrlToUint8Array(value) {
  const padding = '='.repeat((4 - (value.length % 4)) % 4);
  const raw = atob((value + padding).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, c => c.charCodeAt(0));
}

self.addEventListener('install', event => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    await self.clients.claim();
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith('orbit-calendar-') && name !== SW_VERSION).map(name => caches.delete(name)));
  })());
});

// The push event wakes this worker even when the app window is closed.
self.addEventListener('push', event => {
  let payload = {
    title: 'ORBIT Erinnerung',
    body: 'Dein Termin steht an.',
    tag: 'orbit-push',
    url: './'
  };

  try {
    if (event.data) payload = { ...payload, ...event.data.json() };
  } catch (error) {
    try {
      const text = event.data && event.data.text();
      if (text) payload.body = text;
    } catch (_) {}
  }

  const options = {
    body: String(payload.body || 'Dein Termin steht an.'),
    tag: String(payload.tag || 'orbit-push'),
    renotify: true,
    data: { url: String(payload.url || './') }
  };

  event.waitUntil(self.registration.showNotification(String(payload.title || 'ORBIT Erinnerung'), options));
});

self.addEventListener('pushsubscriptionchange', event => {
  event.waitUntil((async () => {
    try {
      let subscription = event.newSubscription;
      if (!subscription) {
        subscription = await self.registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: base64UrlToUint8Array(VAPID_PUBLIC_KEY)
        });
      }
      if (subscription) {
        const response = await fetch(WORKER_URL + '/subscribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ subscription })
        });
        if (!response.ok) throw new Error('Subscription sync failed: ' + response.status);
      }
    } catch (error) {
      console.error('ORBIT pushsubscriptionchange failed:', error);
    }
  })());
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const rawUrl = event.notification.data && event.notification.data.url || './';
    let target;
    try { target = new URL(rawUrl, self.registration.scope); }
    catch (_) { target = new URL('./', self.registration.scope); }
    if (target.origin !== self.location.origin) target = new URL('./', self.registration.scope);

    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      if ('focus' in client) {
        if ('navigate' in client) await client.navigate(target.href).catch(() => {});
        return client.focus();
      }
    }
    return self.clients.openWindow(target.href);
  })());
});
