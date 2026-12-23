const CACHE = 'orbit-calendar-v2-shell';
const CORE = ['./manifest.webmanifest', './icon-192.png', './icon-512.png'];

const ORBIT_PUSH_CONFIG = {
  workerUrl: 'https://aged-flower-e1d3.iulfussball.workers.dev',
  vapidPublicKey: 'BOQCWK97MrJLVCnwnKgdbYU0dWR8x02AHs92VpCryd-I2HRiLtPTDmG7NoFpDc2Aqf5C-eUZhzG',
  pushToken: 'magischesNacho1'
};

self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  for (const file of CORE) {
    try {
      const response = await fetch(file, { cache: 'no-store' });
      if (response.ok) await cache.put(file, response);
    } catch (error) {}
  }
  // Fetch the latest app shell with a versioned URL to avoid an old HTTP cache entry.
  try {
    const response = await fetch('./index.html?orbit-calendar-v2', { cache: 'no-store' });
    if (response.ok) {
      await cache.put('./index.html', response.clone());
      await cache.put('./', response.clone());
    }
  } catch (error) {}
  await self.skipWaiting();
})()));

self.addEventListener('activate', event => event.waitUntil((async () => {
  for (const name of await caches.keys()) {
    if ((name.startsWith('orbit-calendar-') || name.startsWith('orbit-shell-')) && name !== CACHE) {
      await caches.delete(name);
    }
  }
  await self.clients.claim();
})()));

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || new URL(event.request.url).origin !== location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (event.request.mode === 'navigate') {
      try {
        const response = await fetch(event.request, { cache: 'no-store' });
        if (response.ok) {
          await cache.put('./index.html', response.clone());
          await cache.put('./', response.clone());
        }
        return response;
      } catch (error) {
        return (await cache.match('./index.html')) || Response.error();
      }
    }
    const cached = await cache.match(event.request);
    if (cached) return cached;
    try {
      const response = await fetch(event.request);
      if (response.ok) await cache.put(event.request, response.clone());
      return response;
    } catch (error) {
      return (await cache.match('./index.html')) || Response.error();
    }
  })());
});

// Nimmt Push-Nachrichten entgegen, auch wenn die ORBIT-App geschlossen ist.
self.addEventListener('push', event => {
  let payload = {
    title: 'ORBIT Erinnerung',
    body: 'Es ist Zeit für deinen Termin.',
    tag: 'orbit-reminder',
    url: './'
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    } catch (error) {
      payload.body = event.data.text() || payload.body;
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: './icon-192.png',
      badge: './icon-192.png',
      tag: payload.tag,
      renotify: true,
      requireInteraction: true,
      data: { url: payload.url }
    })
  );
});

// Öffnet oder fokussiert ORBIT beim Tippen auf die Benachrichtigung.
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || './';

  event.waitUntil((async () => {
    const windowClients = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windowClients) {
      if ('focus' in client) {
        await client.focus();
        return;
      }
    }
    if (clients.openWindow) {
      await clients.openWindow(targetUrl);
    }
  })());
});

async function orbitSubscribePush() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return null;
  const reg = await navigator.serviceWorker.ready;
  const existing = await reg.pushManager.getSubscription();
  const sub = existing || await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: ORBIT_PUSH_CONFIG.vapidPublicKey
  });

  await fetch(`${ORBIT_PUSH_CONFIG.workerUrl}/subscribe`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${ORBIT_PUSH_CONFIG.pushToken}`
    },
    body: JSON.stringify({ subscription: sub })
  });

  return sub;
}

async function orbitScheduleReminder(reminder) {
  await orbitSubscribePush();
  await fetch(`${ORBIT_PUSH_CONFIG.workerUrl}/schedule`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${ORBIT_PUSH_CONFIG.pushToken}`
    },
    body: JSON.stringify(reminder)
  });
}

async function orbitCancelReminder(id) {
  await fetch(`${ORBIT_PUSH_CONFIG.workerUrl}/schedule/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: {
      'Authorization': `Bearer ${ORBIT_PUSH_CONFIG.pushToken}`
    }
  });
}

self.orbitSubscribePush = orbitSubscribePush;
self.orbitScheduleReminder = orbitScheduleReminder;
self.orbitCancelReminder = orbitCancelReminder;
