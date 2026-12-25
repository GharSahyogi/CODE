import assert from 'node:assert/strict';
import { createDecipheriv, createECDH, createPublicKey, hkdfSync, randomBytes, verify } from 'node:crypto';
import { test } from 'node:test';
import { openDatabase } from './src/db.mjs';
import { notifier, notificationKinds } from './src/notifications.mjs';
import { nudgeKinds, queueNudges } from './src/nudges.mjs';
import { encrypt, prunePushes, pushRoutes, pushService, pushText, sendDuePushes, signature, siteKeys } from './src/push.mjs';
import { call, join, password, request, signInAdmin } from './scripts/test-app.mjs';

const b64 = value => Buffer.from(value).toString('base64url');
const bytes = value => Buffer.from(value, 'base64url');
// A pretend phone: it can make a subscription and read what it is sent.
function phone(name = randomBytes(6).toString('hex')) {
  const pair = createECDH('prime256v1');
  const p256dh = b64(pair.generateKeys());
  const auth = b64(randomBytes(16));
  return { endpoint:'https://fcm.googleapis.com/fcm/send/' + name, keys:{p256dh, auth}, open(body) {
    const salt = body.subarray(0, 16);
    const sender = body.subarray(21, 86);
    const hkdf = (secret, mix, info, length) => Buffer.from(hkdfSync('sha256', secret, mix, info, length));
    const secret = hkdf(pair.computeSecret(sender), bytes(auth), Buffer.concat([Buffer.from('WebPush: info\0'), bytes(p256dh), sender]), 32);
    const cipher = createDecipheriv('aes-128-gcm', hkdf(secret, salt, 'Content-Encoding: aes128gcm\0', 16), hkdf(secret, salt, 'Content-Encoding: nonce\0', 12));
    cipher.setAuthTag(body.subarray(-16));
    const text = Buffer.concat([cipher.update(body.subarray(86, -16)), cipher.final()]);
    assert.equal(text.at(-1), 2);
    return JSON.parse(text.subarray(0, -1));
  } };
}

test('messages match the worked example in RFC 8291', () => {
  assert.equal(b64(encrypt('When I grow up, I want to be a watermelon', {
    p256dh:'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth:'BTBZMqHH6r4Tts7J_aSIgg'
  }, {private:'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw', salt:'DGv6ra1nlYgDCS1FRnbzlw'})),
  'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
});

test('requests are signed for one push service and expire', () => {
  const database = openDatabase(':memory:');
  const keys = siteKeys(database);
  assert.deepEqual(siteKeys(database), keys, 'the keys are made once');
  const header = signature('https://fcm.googleapis.com', keys, {now:() => 1_800_000_000_000});
  const [, token, key] = header.match(/^vapid t=([^,]+), k=(.+)$/);
  assert.equal(key, keys.public);
  const [head, claim, signed] = token.split('.');
  assert.deepEqual(JSON.parse(bytes(claim)), {aud:'https://fcm.googleapis.com', exp:1_800_043_200, sub:'https://gharsahyogi.in'});
  const point = bytes(keys.public);
  const publicKey = createPublicKey({format:'jwk', key:{kty:'EC', crv:'P-256', x:b64(point.subarray(1, 33)), y:b64(point.subarray(33))}});
  assert.ok(verify('sha256', Buffer.from(head + '.' + claim), {key:publicKey, dsaEncoding:'ieee-p1363'}, bytes(signed)));
});

test('only real push services are ever contacted', () => {
  for (const good of ['https://fcm.googleapis.com/x', 'https://updates.push.services.mozilla.com/x', 'https://web.push.apple.com/x', 'https://wns2-pn1p.notify.windows.com/x']) assert.ok(pushService(good), good);
  for (const bad of ['http://fcm.googleapis.com/x', 'https://fcm.googleapis.com:8443/x', 'https://a@fcm.googleapis.com/x', 'https://fcm.googleapis.com.evil.test/x', 'https://evilpush.apple.com.test/', 'https://notpush.apple.community/',
    'https://127.0.0.1/', 'https://localhost/', 'https://169.254.169.254/latest', 'https://xnotify.windows.com/', 'file:///etc/passwd', '', null, 'https://fcm.googleapis.com/' + 'a'.repeat(1001)]) assert.equal(pushService(bad), null, String(bad));
});

test('a device turns notifications on, and signing out turns them off', async () => {
  const family = await join('Push Family', 'family');
  const device = phone();
  await call('push/key', undefined, undefined, 401);
  await call('push/on', device, undefined, 401);
  assert.equal(bytes((await call('push/key', undefined, family)).key).length, 65);
  for (const wrong of [{}, {endpoint:'https://evil.test/x'}, {keys:{}}, {keys:{...device.keys, auth:'short'}}, {keys:{...device.keys, p256dh:b64(Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 1)]))}}]) await call('push/on', {...device, ...wrong, ...(Object.keys(wrong).length ? {} : {endpoint:''})}, family, 400);
  await call('push/on', device, family);
  await call('push/on', device, family); // Every visit confirms it again.
  const stranger = await join('Push Stranger', 'family');
  await call('push/off', {endpoint:device.endpoint}, stranger); // Someone else's device is left alone.
  await call('push/test', {endpoint:device.endpoint}, stranger, 404);
});

// The rest uses its own database, clock and push service.
function world() {
  const database = openDatabase(':memory:');
  const state = {time:Date.parse('2027-01-10T12:00:00+05:30'), sent:[], answer:201};
  const deps = {...database, now:() => state.time, origin:'https://gharsahyogi.in'};
  deps.pushRequest = async (endpoint, options) => {
    if (state.answer === 'offline') throw new Error('network');
    state.sent.push({endpoint, ...options});
    return {status:state.answer, ok:state.answer < 300};
  };
  for (const [id, role] of [[1, 'admin'], [2, 'family'], [3, 'professional']]) database.run('INSERT INTO users(id,email,name,password,role) VALUES (?,?,?,?,?)', id, role + '@x', role, '', role);
  const routes = pushRoutes(deps);
  const on = (user, device, session = 's' + user) => {
    database.run('INSERT OR IGNORE INTO sessions(token,user_id,expires) VALUES (?,?,?)', session, user, Date.now() + 86_400_000);
    routes['POST /api/push/on']({req:{headers:{'user-agent':'Chrome/1 Android'}}, body:device, user:{id:user}, session});
  };
  const send = () => sendDuePushes(database, {now:deps.now, request:deps.pushRequest});
  return {...database, state, routes, on, send, notices:notifier(database), devices:() => database.all('SELECT user_id FROM push_devices ORDER BY id').map(row => row.user_id)};
}

test('updates reach every device once, privately, and stop when a device is gone', async () => {
  const site = world();
  const [mine, tablet, other] = [phone('mine'), phone('tablet'), phone('other')];
  site.on(2, mine); site.on(2, tablet, 's2b'); site.on(3, other);
  site.notices.notify(2, 'visit_offered', 1);
  site.state.time = Date.now() + 1000;
  assert.equal(await site.send(), 2);
  assert.equal(await site.send(), 0, 'nothing is sent twice');
  const message = mine.open(site.state.sent.find(item => item.endpoint === mine.endpoint).body);
  assert.deepEqual(message, {title:'GharSahyogi', body:'A professional offered a visit time. Review it in your dashboard.', url:'/#updates', tag:'visit_offered'});
  assert.throws(() => other.open(site.state.sent[0].body), 'another device cannot read it');

  // Someone who uses the site in Hindi is told in Hindi.
  site.run("UPDATE users SET language='hi' WHERE id=3");
  site.notices.notify(3, 'introduction_requested', 1);
  site.state.time += 1000;
  await site.send();
  assert.equal(other.open(site.state.sent.at(-1).body).body, 'एक परिवार को आपके जैसे हुनर की ज़रूरत है। डैशबोर्ड पर उनकी ज़रूरत पढ़ें, फिर हाँ या ना बताएँ।');
  assert.equal(site.state.sent[0].redirect, 'error');

  // Read on another screen first, so the phone stays quiet.
  site.notices.notify(2, 'visit_cancelled', 1);
  site.run('UPDATE notifications SET read_at=1');
  assert.equal(await site.send(), 0);

  site.state.answer = 410;
  site.notices.notify(3, 'introduction_requested', 1);
  await site.send();
  assert.deepEqual(site.devices(), [2, 2], 'a device that is gone is forgotten');
});

test('a failed send is tried again, then given up', async () => {
  const site = world();
  site.on(2, phone());
  site.notices.notify(2, 'visit_offered', 1);
  site.state.answer = 'offline';
  site.state.time = Date.now() + 1000;
  for (let i = 0; i < 6; i++) { await site.send(); site.state.time += 3 * 3_600_000; }
  assert.deepEqual({...site.get('SELECT attempts,failed_at IS NOT NULL AS stopped FROM push_outbox')}, {attempts:5, stopped:1});
  site.notices.notify(2, 'visit_offered', 2);
  site.state.answer = 503;
  await site.send();
  site.state.answer = 201;
  assert.equal(await site.send(), 0, 'waits before trying again');
  site.state.time += 61_000;
  assert.equal(await site.send(), 1);
});

test('a shared phone follows whoever is signed in on it', () => {
  const site = world();
  const device = phone();
  site.on(2, device);
  site.notices.notify(2, 'visit_offered', 1);
  site.on(3, device);
  assert.deepEqual(site.devices(), [3]);
  assert.equal(site.get('SELECT count(*) AS n FROM push_outbox').n, 0, 'messages for the last person are dropped');
  site.run("DELETE FROM sessions WHERE token='s3'"); // Signing out, or a password change.
  assert.deepEqual(site.devices(), []);
  site.on(2, device, 'old');
  site.run("UPDATE sessions SET expires=1 WHERE token='old'");
  site.run('DELETE FROM sessions WHERE expires<=?', Date.now()); // Time simply ran out.
  assert.deepEqual(site.devices(), [2], 'people still hear from us after a week away');
  prunePushes(site, site.state.time + 61 * 86_400_000);
  assert.deepEqual(site.devices(), []);
  for (let i = 0; i < 12; i++) { site.state.time++; site.on(2, phone('many' + i), 'x' + i); }
  assert.equal(site.devices().length, 10);
});

test('a lock screen never shows that someone reported a safety concern', () => {
  assert.equal(pushText('safety_progress'), 'You have a new update.');
  for (const kind of notificationKinds) assert.ok(pushText(kind).length > 10 && !/undefined/.test(pushText(kind)), kind);
});

test('people are reminded once, in the daytime, about things left waiting', () => {
  const site = world();
  const at = (time, sql, ...args) => site.run(sql, ...args, new Date(time).toISOString().slice(0, 19).replace('T', ' '));
  const noon = site.state.time;
  const hour = 3_600_000;
  site.run("INSERT INTO professionals(user_id,category,locality,experience,skills,availability,charges,consent_at,visible,approved) VALUES (3,'Cooking','x',1,'','',1,'',1,1)");
  const need = (id, status, time) => at(time, `INSERT INTO requirements(id,family_id,category,locality,schedule,budget,details,status,created_at) VALUES (${id},2,'Cooking','x','',1,'','${status}',?)`);
  need(1, 'requested', noon); need(2, 'accepted', noon); need(3, 'submitted', noon - 25 * hour); need(4, 'submitted', noon - 2 * hour); need(5, 'submitted', noon - 30 * 24 * hour);
  site.run("INSERT INTO enquiries(id,requirement_id,professional_id,status) VALUES (11,1,3,'requested'),(12,2,3,'accepted')");
  at(noon - 50 * hour, "INSERT INTO audit(actor,action,subject,created_at) VALUES (1,'introduction_requested',11,?)");
  at(noon - 25 * hour, "INSERT INTO audit(actor,action,subject,created_at) VALUES (3,'introduction_accepted',12,?)");
  const told = () => site.all('SELECT user_id,kind,subject FROM notifications ORDER BY id').map(row => `${row.user_id} ${row.kind} ${row.subject}`);
  queueNudges(site, noon - 13 * hour + 24 * hour); // 11 pm: nobody is woken.
  assert.deepEqual(told(), []);
  queueNudges(site, noon);
  const expected = ['3 introduction_waiting 11', '2 decision_waiting 12', '1 team_request_waiting 3', '1 team_introduction_stalled 11'];
  assert.deepEqual(told(), expected, 'new requests are left alone, and so are month-old ones');
  queueNudges(site, noon + hour);
  assert.deepEqual(told(), expected, 'each reminder is sent once');

  // An urgent safety concern repeats at any hour until someone owns it.
  site.run("INSERT INTO incidents(id,reporter_id,kind,urgency,status,version,created_at) VALUES (21,2,'child','urgent','open',1,?)", noon);
  const safety = () => told().filter(line => line.includes('team_safety_waiting')).length;
  for (const [after, count] of [[0.5, 0], [1.1, 1], [2, 1], [5.1, 2], [12, 3]]) { queueNudges(site, noon + after * hour); assert.equal(safety(), count, `${after} hours`); }
  site.run('UPDATE incidents SET owner_id=1');
  queueNudges(site, noon + 20 * hour);
  assert.equal(safety(), 3);
  for (const kind of nudgeKinds) assert.ok(notificationKinds.includes(kind), kind);
});

test('people who keep using the site stay signed in, but administrators do not', async () => {
  const { renewSession } = await import('./src/auth.mjs');
  const site = world();
  const token = 'a'.repeat(64);
  const day = 86_400_000;
  const start = Date.now();
  const visit = (user, days, headers = {cookie:'gs_session=' + token}) => {
    let cookie = null;
    renewSession(site, {req:{headers}, res:{setHeader:(name, value) => { cookie = value; }}, user, session:'digest'}, start + days * day);
    return [Math.round((site.get("SELECT expires FROM sessions WHERE token='digest'").expires - start) / day), Boolean(cookie)];
  };
  site.run("INSERT INTO sessions(token,user_id,expires,created_at) VALUES ('digest',2,?,?)", start + 7 * day, start);
  const family = {id:2, role:'family'};
  assert.deepEqual(visit(family, 0.5), [7, false], 'not on every page');
  assert.deepEqual(visit({id:1, role:'admin'}, 5), [7, false]);
  assert.deepEqual(visit(family, 5, {authorization:'Bearer x'}), [7, false]);
  assert.deepEqual(visit(family, 5), [12, true]);
  assert.deepEqual(visit(family, 86), [90, true], 'at most 90 days before signing in again');
  assert.deepEqual(visit(family, 89), [90, false]);
  const admin = await signInAdmin();
  assert.equal((await request('/api/session', {cookie:admin})).headers['set-cookie'], undefined);
  assert.ok(password);
});
