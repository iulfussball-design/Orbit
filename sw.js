const CACHE_NAME = 'orbit-calendar-v1';
const SUBSCRIBE_URL = 'https://aged-flower-e1d3.iulfussball-design.workers.dev/subscribe';
const PUSH_TOKEN = 'magischesNacho.1';
const VAPID_PUBLIC_KEY = 'BDcLErH_zwdvPuPwxxhcDQNNNlKeklB0rd5lxCU42WEmzWkEeD568vGpke5pyq5aVopNvicaW1zikmzCJJIFLdg';
const scheduledTimers = new Map();

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

function scheduleLocalSwAlarm(reminder) {
  if (!reminder || !reminder.id || !reminder.triggerAtMs) return;
  if (scheduledTimers.has(reminder.id)) {
    clearTimeout(scheduledTimers.get(reminder.id));
    scheduledTimers.delete(reminder.id);
  }
  const delay = Number(reminder.triggerAtMs) - Date.now();
  if (delay > 0 && delay <= 24 * 60 * 60 * 1000) {
    const tid = setTimeout(() => {
      scheduledTimers.delete(reminder.id);
      self.registration.showNotification(reminder.title || 'ORBIT Erinnerung', {
        body: reminder.body || 'Termin steht an',
        tag: reminder.tag || reminder.id,
        renotify: true,
        data: { url: reminder.url || './' }
      });
    }, delay);
    scheduledTimers.set(reminder.id, tid);
  }
}

self.addEventListener('message', (event) => {
  const msg = event.data || {};
  if (msg.type === 'ORBIT_SCHEDULE_REMINDER' && msg.reminder) {
    scheduleLocalSwAlarm(msg.reminder);
  }
});

self.addEventListener('push', (event) => {
  let payload = {
    title: 'ORBIT Erinnerung',
    body: 'Dein Termin steht an.',
    tag: 'orbit-push',
    url: './'
  };
  try {
    if (event.data) {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    }
  } catch {
    try {
      const txt = event.data.text();
      if (txt) payload.body = txt;
    } catch {}
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      tag: payload.tag || 'orbit-push',
      renotify: true,
      data: { url: payload.url || './' }
    })
  );
});

self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(
    (async () => {
      try {
        let newSub = event.newSubscription;
        if (!newSub) {
          newSub = await self.registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY)
          });
        }
        if (newSub) {
          await fetch(SUBSCRIBE_URL, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${PUSH_TOKEN}`
            },
            body: JSON.stringify({ subscription: newSub })
          });
        }
      } catch {}
    })()
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || './';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          client.navigate(targetUrl).catch(() => {});
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
