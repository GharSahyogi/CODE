import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import { openDatabase } from './src/db.mjs';
import { notifier, sendDueEmails, retryMinutes } from './src/notifications.mjs';
import { createDelivery } from './src/delivery.mjs';

const password = 'Local-pilot-password-123';
Object.assign(process.env, {GHARS_TEST:'1', DB_PATH:':memory:', COOKIE_SECURE:'0', ADMIN_EMAIL:'', DELIVERY_PROVIDER:'stub'});
const logged = [];
const originalLog = console.log;
console.log = line => logged.push(line);
const {handleRequest, delivery, sendNotificationEmails} = await import('./server.mjs');
console.log = originalLog;

let address = 0;
async function call(path, body, cookie, expected = 200) {
  const req = Object.assign(Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]), {
    url:'/api/' + path, method:body === undefined ? 'GET' : 'POST', socket:{remoteAddress:'mail-' + address++},
    headers:{...(body === undefined ? {} : {'content-type':'application/json'}), ...(cookie ? {cookie} : {})}
  });
  const headers = new Map();
  const res = {statusCode:200, setHeader:(key,value) => headers.set(key,value), end(value) { this.body = String(value); }};
  await handleRequest(req,res);
  assert.equal(res.statusCode, expected, res.body);
  return {result:JSON.parse(res.body), cookie:headers.get('Set-Cookie')?.split(';')[0]};
}
const notices = () => delivery.outbox.filter(item => item.kind === 'notice');

test('people can turn update emails off and on', async () => {
  const email = 'mail@example.test';
  const {cookie} = await call('register', {email, password, name:'Mail', role:'family'});
  assert.equal((await call('session', undefined, cookie)).result.user.email_notifications, 1);

  // Unverified addresses get no email.
  await call('requirements', {category:'Cooking', locality:'Test', schedule:'Weekdays', budget:1, budget_unit:'month', details:''}, cookie);
  await call('account/email/send-code', {}, cookie);
  const code = delivery.outbox.findLast(item => item.purpose === 'email_verification').code;
  await call('account/email/verify', {code}, cookie);
  assert.equal(await sendNotificationEmails(), 0);

  await call('account/email-notifications', {enabled:false}, cookie);
  assert.equal((await call('session', undefined, cookie)).result.user.email_notifications, 0);
  await call('account/email-notifications', {enabled:true}, cookie);
  await call('account/email-notifications', {enabled:'no'}, cookie, 400);
  await call('account/email-notifications', {enabled:false}, undefined, 401);
  assert.equal((await call('session', undefined, cookie)).result.user.email_notifications, 1);
});

test('the worker retries with backoff, gives up, and respects opting out', async () => {
  const database = openDatabase(':memory:');
  const {run} = database;
  run("INSERT INTO users(email,name,password,role,email_verified_at) VALUES ('a@example.test','A','x','family','2026-01-01'),('b@example.test','B','x','family',NULL)");
  const notify = notifier(database);
  let clock = Date.now() + 1000;
  const sent = [];
  let failing = true;
  const flaky = {async sendNotice(notice) { if (failing) throw new Error('Resend rejected the email (HTTP 500).'); sent.push(notice); }};
  const send = () => sendDueEmails(database, flaky, {now:() => clock, origin:'https://example.test'});

  notify.notify(1, 'profile_approved', 1);
  notify.notify(2, 'profile_approved', 2);
  assert.equal(database.get('SELECT count(*) AS n FROM email_outbox').n, 1, 'unverified addresses are not queued');

  assert.equal(await send(), 0);
  let row = database.get('SELECT * FROM email_outbox');
  assert.deepEqual([row.attempts, row.next_attempt_at, row.last_error], [1, clock + retryMinutes[0] * 60_000, 'Resend rejected the email (HTTP 500).']);
  assert.equal(await send(), 0, 'not due yet');
  assert.equal(database.get('SELECT attempts FROM email_outbox').attempts, 1);

  failing = false;
  clock += retryMinutes[0] * 60_000;
  assert.equal(await send(), 1);
  assert.match(sent[0].text, /Our team approved your profile\.[\s\S]*https:\/\/example\.test\/#updates[\s\S]*turn off these emails/);
  assert.equal(sent[0].to, 'a@example.test');
  assert.equal(await send(), 0, 'sent once');

  // Persistent failure stops after the last retry.
  failing = true;
  notify.notify(1, 'introduction_connected', 3);
  for (const wait of [0, ...retryMinutes]) { clock += wait * 60_000; await send(); }
  row = database.get('SELECT * FROM email_outbox ORDER BY id DESC');
  assert.equal(row.attempts, retryMinutes.length + 1);
  assert.ok(row.failed_at);
  clock += 1e9;
  await send();
  assert.equal(database.get('SELECT attempts FROM email_outbox ORDER BY id DESC').attempts, retryMinutes.length + 1);

  // Opting out after queueing cancels the email.
  failing = false;
  notify.notify(1, 'family_declined', 4);
  run('UPDATE users SET email_notifications=0 WHERE id=1');
  assert.equal(await send(), 0);
  assert.match(database.get('SELECT last_error FROM email_outbox ORDER BY id DESC').last_error, /opted out/);
  notify.notify(1, 'family_declined', 5);
  assert.equal(database.get('SELECT count(*) AS n FROM email_outbox').n, 3, 'nothing new is queued while opted out');
});

test('the stub refuses notices in production and Resend sends them as plain text', async () => {
  const stub = createDelivery({provider:'stub', production:true, log:() => {}});
  await assert.rejects(stub.sendNotice({to:'a@example.test', subject:'s', text:'t'}), /not configured/);
  const requests = [];
  const resend = createDelivery({provider:'resend', apiKey:'re_test', request:async (url, init) => {
    requests.push(JSON.parse(init.body));
    return {ok:true, status:200, json:async () => ({id:'email_1'})};
  }});
  await resend.sendNotice({to:'a@example.test', subject:'Update from GharSahyogi', text:'Body'});
  assert.deepEqual(requests[0].to, ['a@example.test']);
  assert.equal(requests[0].subject, 'Update from GharSahyogi');
  assert.equal(requests[0].text, 'Body');
});

test('an opt-out during the first send stops the remaining emails in that batch', async () => {
  const database = openDatabase(':memory:');
  database.run("INSERT INTO users(email,name,password,role,email_verified_at) VALUES ('a@example.test','A','x','family','2026-01-01')");
  const {notify} = notifier(database);
  notify(1, 'introduction_accepted', 1);
  notify(1, 'introduction_connected', 1);
  const sender = {async sendNotice() {
    database.run('UPDATE users SET email_notifications=0 WHERE id=1');
  }};
  assert.equal(await sendDueEmails(database, sender), 1);
  assert.match(database.get('SELECT last_error FROM email_outbox ORDER BY id DESC').last_error, /opted out/);
  database.db.close();
});

test('overlapping workers cannot both send the second queued message', async () => {
  const database = openDatabase(':memory:');
  database.run("INSERT INTO users(email,name,password,role,email_verified_at) VALUES ('a@example.test','A','x','family','2026-01-01')");
  const {notify} = notifier(database);
  notify(1, 'introduction_accepted', 1);
  notify(1, 'introduction_connected', 1);
  const messages = [];
  const sender = {async sendNotice({text}) { messages.push(text); }};
  const counts = await Promise.all([sendDueEmails(database, sender), sendDueEmails(database, sender)]);
  assert.deepEqual(counts, [1, 1]);
  assert.equal(new Set(messages).size, 2);
  database.db.close();
});
