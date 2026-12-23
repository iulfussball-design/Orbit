const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization'
};

const json = (d, s = 200) => new Response(JSON.stringify(d), {
  status: s,
  headers: { 'Content-Type': 'application/json', ...CORS }
});

const b64uToBytes = (str) => {
  const b64 = (str + '='.repeat((4 - (str.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
};

const bytesToB64u = (bytes) => btoa(String.fromCharCode(...bytes))
  .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const joinBytes = (...arrs) => {
  const out = new Uint8Array(arrs.reduce((n, a) => n + a.length, 0));
  let i = 0;
  for (const a of arrs) { out.set(a, i); i += a.length; }
  return out;
};

async function importVapidKey(privB64u, pubB64u) {
  const pub = b64uToBytes(pubB64u);
  return crypto.subtle.importKey(
    'jwk',
    {
      kty: 'EC', crv: 'P-256', d: privB64u,
      x: bytesToB64u(pub.slice(1, 33)),
      y: bytesToB64u(pub.slice(33, 65)),
      ext: true
    },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign']
  );
}

async function vapidAuth(endpoint, subject, key, pubB64u) {
  const aud = new URL(endpoint).origin;
  const exp = Math.floor(Date.now() / 1000) + 43200;
  const h = bytesToB64u(new TextEncoder().encode('{"typ":"JWT","alg":"ES256"}'));
  const p = bytesToB64u(new TextEncoder().encode(JSON.stringify({ aud, exp, sub: subject })));
  const unsigned = `${h}.${p}`;
  const sig = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    key,
    new TextEncoder().encode(unsigned)
  );
  return `Vapid t=${unsigned}.${bytesToB64u(new Uint8Array(sig))}, k=${pubB64u}`;
}

async function encryptPayload(sub, payloadObj) {
  const enc = new TextEncoder();
  const clientPubBytes = b64uToBytes(sub.keys.p256dh);
  const clientAuthBytes = b64uToBytes(sub.keys.auth);
  const plaintext = enc.encode(JSON.stringify(payloadObj));

  const kp = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const serverPub = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey));
  const clientPub = await crypto.subtle.importKey('raw', clientPubBytes, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: clientPub }, kp.privateKey, 256));
  const salt = crypto.getRandomValues(new Uint8Array(16));

  const sharedKey = await crypto.subtle.importKey('raw', shared, { name: 'HKDF' }, false, ['deriveBits']);
  const info = joinBytes(enc.encode('WebPush: info\0'), clientPubBytes, serverPub);
  const ikm = new Uint8Array(await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt: clientAuthBytes, info },
    sharedKey,
    256
  ));

  const ikmKey = await crypto.subtle.importKey('raw', ikm, { name: 'HKDF' }, false, ['deriveBits']);
  const cek = new Uint8Array(await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt, info: enc.encode('Content-Encoding: aes128gcm\0') },
    ikmKey,
    128
  ));
  const nonce = new Uint8Array(await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt, info: enc.encode('Content-Encoding: nonce\0') },
    ikmKey,
    96
  ));

  const padded = joinBytes(plaintext, new Uint8Array([2]));
  const aes = await crypto.subtle.importKey('raw', cek, { name: 'AES-GCM' }, false, ['encrypt']);
  const ct = new Uint8Array(await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: nonce },
    aes,
    padded
  ));

  const rs = 4096;
  const hdr = new Uint8Array(21 + serverPub.length);
  hdr.set(salt, 0);
  new DataView(hdr.buffer).setUint32(16, rs, false);
  hdr[20] = serverPub.length;
  hdr.set(serverPub, 21);
  return joinBytes(hdr, ct);
}

async function sendPush(sub, rem, env, key) {
  const auth = await vapidAuth(sub.endpoint, env.VAPID_SUBJECT || 'mailto:orbit@example.com', key, env.VAPID_PUBLIC_KEY);
  const body = await encryptPayload(sub, {
    title: rem.title || 'ORBIT Erinnerung',
    body: rem.body || 'Dein Termin startet jetzt.',
    tag: rem.tag || `orbit-${rem.id}`,
    url: rem.url || './'
  });
  return fetch(sub.endpoint, {
    method: 'POST',
    headers: {
      Authorization: auth,
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: '60',
      Urgency: 'high'
    },
    body
  });
}

const authed = (req, env) => !env.PUSH_TOKEN || req.headers.get('Authorization') === `Bearer ${env.PUSH_TOKEN}`;

async function readJsonBody(req) {
  try {
    return await req.json();
  } catch {
    return null;
  }
}

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    if (!authed(req, env)) return json({ error: 'Unauthorized' }, 401);

    const { pathname } = new URL(req.url);
    if (req.method === 'POST' && pathname === '/subscribe') {
      const data = await readJsonBody(req);
      if (!data?.subscription?.endpoint || !data?.subscription?.keys?.p256dh || !data?.subscription?.keys?.auth) {
        return json({ error: 'Invalid subscription' }, 400);
      }
      await env.REMINDERS_KV.put('device_subscription', JSON.stringify(data.subscription));
      return json({ ok: true });
    }
    if (req.method === 'POST' && pathname === '/schedule') {
      const r = await readJsonBody(req);
      if (!r?.id || !r?.triggerAtMs) return json({ error: 'Invalid reminder' }, 400);
      await env.REMINDERS_KV.put(`reminder:${r.id}`, JSON.stringify(r));
      return json({ ok: true, id: r.id });
    }
    if (req.method === 'DELETE' && pathname.startsWith('/schedule/')) {
      const id = decodeURIComponent(pathname.replace('/schedule/', ''));
      await env.REMINDERS_KV.delete(`reminder:${id}`);
      return json({ ok: true, deleted: id });
    }
    return json({ ok: true, service: 'orbit-push' });
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil((async () => {
      const subRaw = await env.REMINDERS_KV.get('device_subscription');
      if (!subRaw) {
        console.warn('Kein device_subscription in REMINDERS_KV gefunden.');
        return;
      }

      let sub;
      try {
        sub = JSON.parse(subRaw);
      } catch {
        console.warn('device_subscription ist kein gültiges JSON.');
        return;
      }
      if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth) {
        console.warn('device_subscription unvollständig.');
        return;
      }

      if (!env.VAPID_PRIVATE_KEY || !env.VAPID_PUBLIC_KEY) {
        console.error('VAPID_PRIVATE_KEY oder VAPID_PUBLIC_KEY fehlt in den Worker-Variablen!');
        return;
      }

      const now = Date.now();
      let key = null;
      let cursor;

      do {
        const listed = await env.REMINDERS_KV.list({ prefix: 'reminder:', cursor });
        cursor = listed.list_complete ? undefined : listed.cursor;

        for (const item of listed.keys || []) {
          try {
            const raw = await env.REMINDERS_KV.get(item.name);
            if (!raw) continue;

            const rem = JSON.parse(raw);
            if (!rem || !rem.triggerAtMs || Number(rem.triggerAtMs) > now) continue;

            if (!key) {
              key = await importVapidKey(env.VAPID_PRIVATE_KEY, env.VAPID_PUBLIC_KEY);
            }

            const res = await sendPush(sub, rem, env, key);
            if (res.status === 410) {
              await env.REMINDERS_KV.delete('device_subscription');
              await env.REMINDERS_KV.delete(item.name);
            } else if (res.ok || res.status === 404) {
              await env.REMINDERS_KV.delete(item.name);
            } else {
              const errText = await res.text().catch(() => '');
              console.error('Push fehlgeschlagen:', res.status, sub.endpoint, errText);
            }
          } catch (err) {
            console.error('Fehler bei Erinnerung:', item.name, err);
          }
        }
      } while (cursor);
    })());
  }
};
