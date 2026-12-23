import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import { recoveryRoutes, codeMinutes, maxAttempts, maxCodesPerDay, resendSeconds } from './src/routes/recovery.mjs';
import { authLimits, clientAddress, limitAuth, limitInvitations } from './src/http.mjs';
import { createDelivery } from './src/delivery.mjs';
import { openDatabase } from './src/db.mjs';

const password = 'Local-pilot-password-123';
Object.assign(process.env, {GHARS_TEST:'1', DB_PATH:':memory:', COOKIE_SECURE:'0', ADMIN_EMAIL:'', DELIVERY_PROVIDER:'stub'});
const logged = [];
const originalLog = console.log;
console.log = line => logged.push(line);
const {handleRequest, delivery} = await import('./server.mjs');
console.log = originalLog;

let address = 0;
async function call(path, body, {cookie, token, ip = 'recovery-' + address++} = {}) {
  const req = Object.assign(Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]), {
    url:'/api/' + path, method:body === undefined ? 'GET' : 'POST', socket:{remoteAddress:ip},
    headers:{...(body === undefined ? {} : {'content-type':'application/json'}), ...(cookie ? {cookie} : {}), ...(token ? {authorization:'Bearer ' + token} : {})}
  });
  const headers = new Map();
  const res = {statusCode:200, setHeader:(key,value) => headers.set(key,value), end(value) { this.body = String(value); }};
  await handleRequest(req,res);
  return {status:res.statusCode, result:JSON.parse(res.body), cookie:headers.get('Set-Cookie')?.split(';')[0]};
}
const lastCode = (email, purpose) => delivery.outbox.findLast(item => item.to === email && item.purpose === purpose)?.code;

test('password recovery resets the password once and signs out every session', async () => {
  const email = 'reset@example.test';
  const account = await call('register', {email, password, name:'Reset', role:'family'});
  const mobile = await call('v1/mobile/login', {email, password});
  const sent = delivery.outbox.length;

  // Unknown accounts get the same answer and no message.
  assert.deepEqual(await call('password/forgot', {email:'nobody@example.test'}), {status:200, result:{ok:true}, cookie:undefined});
  assert.equal(delivery.outbox.length, sent);
  assert.equal((await call('password/forgot', {email:'not-an-email'})).status, 400);

  assert.equal((await call('v1/password/forgot', {email:' RESET@example.test '})).status, 200);
  const code = lastCode(email, 'password_reset');
  assert.match(code, /^\d{6}$/);
  assert.match(delivery.outbox.at(-1).text, new RegExp(`${code}.*expires in ${codeMinutes} minutes`));
  // A second request inside the cooldown does not send or replace the code.
  await call('password/forgot', {email});
  assert.equal(delivery.outbox.length, sent + 1);

  const next = 'A-brand-new-password-456';
  assert.equal((await call('password/reset', {email, code, newPassword:'short'})).status, 400);
  const wrong = code === '000000' ? '000001' : '000000';
  assert.equal((await call('password/reset', {email, code:wrong, newPassword:next})).status, 400);
  assert.equal((await call('password/reset', {email:'nobody@example.test', code, newPassword:next})).status, 400);
  assert.equal((await call('password/reset', {email, code, newPassword:next})).status, 200);
  // Single use.
  assert.equal((await call('password/reset', {email, code, newPassword:'Another-password-789'})).status, 400);

  assert.equal((await call('session', undefined, {cookie:account.cookie})).result.user, null);
  assert.equal((await call('session', undefined, {token:mobile.result.accessToken})).result.user, null);
  assert.equal((await call('login', {email, password})).status, 401);
  const signedIn = await call('login', {email, password:next});
  assert.equal(signedIn.status, 200);
  // Receiving the code proved the address.
  assert.equal((await call('session', undefined, {cookie:signedIn.cookie})).result.user.email_verified, 1);
});

test('signed-in users verify their email with a code', async () => {
  const email = 'verify@example.test';
  const {cookie} = await call('register', {email, password, name:'Verify', role:'professional'});
  assert.equal((await call('session', undefined, {cookie})).result.user.email_verified, 0);
  assert.equal((await call('account/email/send-code', {})).status, 401);
  assert.equal((await call('account/email/send-code', {}, {cookie})).status, 200);
  assert.equal((await call('account/email/send-code', {}, {cookie})).status, 429);
  const code = lastCode(email, 'email_verification');
  assert.equal((await call('account/email/verify', {code:'12345'}, {cookie})).status, 400);
  assert.equal((await call('account/email/verify', {code}, {cookie})).status, 200);
  assert.equal((await call('account/email/verify', {code}, {cookie})).status, 400);
  assert.equal((await call('session', undefined, {cookie})).result.user.email_verified, 1);
  assert.equal((await call('account/email/send-code', {}, {cookie})).status, 409);
  // Codes for one purpose never satisfy the other.
  await call('password/forgot', {email});
  assert.equal((await call('account/email/verify', {code:lastCode(email, 'password_reset')}, {cookie})).status, 400);
});

test('codes expire, lock after repeated wrong guesses and are stored only as hashes', async () => {
  const database = openDatabase(':memory:');
  const {db, get, run} = database;
  run("INSERT INTO users(email,name,password,role) VALUES ('one@example.test','One','old','family')");
  const stub = createDelivery({provider:'stub', log:() => {}});
  let clock = 1_000_000;
  const routes = recoveryRoutes({...database, delivery:stub, limit:() => {}, now:() => clock});
  const forgot = () => routes['POST /api/password/forgot']({body:{email:'one@example.test'}, req:{}});
  const reset = code => routes['POST /api/password/reset']({body:{email:'one@example.test', code, newPassword:'Long-enough-password'}, req:{}});

  await forgot();
  const {code} = stub.outbox.at(-1);
  assert.ok(!JSON.stringify(db.prepare('SELECT * FROM verification_codes').all()).includes(code));
  clock += codeMinutes * 60_000;
  await assert.rejects(reset(code), {status:400});

  clock += 60_000;
  await forgot();
  const fresh = stub.outbox.at(-1).code;
  const wrong = fresh === '999999' ? '999998' : '999999';
  for (let guess = 0; guess < maxAttempts; guess++) await assert.rejects(reset(wrong), {status:400});
  await assert.rejects(reset(fresh), {status:400});
  assert.equal(get('SELECT password FROM users').password, 'old');

  clock += 60_000;
  await forgot();
  await reset(stub.outbox.at(-1).code);
  assert.notEqual(get('SELECT password FROM users').password, 'old');
  assert.deepEqual(db.prepare('SELECT action FROM audit').all().map(row => row.action).slice(-1), ['password_reset_completed']);
});

test('each account gets a limited number of codes per day', async () => {
  const database = openDatabase(':memory:');
  database.run("INSERT INTO users(email,name,password,role) VALUES ('cap@example.test','Cap','old','family')");
  const user = database.get('SELECT id,email FROM users');
  const stub = createDelivery({provider:'stub', log:() => {}});
  let clock = 5_000_000;
  const routes = recoveryRoutes({...database, delivery:stub, limit:() => {}, now:() => clock});
  const forgot = () => routes['POST /api/password/forgot']({body:{email:'cap@example.test'}, req:{}});
  const sendVerification = () => routes['POST /api/account/email/send-code']({user});

  for (let sent = 0; sent < maxCodesPerDay; sent++) {
    await forgot();
    clock += resendSeconds * 1000;
  }
  assert.equal(stub.outbox.length, maxCodesPerDay);
  // Capped requests still get the same answer, but nothing is sent or replaced.
  const stored = database.get('SELECT code_hash FROM verification_codes').code_hash;
  assert.deepEqual(await forgot(), {ok:true});
  assert.equal(stub.outbox.length, maxCodesPerDay);
  assert.equal(database.get('SELECT code_hash FROM verification_codes').code_hash, stored);

  // The cap is per purpose: email verification has its own allowance, with a clear error once used up.
  for (let sent = 0; sent < maxCodesPerDay; sent++) {
    await sendVerification();
    clock += resendSeconds * 1000;
  }
  await assert.rejects(sendVerification(), {status:429, message:/too many codes today/});

  clock += 86_400_000;
  await forgot();
  assert.equal(stub.outbox.length, maxCodesPerDay * 2 + 1);
});

test('rate limits use the address set by a trusted proxy only', () => {
  const req = {socket:{remoteAddress:'10.0.0.1'}, headers:{'x-real-ip':'203.0.113.7', 'x-forwarded-for':'198.51.100.9, 203.0.113.8'}};
  assert.equal(clientAddress(req, {}), '10.0.0.1');
  assert.equal(clientAddress(req, {TRUST_PROXY:'1'}), '203.0.113.7');
  assert.equal(clientAddress(req, {RAILWAY_ENVIRONMENT:'production'}), '203.0.113.7');
  assert.equal(clientAddress({...req, headers:{'x-forwarded-for':'198.51.100.9, 203.0.113.8'}}, {TRUST_PROXY:'1'}), '203.0.113.8');
  assert.equal(clientAddress({...req, headers:{'x-real-ip':'<script>'}}, {TRUST_PROXY:'1'}), '10.0.0.1');
});

test('the stub sender never prints codes in production and unknown providers fail fast', async () => {
  const lines = [];
  const production = createDelivery({provider:'stub', production:true, log:line => lines.push(line)});
  await assert.rejects(production.send({channel:'email', to:'a@example.test', purpose:'password_reset', code:'123456', minutes:15}), /not configured/);
  assert.equal(production.outbox.length, 0);
  assert.equal(lines.length, 0);
  const development = createDelivery({provider:'stub', production:false, log:line => lines.push(line)});
  await development.send({channel:'email', to:'a@example.test', purpose:'password_reset', code:'123456', minutes:15});
  assert.match(lines[0], /123456/);
  assert.throws(() => createDelivery({provider:'carrier-pigeon'}), /Unknown DELIVERY_PROVIDER/);
});

test('Resend sends both code types privately to one recipient', async () => {
  const sent = [];
  const sender = createDelivery({provider:'resend', apiKey:'test-only', from:'care@example.test',
    request: async (url, options) => {
      assert.equal(url, 'https://api.resend.com/emails');
      assert.equal(options.headers.Authorization, 'Bearer test-only');
      assert.equal(options.method, 'POST');
      assert.equal(options.redirect, 'error');
      assert.ok(options.signal instanceof AbortSignal);
      sent.push(JSON.parse(options.body));
      return Response.json({id:'test-message-id'});
    }});
  for (const purpose of ['password_reset','email_verification']) {
    await sender.send({purpose, to:'user@example.test', code:'012345', minutes:15});
    const mail = sent.at(-1);
    assert.equal(mail.from, 'care@example.test');
    assert.deepEqual(mail.to, ['user@example.test']);
    assert.match(mail.subject, purpose === 'password_reset' ? /Reset/ : /Verify/);
    assert.match(mail.text, /012345.*15 minutes/);
    assert.deepEqual(Object.keys(mail).sort(), ['from', 'subject', 'text', 'to']);
  }
  await assert.rejects(sender.send({to:'a@example.test,b@example.test'}), /Invalid recipient/);
  assert.equal(sent.length, 2);
});

test('Resend requires credentials and redacts provider errors', async () => {
  assert.throws(() => createDelivery({provider:'resend', apiKey:''}), /RESEND_API_KEY/);
  for (const request of [async () => Response.json({}), async () => new Response('private', {status:403}), async () => {throw Error('private');}]) {
    const sender = createDelivery({provider:'resend', apiKey:'test-only', request});
    await assert.rejects(sender.send({to:'user@example.test',purpose:'password_reset',code:'123456',minutes:15}),
      error => /^Resend /.test(error.message) && !error.message.includes('private'));
  }
});

test('changing a password invalidates outstanding reset codes and other sessions', async () => {
  const email = 'changed@example.test';
  const {cookie} = await call('register', {email, password, name:'Changed', role:'family'});
  const mobile = await call('v1/mobile/login', {email, password});
  await call('password/forgot', {email});
  const code = lastCode(email, 'password_reset');
  const next = 'Changed-password-456';
  assert.equal((await call('account/password', {currentPassword:password, newPassword:next}, {cookie})).status, 200);
  assert.equal((await call('password/reset', {email, code, newPassword:'Unwanted-password-789'})).status, 400);
  assert.equal((await call('session', undefined, {cookie})).result.user.email, email);
  assert.equal((await call('session', undefined, {token:mobile.result.accessToken})).result.user, null);
  assert.equal((await call('login', {email, password:next})).status, 200);
  await call('password/forgot', {email});
  assert.equal((await call('password/reset', {email, code:lastCode(email, 'password_reset'), newPassword:password})).status, 200);
});

test('website verification and reset codes work through the Resend adapter', async t => {
  const email = 'delivery@example.test';
  const messages = [];
  const resend = createDelivery({
    provider:'resend', apiKey:'test-only', from:'care@example.test',
    request:async (url, init) => {
      messages.push(JSON.parse(init.body));
      return Response.json({id:'receipt-' + messages.length});
    }
  });
  t.mock.method(delivery, 'send', resend.send);
  const {cookie} = await call('register', {email, password, name:'Delivery', role:'family'});
  assert.equal((await call('account/email/send-code', {}, {cookie})).status, 200);
  const codeFor = (index, subject) => {
    const mail = messages[index];
    assert.deepEqual(mail.to, [email]);
    assert.equal(mail.subject, subject);
    return mail.text.match(/\b\d{6}\b/)[0];
  };
  const code = codeFor(0, 'Verify your GharSahyogi email address');
  assert.equal((await call('account/email/verify', {code}, {cookie})).status, 200);
  assert.equal((await call('password/forgot', {email})).status, 200);
  const resetCode = codeFor(1, 'Reset your GharSahyogi password');
  assert.equal((await call('password/reset', {email, code:resetCode, newPassword:password + '-new'})).status, 200);
  assert.equal(messages.length, 2);
});

test('people sharing one address can sign in while each account stays tightly limited', () => {
  const from = address => ({socket:{remoteAddress:address}, headers:{}});
  const tooMany = {status:429};
  for (let i = 0; i < 60; i++) limitAuth(from('192.0.2.1'), `person${i}@example.test`);

  // One account: ten tries, however the email is typed. Other accounts and addresses are unaffected.
  for (let i = 0; i < authLimits.account; i++) limitAuth(from('192.0.2.2'), 'target@example.test');
  assert.throws(() => limitAuth(from('192.0.2.2'), ' Target@Example.test '), tooMany);
  limitAuth(from('192.0.2.2'), 'other@example.test');
  limitAuth(from('192.0.2.3'), 'target@example.test');

  // One address trying many accounts still stops.
  for (let i = 0; i < authLimits.address; i++) limitAuth(from('192.0.2.4'), `spray${i}@example.test`);
  assert.throws(() => limitAuth(from('192.0.2.4'), 'next@example.test'), tooMany);

  for (let i = 0; i < authLimits.invitation; i++) limitInvitations(from('192.0.2.5'));
  assert.throws(() => limitInvitations(from('192.0.2.5')), tooMany);
});

test('the sign-in route limits by email', async () => {
  const statuses = [];
  for (let i = 0; i <= authLimits.account; i++) {
    statuses.push((await call('login', {email:'limited@example.test', password:'wrong-password-123'}, {ip:'192.0.2.50'})).status);
  }
  assert.deepEqual([...new Set(statuses.slice(0, -1))], [401]);
  assert.equal(statuses.at(-1), 429);
  assert.equal((await call('login', {email:'someone-else@example.test', password:'wrong-password-123'}, {ip:'192.0.2.50'})).status, 401);
});
