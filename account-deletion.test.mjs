import { passChecks } from './scripts/pass-checks.mjs';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { test } from 'node:test';

const password = 'Local-pilot-password-123';
Object.assign(process.env, {GHARS_TEST:'1', DB_PATH:':memory:', COOKIE_SECURE:'0',
  ADMIN_EMAIL:'admin@example.test', ADMIN_PASSWORD:password, DELIVERY_PROVIDER:'stub'});
const {handleRequest, delivery} = await import('./server.mjs');

let address = 0;
async function call(path, body, cookie, expected = 200) {
  const req = Object.assign(Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]), {
    url:'/api/' + path, method:body === undefined ? 'GET' : 'POST', socket:{remoteAddress:'delete-' + address++},
    headers:{...(body === undefined ? {} : {'content-type':'application/json'}), ...(cookie ? {cookie} : {})}
  });
  const headers = new Map();
  const res = {statusCode:200, setHeader:(key,value) => headers.set(key,value), end(value) { this.body = String(value); }};
  await handleRequest(req,res);
  assert.equal(res.statusCode, expected, res.body);
  return {result:JSON.parse(res.body), cookie:headers.get('Set-Cookie')?.split(';')[0]};
}
const signUp = async (name, role) => (await call('register', {password, name, role, email:name + '@example.test'})).cookie;
const service = {category:'Cooking', locality:'Test locality'};
const profile = {...service, experience:3, skills:'Home cooking', availability:'Weekdays', charges:12000,
  charges_unit:'month', consent:true, visible:true, directoryConsent:true};

async function introduced(familyName, proName) {
  const admin = (await call('login', {email:'admin@example.test', password})).cookie;
  const family = await signUp(familyName, 'family');
  const pro = await signUp(proName, 'professional');
  await call('profile', profile, pro);
  await call('requirements', {...service, schedule:'Weekdays', budget:12000, budget_unit:'month', details:'Call me on 9876543210'}, family);
  const data = (await adminLists(admin));
  const proId = data.professionals.find(item => item.name === proName).user_id;
  const requestId = data.requirements.find(item => item.family_name === familyName).id;
  await passChecks((path, body) => call(path, body, admin), proId);
  await call('admin/review', {id:proId, approved:true}, admin);
  await call('admin/introduce', {id:requestId, professional:proId}, admin);
  const enquiry = (await call('dashboard', undefined, pro)).result.enquiries[0].id;
  await call('enquiries/respond', {id:enquiry, status:'accepted'}, pro);
  return {admin, family, pro, proId, requestId, enquiry};
}

// The admin dashboard no longer carries full lists; read them through the paged queues.
async function adminLists(cookie) {
  const page = async queue => (await call('admin/queue', {queue}, cookie)).result.items;
  return {requirements: await page('requests'), professionals: await page('professionals'), enquiries: await page('introductions'),
    ...(await call('dashboard', undefined, cookie)).result};
}

test('a family deletes their account and the history stays without their details', async () => {
  const {admin, family, pro, requestId} = await introduced('leaving', 'staying');
  await call('account/profile', {name:'leaving', birthday:'1990-01-01', language:'Hindi', favorite_service:'Cooking'}, family);

  await call('account/delete', {password, confirm:'DELETE'}, undefined, 401);
  await call('account/delete', {password, confirm:'delete'}, family, 400);
  await call('account/delete', {password:'Wrong-password-123', confirm:'DELETE'}, family, 403);
  await call('account/delete', {password, confirm:'DELETE'}, admin, 403);
  const deleted = await call('account/delete', {password, confirm:'DELETE'}, family);
  assert.equal(deleted.cookie, 'gs_session=');

  assert.equal((await call('session', undefined, family)).result.user, null);
  await call('login', {email:'leaving@example.test', password}, undefined, 401);
  // Password reset can't revive it, and the address is free to register again.
  const sent = delivery.outbox.length;
  await call('password/forgot', {email:'leaving@example.test'});
  assert.equal(delivery.outbox.length, sent);
  await signUp('leaving', 'family');

  const view = (await adminLists(admin));
  const request = view.requirements.find(item => item.id === requestId);
  assert.equal(request.family_name, 'Deleted account');
  assert.match(request.family_email, /^deleted-\d+@deleted\.invalid$/);
  assert.equal(request.status, 'cancelled');
  assert.equal(request.details, '');
  assert.equal(view.enquiries.find(item => item.requirement_id === requestId).status, 'cancelled');
  assert.equal((await call('notifications', undefined, pro)).result.notifications[0].kind, 'request_cancelled');
  assert.ok(view.activity.some(item => item.action === 'account_deleted' && item.actor_name === 'Deleted account'));
});

test('a professional deletes their account and open introductions are withdrawn', async () => {
  const {admin, family, pro, proId, requestId} = await introduced('family2', 'pro2');
  await call('account/delete', {password, confirm:'DELETE'}, pro);
  const view = (await adminLists(admin));
  const profileRow = view.professionals.find(item => item.user_id === proId);
  assert.equal(profileRow.name, 'Deleted account');
  assert.deepEqual([profileRow.visible, profileRow.approved, profileRow.skills, profileRow.directory_consent_at], [0, 0, '', null]);
  assert.equal(view.requirements.find(item => item.id === requestId).status, 'submitted');
  assert.equal((await call('notifications', undefined, family)).result.notifications[0].kind, 'introduction_withdrawn');
  const directory = (await call('directory/search', {category:'Cooking', locality:'', offset:0}, family)).result;
  assert.ok(directory.professionals.every(item => item.id !== proId));
});
