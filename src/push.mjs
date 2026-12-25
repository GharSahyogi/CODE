// Phone notifications through the open Web Push standard: RFC 8291 encrypts each message for one device and
// RFC 8292 signs it as ours. No outside account is needed. The browser maker's push service delivers it and
// cannot read it.
import { createCipheriv, createECDH, createPrivateKey, hkdfSync, randomBytes, sign } from 'node:crypto';
import { deviceLabel } from './auth.mjs';
import { fail } from './http.mjs';
import { notificationMessage, retryMinutes, sayIn } from './notifications.mjs';

const curve = 'prime256v1';
const b64 = bytes => Buffer.from(bytes).toString('base64url');
const bytes = text => Buffer.from(String(text), 'base64url');
const hkdf = (secret, salt, info, length) => Buffer.from(hkdfSync('sha256', secret, salt, info, length));

// The address comes from the browser, so only the real push services are ever contacted.
export function pushService(endpoint) {
  let url;
  try { url = new URL(endpoint); } catch { return null; }
  if (url.protocol !== 'https:' || url.port || url.username || url.password || String(endpoint).length > 1000) return null;
  const known = ['fcm.googleapis.com', 'updates.push.services.mozilla.com'].includes(url.hostname) ||
    /(^|\.)push\.apple\.com$/.test(url.hostname) || /\.notify\.windows\.com$/.test(url.hostname);
  return known ? url.origin : null;
}

// options.private and options.salt are for checking against the example in RFC 8291.
export function encrypt(text, { p256dh, auth }, options = {}) {
  const device = bytes(p256dh);
  const ours = createECDH(curve);
  if (options.private) ours.setPrivateKey(bytes(options.private)); else ours.generateKeys();
  const salt = options.salt ? bytes(options.salt) : randomBytes(16);
  const secret = hkdf(ours.computeSecret(device), bytes(auth), Buffer.concat([Buffer.from('WebPush: info\0'), device, ours.getPublicKey()]), 32);
  const cipher = createCipheriv('aes-128-gcm', hkdf(secret, salt, 'Content-Encoding: aes128gcm\0', 16), hkdf(secret, salt, 'Content-Encoding: nonce\0', 12));
  const size = Buffer.alloc(5);
  size.writeUInt32BE(4096);
  size[4] = 65;
  return Buffer.concat([salt, size, ours.getPublicKey(), cipher.update(Buffer.concat([Buffer.from(text), Buffer.from([2])])), cipher.final(), cipher.getAuthTag()]);
}

// The site's own key pair, made once and kept in the database. Devices are tied to it.
export function siteKeys({ get, run }) {
  const saved = get("SELECT value FROM app_keys WHERE name='push'");
  if (saved) return JSON.parse(saved.value);
  const pair = createECDH(curve);
  const publicKey = pair.generateKeys();
  const keys = { public:b64(publicKey), private:b64(pair.getPrivateKey().toString('hex').padStart(64, '0').match(/../g).map(hex => parseInt(hex, 16))) };
  run("INSERT OR IGNORE INTO app_keys(name,value) VALUES ('push',?)", JSON.stringify(keys));
  return JSON.parse(get("SELECT value FROM app_keys WHERE name='push'").value);
}
export function signature(audience, keys, { now = Date.now, subject = 'https://gharsahyogi.in' } = {}) {
  const point = bytes(keys.public);
  const key = createPrivateKey({ format:'jwk', key:{ kty:'EC', crv:'P-256', x:b64(point.subarray(1, 33)), y:b64(point.subarray(33)), d:keys.private } });
  const claim = [{ typ:'JWT', alg:'ES256' }, { aud:audience, exp:Math.floor(now() / 1000) + 12 * 3600, sub:subject }].map(part => b64(JSON.stringify(part))).join('.');
  return `vapid t=${claim}.${b64(sign('sha256', Buffer.from(claim), { key, dsaEncoding:'ieee-p1363' }))}, k=${keys.public}`;
}

// Notifications can show on a locked phone that others can see, so nothing here says that this person reported something.
// Money stays private too.
const discreet = new Set(['safety_progress', 'payment_due', 'payment_overdue', 'payout_recorded', 'payout_cancelled']);
const urgent = new Set(['safety_urgent', 'team_safety_waiting', 'direct_request', 'introduction_requested', 'visit_cancelled', 'replacement_proposed']);
export const pushText = (kind, language) => sayIn(language)(discreet.has(kind) ? 'You have a new update.' : notificationMessage(kind));

// Resolves to 'sent', or 'gone' when the device no longer wants messages. Throws if it should be tried again.
export async function sendPush(device, message, keys, { request = fetch, now = Date.now, origin, high = false } = {}) {
  const audience = pushService(device.endpoint);
  if (!audience) return 'gone';
  const response = await request(device.endpoint, {
    method:'POST', redirect:'error', signal:AbortSignal.timeout(8000), body:encrypt(JSON.stringify(message), device),
    headers:{ Authorization:signature(audience, keys, { now, subject:origin?.startsWith('https://') ? origin : undefined }), 'Content-Encoding':'aes128gcm', 'Content-Type':'application/octet-stream', TTL:'86400', Urgency:high ? 'high' : 'normal' }
  });
  if ([404, 410].includes(response.status)) return 'gone';
  if (!response.ok) throw new Error(`The push service answered ${response.status}.`);
  return 'sent';
}

// Sends what is due. Each row is claimed before the network call, so an overlapping run cannot send it twice.
export async function sendDuePushes(deps, { now = Date.now, request = fetch, origin = 'https://gharsahyogi.in', limit = 50 } = {}) {
  const { all, get, run } = deps;
  const due = all('SELECT id FROM push_outbox WHERE sent_at IS NULL AND failed_at IS NULL AND next_attempt_at<=? ORDER BY id LIMIT ?', now(), limit);
  if (!due.length) return 0;
  const keys = siteKeys(deps);
  let sent = 0;
  // A few at a time, so one slow service does not hold up everyone else.
  const work = due.map(row => row.id);
  await Promise.all(Array.from({ length:Math.min(5, work.length) }, async () => {
    for (let id = work.shift(); id; id = work.shift()) {
      const time = now();
      if (!run('UPDATE push_outbox SET next_attempt_at=? WHERE id=? AND next_attempt_at<=? AND sent_at IS NULL AND failed_at IS NULL', time + 10 * 60_000, id, time).changes) continue;
      const item = get(`SELECT o.id,o.attempts,n.kind,n.read_at,u.language,d.id AS device_id,d.endpoint,d.p256dh,d.auth FROM push_outbox o JOIN notifications n ON n.id=o.notification_id JOIN users u ON u.id=n.user_id JOIN push_devices d ON d.id=o.device_id WHERE o.id=?`, id);
      if (!item) continue;
      // Already read on another screen.
      if (item.read_at) { run('UPDATE push_outbox SET failed_at=? WHERE id=?', now(), id); continue; }
      try {
        const result = await sendPush(item, { title:'GharSahyogi', body:pushText(item.kind, item.language), url:'/#updates', tag:item.kind }, keys, { request, now, origin, high:urgent.has(item.kind) });
        if (result === 'gone') run('DELETE FROM push_devices WHERE id=?', item.device_id);
        else { run('UPDATE push_outbox SET sent_at=?,attempts=attempts+1 WHERE id=?', now(), id); sent++; }
      } catch {
        const attempts = item.attempts + 1;
        if (attempts > retryMinutes.length) run('UPDATE push_outbox SET attempts=?,failed_at=? WHERE id=?', attempts, now(), id);
        else run('UPDATE push_outbox SET attempts=?,next_attempt_at=? WHERE id=?', attempts, now() + retryMinutes[attempts - 1] * 60_000, id);
      }
    }
  }));
  return sent;
}

const day = 86_400_000;
export const devicesPerPerson = 10;
// Devices confirm themselves whenever the site is opened. One that has not for two months is let go.
export function prunePushes({ run }, now = Date.now()) {
  run('DELETE FROM push_devices WHERE confirmed_at<?', now - 60 * day);
  run('DELETE FROM push_outbox WHERE coalesce(sent_at,failed_at)<?', now - 7 * day);
}

export function pushRoutes(deps) {
  const { get, all, run, transaction, audit, now = Date.now, pushRequest, origin = process.env.PUBLIC_ORIGIN || 'https://gharsahyogi.in' } = deps;
  const signedIn = user => { if (!user) fail(401, 'Sign in to manage notifications.'); };
  const tests = new Map();
  function readDevice(body) {
    const endpoint = typeof body.endpoint === 'string' ? body.endpoint : '';
    const { p256dh, auth } = body.keys && typeof body.keys === 'object' ? body.keys : {};
    if (!pushService(endpoint)) fail(400, 'This browser’s notifications aren’t supported.');
    if (typeof p256dh !== 'string' || typeof auth !== 'string' || bytes(p256dh).length !== 65 || bytes(p256dh)[0] !== 4 || bytes(auth).length !== 16) fail(400, 'This browser sent an unreadable key.');
    // A key that is not on the curve would fail every time it was used.
    try { encrypt('check', { p256dh, auth }); } catch { fail(400, 'This browser sent an unreadable key.'); }
    return { endpoint, p256dh, auth };
  }
  return {
    'GET /api/push/key': ({ user }) => { signedIn(user); return { key:siteKeys(deps).public }; },

    'POST /api/push/on': ({ req, body, user, session }) => {
      signedIn(user);
      const device = readDevice(body);
      transaction(() => {
        const known = get('SELECT user_id FROM push_devices WHERE endpoint=?', device.endpoint);
        // A phone that someone else used before now belongs to whoever is signed in on it.
        run(`INSERT INTO push_devices(user_id,session,endpoint,p256dh,auth,device,created_at,confirmed_at) VALUES (?,?,?,?,?,?,?,?)
          ON CONFLICT(endpoint) DO UPDATE SET user_id=excluded.user_id,session=excluded.session,p256dh=excluded.p256dh,auth=excluded.auth,device=excluded.device,confirmed_at=excluded.confirmed_at`,
          user.id, session, device.endpoint, device.p256dh, device.auth, deviceLabel(req.headers['user-agent']), now(), now());
        if (known && known.user_id !== user.id) run('DELETE FROM push_outbox WHERE device_id=(SELECT id FROM push_devices WHERE endpoint=?)', device.endpoint);
        run('DELETE FROM push_devices WHERE user_id=? AND id NOT IN (SELECT id FROM push_devices WHERE user_id=? ORDER BY confirmed_at DESC,id DESC LIMIT ?)', user.id, user.id, devicesPerPerson);
        if (known?.user_id !== user.id) audit(user.id, 'phone_notifications_on', user.id);
      });
    },

    'POST /api/push/off': ({ body, user }) => {
      signedIn(user);
      transaction(() => {
        if (run('DELETE FROM push_devices WHERE user_id=? AND endpoint=?', user.id, String(body.endpoint ?? '')).changes) audit(user.id, 'phone_notifications_off', user.id);
      });
    },

    'POST /api/push/test': async ({ body, user }) => {
      signedIn(user);
      const device = get('SELECT * FROM push_devices WHERE user_id=? AND endpoint=?', user.id, String(body.endpoint ?? ''));
      if (!device) fail(404, 'Turn on notifications on this device first.');
      if (now() - (tests.get(user.id) ?? 0) < 20_000) fail(429, 'Wait a few seconds before sending another test.');
      tests.set(user.id, now());
      let result;
      try { result = await sendPush(device, { title:'GharSahyogi', body:sayIn(user.language)('Notifications are working on this device.'), url:'/#updates', tag:'test' }, siteKeys(deps), { ...(pushRequest ? { request:pushRequest } : {}), now, origin, high:true }); }
      catch { fail(503, 'The notification couldn’t be sent just now. Try again in a minute.'); }
      if (result === 'gone') {
        run('DELETE FROM push_devices WHERE id=?', device.id);
        fail(409, 'This device stopped accepting notifications. Turn them on again.');
      }
    }
  };
}
