import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { test } from 'node:test';

const password = 'Local-pilot-password-123';
Object.assign(process.env, {GHARS_TEST:'1', DB_PATH:':memory:', COOKIE_SECURE:'0', DELIVERY_PROVIDER:'stub',
  ADMIN_EMAIL:'owner@example.test', ADMIN_PASSWORD:password});
const { handleRequest, delivery } = await import('./server.mjs');

let address = 0;
async function call(path, body, cookie, status = 200) {
  const req = Object.assign(Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]), {
    url:'/api/' + path, method:body === undefined ? 'GET' : 'POST', socket:{remoteAddress:'team-' + address++},
    headers:{...(body === undefined ? {} : {'content-type':'application/json'}), ...(cookie ? {cookie} : {})}
  });
  const headers = {};
  const res = {statusCode:200, setHeader(name, value) { headers[name.toLowerCase()] = value; }, end(value) { this.body = String(value); }};
  await handleRequest(req, res);
  assert.equal(res.statusCode, status, `${path}: ${res.body}`);
  return {...JSON.parse(res.body), cookie:headers['set-cookie']?.toString().split(';')[0]};
}
const owner = (await call('login', {email:'owner@example.test', password})).cookie;

test('an administrator invites a colleague with a single-use link', async () => {
  const family = (await call('register', {email:'home@example.test', name:'Home', role:'family', password})).cookie;
  await call('admin/team', {}, family, 403);
  await call('admin/team/invite', {email:'new@example.test'}, family, 403);
  await call('admin/team/invite', {email:'home@example.test'}, owner, 409);
  await call('admin/team/invite', {email:'not an email'}, owner, 400);

  const first = await call('admin/team/invite', {email:'New@Example.test'}, owner);
  const second = await call('admin/team/invite', {email:'new@example.test'}, owner);
  const tokenOf = link => new URL(link).hash.slice('#team='.length);
  const join = {name:'New Colleague', password};
  await call('team/join', {...join, token:tokenOf(first.link)}, undefined, 404); // Replaced by the second.
  await call('team/join', {...join, token:tokenOf(second.link), password:'short'}, undefined, 400);
  await call('team/join', {...join, token:tokenOf(second.link)});
  await call('team/join', {...join, token:tokenOf(second.link)}, undefined, 404);

  const colleague = (await call('login', {email:'new@example.test', password})).cookie;
  const {members, invitations} = await call('admin/team', {}, colleague);
  assert.deepEqual(members.map(item => [item.name, item.you]), [['Pilot administrator', false], ['New Colleague', true]]);
  assert.deepEqual(invitations, []);

  const spare = await call('admin/team/invite', {email:'spare@example.test'}, owner);
  const {invitations:[open]} = await call('admin/team', {}, owner);
  assert.ok(!JSON.stringify(open).includes(tokenOf(spare.link)));
  await call('admin/team/revoke', {id:open.id}, owner);
  await call('team/join', {...join, token:tokenOf(spare.link)}, undefined, 404);

  // Removing someone signs them out, stops their alerts and frees the address.
  await call('admin/team/remove', {id:members[1].id}, colleague, 400);
  await call('admin/team/remove', {id:members[1].id}, owner);
  await call('admin/team', {}, colleague, 401);
  await call('login', {email:'new@example.test', password}, undefined, 401);
  await call('admin/team/invite', {email:'new@example.test'}, owner);
});

test('removing an administrator cancels the invitations they sent', async () => {
  const {link} = await call('admin/team/invite', {email:'helper@example.test'}, owner);
  const join = {name:'Helper', password};
  await call('team/join', {...join, token:new URL(link).hash.slice(6)});
  const helper = (await call('login', {email:'helper@example.test', password})).cookie;
  const {link:later} = await call('admin/team/invite', {email:'friend@example.test'}, helper);
  const {members} = await call('admin/team', {}, owner);
  await call('admin/team/remove', {id:members.find(item => item.name === 'Helper').id}, owner);
  await call('team/join', {name:'Friend', password, token:new URL(later).hash.slice(6)}, undefined, 404);
});

test('sign-in codes: email, recovery codes and limits', async () => {
  await call('account/sign-in-code', {enabled:true, password}, owner, 409); // The email is not verified yet.
  await call('account/email/send-code', {}, owner);
  await call('account/email/verify', {code:delivery.outbox.at(-1).code}, owner);
  await call('account/sign-in-code', {enabled:true, password:'Wrong-password-1234'}, owner, 403);
  const {recoveryCodes} = await call('account/sign-in-code', {enabled:true, password}, owner);
  assert.equal(recoveryCodes.length, 8);

  const start = async () => {
    const result = await call('login', {email:'owner@example.test', password});
    assert.equal(result.codeRequired, true);
    assert.equal(result.cookie, undefined, 'no session before the code');
    return result;
  };
  const {challenge, delivered} = await start();
  assert.equal(delivered, true);
  const sent = delivery.outbox.at(-1);
  assert.equal(sent.purpose, 'sign_in');
  await call('login/code', {challenge, code:sent.code === '000000' ? '000001' : '000000'}, undefined, 401);
  await call('login/code', {challenge:'f'.repeat(64), code:sent.code}, undefined, 401);
  const signedIn = await call('login/code', {challenge, code:sent.code});
  assert.ok((await call('session', undefined, signedIn.cookie)).user);
  await call('login/code', {challenge, code:sent.code}, undefined, 401);

  // A code stops working after five wrong guesses.
  const guessed = await start();
  const right = delivery.outbox.at(-1).code;
  for (let i = 0; i < 5; i++) await call('login/code', {challenge:guessed.challenge, code:String((Number(right) + 1 + i) % 1_000_000).padStart(6, '0')}, undefined, 401);
  await call('login/code', {challenge:guessed.challenge, code:right}, undefined, 401);

  // Recovery codes work once, even when email cannot be delivered.
  const send = delivery.send;
  delivery.send = async () => { throw new Error('mail is down'); };
  const offline = await start();
  delivery.send = send;
  assert.equal(offline.delivered, false);
  await call('login/code', {challenge:offline.challenge, code:recoveryCodes[0].toUpperCase()});
  await call('login/code', {challenge:(await start()).challenge, code:recoveryCodes[0]}, undefined, 401);
  await call('mobile/login'.replace('mobile', 'v1/mobile'), {email:'owner@example.test', password}, undefined, 403);

  await call('account/sign-in-code', {enabled:false, password}, owner);
  assert.ok((await call('login', {email:'owner@example.test', password})).cookie);
});

test('monitors can ask for headers only', async () => {
  for (const [url, status] of [['/', 200], ['/healthz', 200], ['/missing', 404]]) {
    const res = {statusCode:200, setHeader() {}, end() {}};
    await handleRequest({url, method:'HEAD', headers:{}, socket:{remoteAddress:'monitor'}}, res);
    assert.equal(res.statusCode, status, url);
  }
});
