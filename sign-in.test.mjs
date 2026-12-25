import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, verify } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join as path } from 'node:path';

const folder = mkdtempSync(path(tmpdir(), 'gs-sign-in-'));
const apple = generateKeyPairSync('ec', { namedCurve:'P-256' });
Object.assign(process.env, { TEST_DB:path(folder, 'site.sqlite'), GOOGLE_CLIENT_ID:'google-id', GOOGLE_CLIENT_SECRET:'google-secret', APPLE_CLIENT_ID:'in.example.web', APPLE_TEAM_ID:'TEAM123456', APPLE_KEY_ID:'KEY1234567',
  APPLE_PRIVATE_KEY:apple.privateKey.export({ type:'pkcs8', format:'pem' }).replaceAll('\n', '\\n'), SMS_PROVIDER:'stub', PUBLIC_ORIGIN:'https://gharsahyogi.in' });
const { call, join, password, request, signInAdmin } = await import('./scripts/test-app.mjs');
const { openDatabase } = await import('./src/db.mjs');
const { smsProvider } = await import('./src/sms.mjs');
const { providerReady } = await import('./src/identity.mjs');
const db = openDatabase(process.env.TEST_DB);
test.after(() => { db.db.close(); rmSync(folder, { recursive:true, force:true }); });

// Stands in for Google's and Apple's servers.
let next, asked;
globalThis.fetch = async (url, options) => {
  asked = { url:String(url), body:Object.fromEntries(options.body) };
  return new Response(JSON.stringify(next.error ? { error:next.error } : { id_token:['e30', Buffer.from(JSON.stringify(next)).toString('base64url'), 'x'].join('.') }), { status:next.error ? 400 : 200 });
};
const cookieOf = response => [response.headers['set-cookie']].flat().filter(Boolean).map(String).find(value => value.startsWith('gs_'))?.split(';')[0];
async function begin(provider, { cookie, ...body } = {}) {
  const response = await request('/api/sign-in/start', { method:'POST', body:{ provider, ...body }, cookie });
  assert.equal(response.status, 200, response.text);
  const url = new URL(JSON.parse(response.text).url);
  return { url, flow:cookieOf(response), state:url.searchParams.get('state'), nonce:url.searchParams.get('nonce') };
}
const claims = (provider, nonce, extra) => ({ iss:provider === 'google' ? 'https://accounts.google.com' : 'https://appleid.apple.com', aud:provider === 'google' ? 'google-id' : 'in.example.web', exp:Date.now() / 1000 + 600, nonce, email_verified:true, ...extra });
async function arrive(provider, attempt, extra, { cookie = attempt.flow, user } = {}) {
  next = extra.error ? extra : claims(provider, attempt.nonce, extra);
  const query = `/sign-in/${provider}/return?state=${encodeURIComponent(attempt.state)}`;
  if (provider === 'apple') {
    // Apple posts from its own site, so no cookies come along.
    const posted = await request('/sign-in/apple/return', { method:'POST', body:new URLSearchParams({ state:attempt.state, code:'code', ...(user ? { user:JSON.stringify(user) } : {}) }).toString(), headers:{ 'content-type':'application/x-www-form-urlencoded' } });
    assert.deepEqual([posted.status, posted.headers.location], [303, query]);
    assert.ok(!posted.headers.location.includes('code='));
  }
  const response = await request(query + (provider === 'google' ? '&code=code' : ''), { cookie });
  assert.equal(response.status, 303);
  return { outcome:response.headers.location, cookie:cookieOf(response) };
}
const visit = async (provider, extra, options = {}) => { const attempt = await begin(provider, options.start); return { ...attempt, ...await arrive(provider, attempt, extra, options) }; };
const finish = (flow, body = {}, status = 200) => call('sign-in/finish', { role:'family', name:'New Person', consent:true, ...body }, flow, status);
const me = async cookie => (await call('session', undefined, cookie)).user;
const lastCode = () => smsProvider().outbox.at(-1).code;

test('nothing is offered until its keys are set', () => {
  assert.equal(providerReady('google', {}), false);
  assert.equal(providerReady('apple', { APPLE_CLIENT_ID:'x', APPLE_TEAM_ID:'x', APPLE_KEY_ID:'x' }), false);
  assert.equal(providerReady('toString', process.env), false);
  assert.equal(smsProvider({}), null);
  assert.equal(smsProvider({ SMS_PROVIDER:'stub', COOKIE_SECURE:'1' }), null, 'the test provider never runs on the live site');
});

test('someone new joins with Google, and comes back without a second account', async () => {
  const first = await visit('google', { sub:'g-1', email:'New.Person@gmail.com', name:'New Person' }, { start:{ role:'professional' } });
  assert.equal(first.url.origin, 'https://accounts.google.com');
  assert.equal(first.url.searchParams.get('redirect_uri'), 'https://gharsahyogi.in/sign-in/google/return');
  assert.equal(createHash('sha256').update(asked.body.code_verifier).digest('base64url'), first.url.searchParams.get('code_challenge'));
  assert.equal(first.outcome, '/#sign-in=finish');
  assert.deepEqual(await call('sign-in/pending', {}, first.flow).then(({ cookie, ...person }) => person), { kind:'google', name:'New Person', email:'new.person@gmail.com', phone:null, role:'professional' });
  await finish(first.flow, { consent:false }, 400);
  await finish(first.flow, { role:'admin' }, 400);
  const { cookie } = await finish(first.flow);
  assert.deepEqual([(await me(cookie)).email, (await me(cookie)).email_verified, (await me(cookie)).role], ['new.person@gmail.com', 1, 'family']);
  await finish(first.flow, {}, 404); // Used up.
  const again = await visit('google', { sub:'g-1', email:'changed@elsewhere.test' });
  assert.equal(again.outcome, '/#sign-in=done');
  assert.equal((await me(again.cookie)).email, 'new.person@gmail.com', 'the Google account decides, not its address');
  // No password: it can't be used to sign in, change or delete with, and removing Google would lock them out.
  await call('account/password', { currentPassword:'x', newPassword:password }, cookie, 409);
  await call('account/sign-in/remove', { provider:'google' }, cookie, 409);
  await call('account/delete', { confirm:'DELETE' }, cookie);
  assert.equal(db.get("SELECT count(*) AS n FROM identities WHERE subject='g-1'").n, 0);
  assert.equal((await visit('google', { sub:'g-1', email:'new.person@gmail.com' })).outcome, '/#sign-in=finish', 'a deleted account stays deleted');
});

test('Apple posts back without cookies and still ends in the right browser', async () => {
  const attempt = await visit('apple', { sub:'a-1', email:'abc@privaterelay.appleid.com', email_verified:'true' }, { user:{ name:{ firstName:'Meera', lastName:'Shah' } } });
  assert.equal(attempt.url.searchParams.get('response_mode'), 'form_post');
  const [head, body, signature] = asked.body.client_secret.split('.');
  assert.ok(verify('sha256', Buffer.from(head + '.' + body), { key:apple.publicKey, dsaEncoding:'ieee-p1363' }, Buffer.from(signature, 'base64url')));
  assert.deepEqual([JSON.parse(Buffer.from(head, 'base64url')).kid, JSON.parse(Buffer.from(body, 'base64url')).sub], ['KEY1234567', 'in.example.web']);
  assert.equal(attempt.outcome, '/#sign-in=finish');
  assert.equal((await call('sign-in/pending', {}, attempt.flow)).name, 'Meera Shah');
  // Someone who shares no email still gets an account.
  const hidden = await visit('apple', { sub:'a-2' });
  const { cookie } = await finish(hidden.flow);
  assert.deepEqual([(await me(cookie)).email, (await me(cookie)).link_only], ['', 1]);
  assert.equal((await visit('apple', { sub:'a-2' })).outcome, '/#sign-in=done');
});

test('an answer only works once, in the browser that asked, and if it matches the question', async () => {
  const mine = await begin('google');
  const theirs = await begin('google');
  assert.equal((await arrive('google', mine, { sub:'g-2', email:'x@gmail.com' }, { cookie:theirs.flow })).outcome, '/#sign-in=expired', 'another browser');
  assert.equal((await arrive('google', mine, { sub:'g-2', email:'x@gmail.com' }, { cookie:'none=1' })).outcome, '/#sign-in=expired', 'no browser');
  assert.equal((await arrive('google', mine, { sub:'g-2', email:'x@gmail.com' })).outcome, '/#sign-in=finish');
  assert.equal((await arrive('google', mine, { sub:'g-2', email:'x@gmail.com' })).outcome, '/#sign-in=expired', 'twice');
  for (const wrong of [{ nonce:'other' }, { aud:'someone-else' }, { aud:['google-id', 'x'] }, { iss:'https://evil.example' }, { exp:1 }, { exp:'x' }, { sub:'' }, { sub:7 }, { error:'invalid_grant' }]) {
    assert.equal((await visit('google', { sub:'g-3', email:'y@gmail.com', ...wrong })).outcome, '/#sign-in=failed', JSON.stringify(wrong));
  }
  const cancelled = await begin('google');
  assert.equal((await request(`/sign-in/google/return?error=access_denied&state=${cancelled.state}`, { cookie:cancelled.flow })).headers.location, '/#sign-in=cancelled');
  assert.equal((await request('/sign-in/google/return', {})).headers.location, '/#sign-in=expired');
});

test('nobody gets into an existing account with an address that proves nothing', async () => {
  await join('Careful Owner', 'family', { email:'owner@gmail.com' });
  // Not confirmed here yet: whoever registered it may not own it.
  assert.equal((await visit('google', { sub:'g-10', email:'owner@gmail.com' })).outcome, '/#sign-in=exists');
  db.run("UPDATE users SET email_verified_at='2027-01-01' WHERE email='owner@gmail.com'");
  assert.equal((await visit('google', { sub:'g-11', email:'owner@gmail.com', email_verified:false })).outcome, '/#sign-in=finish', 'Google has not checked it, so it is not used at all');
  const done = await visit('google', { sub:'g-10', email:'owner@gmail.com' });
  assert.deepEqual([done.outcome, (await me(done.cookie)).name], ['/#sign-in=done', 'Careful Owner']);
  assert.equal((await visit('google', { sub:'g-12', email:'owner@gmail.com' })).outcome, '/#sign-in=exists', 'a second Google account cannot join in');
  // A Google account made with an address Google does not run.
  await join('Work Owner', 'family', { email:'me@company.test' });
  db.run("UPDATE users SET email_verified_at='2027-01-01' WHERE email='me@company.test'");
  assert.equal((await visit('google', { sub:'g-13', email:'me@company.test' })).outcome, '/#sign-in=exists');
  assert.equal((await visit('apple', { sub:'a-13', email:'me@company.test' })).outcome, '/#sign-in=exists');
  assert.equal((await visit('google', { sub:'g-14', email:'me@company.test', hd:'company.test' })).outcome, '/#sign-in=done');
});

test('administrators cannot sign in or be reached this way', async () => {
  const admin = await signInAdmin();
  db.run("UPDATE users SET email_verified_at='2027-01-01',phone='+919800000001' WHERE role='admin'");
  assert.equal((await visit('google', { sub:'g-20', email:'admin@example.test', hd:'example.test' })).outcome, '/#sign-in=team');
  await call('sign-in/start', { provider:'google', connect:true, password }, admin, 403);
  await call('account/phone/send-code', { password }, admin, 403);
  assert.deepEqual((await call('account/sign-in', undefined, admin)).available, { google:false, apple:false, phone:false });
});

test('adding a way to sign in needs the password, and an owner who takes an account back removes the others', async () => {
  const cookie = await join('Adds Google', 'family', { email:'adds@company.test' });
  await call('sign-in/start', { provider:'google', connect:true }, cookie, 400);
  await call('sign-in/start', { provider:'google', connect:true, password:'wrong password' }, cookie, 403);
  await call('sign-in/start', { provider:'google', connect:true, password }, undefined, 401);
  // The session cookie is missing when Google sends them back, so the attempt itself remembers who asked.
  assert.equal((await visit('google', { sub:'g-30', email:'other@gmail.com' }, { start:{ connect:true, password, cookie } })).outcome, '/#sign-in=connected');
  const second = await join('Wants Same', 'family');
  assert.equal((await visit('google', { sub:'g-30', email:'other@gmail.com' }, { start:{ connect:true, password, cookie:second } })).outcome, '/#sign-in=taken');
  assert.equal((await me((await visit('google', { sub:'g-30', email:'other@gmail.com' })).cookie)).name, 'Adds Google');
  assert.equal((await call('notifications', undefined, cookie)).notifications.filter(item => item.kind === 'sign_in_added').length, 1);
  // The address was never confirmed. Its owner resets the password: the Google account that was added is gone.
  await call('password/forgot', { email:'adds@company.test' });
  const { delivery } = await import('./scripts/test-app.mjs');
  const { code } = delivery.outbox.findLast(item => item.to === 'adds@company.test' && item.code);
  await call('password/reset', { email:'adds@company.test', code, newPassword:'Another-password-123' });
  assert.equal((await visit('google', { sub:'g-30', email:'other@gmail.com' })).outcome, '/#sign-in=finish');
});

test('a mobile number signs in only after a code, and codes cannot be guessed', async () => {
  await call('phone/code', { phone:'98200 00001' });
  await call('phone/code', { phone:'9820000001' }, undefined, 429);
  await call('phone/code', { phone:'+14155550100' }, undefined, 400);
  const code = lastCode();
  const wrong = code === '000000' ? '111111' : '000000';
  for (let i = 0; i < 5; i++) await call('phone/sign-in', { phone:'9820000001', code:wrong }, undefined, 400);
  await call('phone/sign-in', { phone:'9820000001', code }, undefined, 400);
  db.run("UPDATE phone_codes SET sent_at=sent_at-61000 WHERE phone='+919820000001'");
  await call('phone/code', { phone:'9820000001' });
  await call('phone/sign-in', { phone:'9820000002', code:lastCode() }, undefined, 400);
  const started = await call('phone/sign-in', { phone:'9820000001', code:lastCode(), role:'professional' });
  assert.equal(started.finish, true);
  await call('phone/sign-in', { phone:'9820000001', code:lastCode() }, undefined, 400);
  assert.deepEqual([(await call('sign-in/pending', {}, started.cookie)).phone, (await call('sign-in/pending', {}, started.cookie)).role], ['+919820000001', 'professional']);
  const { cookie } = await finish(started.cookie, { role:'professional', name:'Phone Person' });
  assert.deepEqual([(await me(cookie)).phone, (await me(cookie)).email], ['+919820000001', '']);
  await call('account/phone', { phone:'' }, cookie, 409);
  // Back again on another phone.
  const again = async status => { db.run("UPDATE phone_codes SET sent_at=sent_at-61000"); await call('phone/code', { phone:'9820000001' }); return call('phone/sign-in', { phone:'9820000001', code:lastCode() }, undefined, status); };
  assert.equal((await me((await again()).cookie)).name, 'Phone Person');
  // Months later the network may have given the number to someone else.
  db.run("UPDATE users SET phone_active_at=phone_active_at-91*86400000 WHERE phone='+919820000001'");
  await again(403);
  db.run('UPDATE phone_codes SET sent_at=sent_at-61000');
  await call('phone/code', { phone:'9820000001' });
  db.run('UPDATE phone_codes SET sent_at=sent_at-61000');
  await call('phone/code', { phone:'9820000001' }, undefined, 429); // Five a day.
});

test('a number that was only typed in signs nobody in, and changing it needs a new code', async () => {
  const cookie = await join('Typed Number', 'family');
  await call('account/phone', { phone:'9820000010' }, cookie);
  await call('phone/code', { phone:'9820000010' });
  assert.equal((await call('phone/sign-in', { phone:'9820000010', code:lastCode() })).finish, true, 'treated as new, not let in');
  db.run('UPDATE phone_codes SET sent_at=sent_at-61000');
  await call('account/phone/send-code', {}, cookie, 400);
  await call('account/phone/send-code', { password }, cookie);
  await call('phone/sign-in', { phone:'9820000010', code:lastCode() }, undefined, 400); // Meant for something else.
  await call('account/phone/confirm', { code:lastCode() }, cookie);
  assert.equal((await call('account/sign-in', undefined, cookie)).phone, true);
  // Someone else types the same number: they can save it for calls, but not take it over.
  const copy = await join('Same Number', 'family');
  await call('account/phone', { phone:'9820000010' }, copy);
  db.run('UPDATE phone_codes SET sent_at=sent_at-61000');
  await call('account/phone/send-code', { password }, copy);
  await call('account/phone/confirm', { code:lastCode() }, copy, 409);
  await call('account/phone', { phone:'9820000011' }, cookie);
  assert.equal((await call('account/sign-in', undefined, cookie)).phone, false);
});

test('texts stop at the daily limit, and a failed text can be tried again', async () => {
  process.env.SMS_DAILY_LIMIT = '1';
  await call('phone/code', { phone:'9820000020' }, undefined, 503);
  delete process.env.SMS_DAILY_LIMIT;
  const real = globalThis.fetch;
  const { smsProvider:make } = await import('./src/sms.mjs');
  let sent;
  globalThis.fetch = async (url, options) => { sent = { url, options }; return Response.json({ type:'success', request_id:'1' }); };
  await make({ MSG91_AUTH_KEY:'key', MSG91_TEMPLATE_ID:'t1' }).send({ phone:'+919820000020', code:'012345', minutes:10 });
  assert.deepEqual([sent.url.host, sent.url.searchParams.get('mobile'), sent.url.searchParams.get('otp'), sent.options.headers.authkey], ['control.msg91.com', '919820000020', '012345', 'key']);
  assert.ok(!String(sent.url).includes('key='));
  globalThis.fetch = async () => Response.json({ type:'error', message:'Template ID entered is incomplete' });
  await assert.rejects(make({ MSG91_AUTH_KEY:'key', MSG91_TEMPLATE_ID:'t1' }).send({ phone:'+919820000020', code:'1', minutes:10 }), /did not send/);
  globalThis.fetch = real;
});
