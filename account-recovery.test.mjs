import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import { accountRecovery, codeMinutes, maxAttempts } from './account-recovery.mjs';
import { createDelivery } from './delivery.mjs';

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
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE, password TEXT NOT NULL);
    CREATE TABLE sessions (token TEXT PRIMARY KEY, user_id INTEGER NOT NULL, expires INTEGER NOT NULL);
    CREATE TABLE audit (actor INTEGER, action TEXT, subject INTEGER);
    INSERT INTO users VALUES (1,'one@example.test','old');`);
  const get = (sql, ...args) => db.prepare(sql).get(...args);
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  const transaction = fn => { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } };
  const fail = (status, message) => { throw Object.assign(new Error(message), {status}); };
  const stub = createDelivery({provider:'stub', log:() => {}});
  let clock = 1_000_000;
  const recovery = accountRecovery({db, get, run, transaction, fail, delivery:stub, limit:() => {}, now:() => clock,
    audit:(actor, action, subject) => run('INSERT INTO audit VALUES (?,?,?)', actor, action, subject),
    passwordHash:async value => 'hashed:' + value, digest:value => createHash('sha256').update(value).digest('hex')});
  const reset = code => recovery.handle('/api/password/reset', {email:'one@example.test', code, newPassword:'Long-enough-password'}, {req:{}});

  await recovery.handle('/api/password/forgot', {email:'one@example.test'}, {req:{}});
  const {code} = stub.outbox.at(-1);
  assert.ok(!JSON.stringify(db.prepare('SELECT * FROM verification_codes').all()).includes(code));
  clock += codeMinutes * 60_000;
  await assert.rejects(reset(code), {status:400});

  clock += 60_000;
  await recovery.handle('/api/password/forgot', {email:'one@example.test'}, {req:{}});
  const fresh = stub.outbox.at(-1).code;
  const wrong = fresh === '999999' ? '999998' : '999999';
  for (let guess = 0; guess < maxAttempts; guess++) await assert.rejects(reset(wrong), {status:400});
  await assert.rejects(reset(fresh), {status:400});
  assert.equal(get('SELECT password FROM users').password, 'old');

  clock += 60_000;
  await recovery.handle('/api/password/forgot', {email:'one@example.test'}, {req:{}});
  await reset(stub.outbox.at(-1).code);
  assert.equal(get('SELECT password FROM users').password, 'hashed:Long-enough-password');
  assert.deepEqual(db.prepare('SELECT action FROM audit').all().map(row => row.action).slice(-1), ['password_reset_completed']);
});

test('the stub sender never prints codes in production and unknown providers fail fast', async () => {
  const lines = [];
  const production = createDelivery({provider:'stub', production:true, log:line => lines.push(line)});
  await production.send({channel:'email', to:'a@example.test', purpose:'password_reset', code:'123456', minutes:15});
  assert.doesNotMatch(lines[0], /123456|a@example\.test/);
  const development = createDelivery({provider:'stub', production:false, log:line => lines.push(line)});
  await development.send({channel:'email', to:'a@example.test', purpose:'password_reset', code:'123456', minutes:15});
  assert.match(lines[1], /123456/);
  assert.throws(() => createDelivery({provider:'carrier-pigeon'}), /Unknown DELIVERY_PROVIDER/);
});
