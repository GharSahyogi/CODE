import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import { deviceLabel } from './src/auth.mjs';

const password = 'Local-pilot-password-123';
Object.assign(process.env, {GHARS_TEST:'1', DB_PATH:':memory:', COOKIE_SECURE:'0', ADMIN_EMAIL:'', DELIVERY_PROVIDER:'stub'});
const {handleRequest} = await import('./server.mjs');
const android = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';
const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15';

let address = 0;
async function call(path, body, {cookie, token, agent} = {}, expected = 200) {
  const req = Object.assign(Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]), {
    url:'/api/' + path, method:body === undefined ? 'GET' : 'POST', socket:{remoteAddress:'sessions-' + address++},
    headers:{...(body === undefined ? {} : {'content-type':'application/json'}), ...(cookie ? {cookie} : {}),
      ...(token ? {authorization:'Bearer ' + token} : {}), ...(agent ? {'user-agent':agent} : {})}
  });
  const headers = new Map();
  const res = {statusCode:200, setHeader:(key,value) => headers.set(key,value), end(value) { this.body = String(value); }};
  await handleRequest(req,res);
  assert.equal(res.statusCode, expected, res.body);
  return {result:JSON.parse(res.body), cookie:headers.get('Set-Cookie')?.split(';')[0]};
}

test('device labels are coarse', () => {
  assert.equal(deviceLabel(android), 'Chrome on Android');
  assert.equal(deviceLabel(mac), 'Safari on Mac');
  assert.equal(deviceLabel('Mozilla/5.0 (Windows NT 10.0) Chrome/131.0 Safari/537.36 Edg/131.0'), 'Edge on Windows');
  assert.equal(deviceLabel(undefined), 'Unknown device');
});

test('people list their signed-in devices and sign out one of them', async () => {
  const email = 'devices@example.test';
  const phone = (await call('register', {email, password, name:'Devices', role:'family'}, {agent:android})).cookie;
  const laptop = (await call('login', {email, password}, {agent:mac})).cookie;
  const app = (await call('v1/mobile/login', {email, password})).result.accessToken;
  const other = (await call('register', {email:'someone@example.test', password, name:'Other', role:'family'})).cookie;

  await call('account/sessions', undefined, {}, 401);
  const {sessions} = (await call('account/sessions', undefined, {cookie:laptop})).result;
  assert.equal(sessions.length, 3);
  assert.deepEqual(sessions.map(item => [item.device, item.client, item.current]),
    [['Safari on Mac','web',true], ...sessions.slice(1).map(item => [item.device, item.client, false])]);
  assert.deepEqual(sessions.slice(1).map(item => item.device).sort(), ['Chrome on Android','Unknown device']);
  assert.ok(sessions.every(item => /^[a-f0-9]{16}$/.test(item.id) && item.created_at > 0 && item.last_seen_at > 0));

  const phoneId = sessions.find(item => item.device === 'Chrome on Android').id;
  // Nobody can end another account's session or their own current one here.
  await call('account/sessions/revoke', {id:phoneId}, {cookie:other}, 404);
  await call('account/sessions/revoke', {id:sessions[0].id}, {cookie:laptop}, 404);
  await call('account/sessions/revoke', {id:'not-an-id'}, {cookie:laptop}, 400);

  await call('account/sessions/revoke', {id:phoneId}, {cookie:laptop});
  assert.equal((await call('session', undefined, {cookie:phone})).result.user, null);
  assert.equal((await call('session', undefined, {cookie:laptop})).result.user.name, 'Devices');
  assert.equal((await call('session', undefined, {token:app})).result.user.name, 'Devices');
  await call('account/sessions/revoke', {id:phoneId}, {cookie:laptop}, 404);
  assert.equal((await call('account/sessions', undefined, {token:app})).result.sessions.length, 2);
});
