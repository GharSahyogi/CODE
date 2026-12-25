import { passChecks } from './scripts/pass-checks.mjs';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { test } from 'node:test';

const password = 'Local-pilot-password-123';
Object.assign(process.env, {GHARS_TEST:'1', DB_PATH:':memory:', COOKIE_SECURE:'0',
  ADMIN_EMAIL:'admin@example.test', ADMIN_PASSWORD:password, DELIVERY_PROVIDER:'stub'});
const {handleRequest} = await import('./server.mjs');

let address = 0;
async function call(path, body, cookie, expected = 200) {
  const req = Object.assign(Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]), {
    url:'/api/' + path, method:body === undefined ? 'GET' : 'POST', socket:{remoteAddress:'notes-' + address++},
    headers:{...(body === undefined ? {} : {'content-type':'application/json'}), ...(cookie ? {cookie} : {})}
  });
  const headers = new Map();
  const res = {statusCode:200, setHeader:(key,value) => headers.set(key,value), end(value) { this.body = String(value); }};
  await handleRequest(req,res);
  assert.equal(res.statusCode, expected, res.body);
  return {result:JSON.parse(res.body), cookie:headers.get('Set-Cookie')?.split(';')[0]};
}
const signUp = async (name, role) => (await call('register', {password, name, role, email:name + '@example.test'})).cookie;
const kinds = async cookie => (await call('notifications', undefined, cookie)).result.notifications.map(item => item.kind);

// The admin dashboard no longer carries full lists; read them through the paged queues.
async function adminLists(cookie) {
  const page = async queue => (await call('admin/queue', {queue}, cookie)).result.items;
  return {requirements: await page('requests'), professionals: await page('professionals'), enquiries: await page('introductions'),
    ...(await call('dashboard', undefined, cookie)).result};
}

test('each step of an introduction notifies the people it affects', async () => {
  const admin = (await call('login', {email:'admin@example.test', password})).cookie;
  const family = await signUp('family', 'family');
  const pro = await signUp('pro', 'professional');
  const service = {category:'Cooking', locality:'Test locality'};
  await call('notifications', undefined, undefined, 401);
  assert.deepEqual((await call('notifications', undefined, family)).result, {notifications:[], unread:0});

  await call('profile', {...service, experience:3, skills:'Home cooking', availability:'Weekdays', charges:12000,
    charges_unit:'month', consent:true, visible:true, directoryConsent:true}, pro);
  await call('requirements', {...service, schedule:'Weekdays', budget:12000, budget_unit:'month', details:''}, family);
  assert.deepEqual(await kinds(admin), ['requirement_submitted']);
  const {professionals, requirements} = (await adminLists(admin));
  const proId = professionals[0].user_id;
  await passChecks((path, body) => call(path, body, admin), proId);
  await call('admin/review', {id:proId, approved:true}, admin);
  await passChecks((path, body) => call(path, body, admin), proId);
  await call('admin/review', {id:proId, approved:true}, admin);
  assert.deepEqual(await kinds(pro), ['profile_approved'], 'approving twice notifies once');

  await call('admin/introduce', {id:requirements[0].id, professional:proId}, admin);
  const enquiry = (await call('dashboard', undefined, pro)).result.enquiries[0].id;
  await call('enquiries/respond', {id:enquiry, status:'accepted'}, pro);
  await call('family/respond', {id:enquiry, status:'accepted'}, family);
  await call('admin/connect', {id:enquiry}, admin);

  assert.deepEqual(await kinds(pro), ['introduction_connected', 'family_accepted_professional', 'introduction_requested', 'profile_approved']);
  assert.deepEqual(await kinds(family), ['introduction_connected', 'introduction_accepted']);
  assert.deepEqual(await kinds(admin), ['family_accepted', 'requirement_submitted']);
  const list = (await call('notifications', undefined, family)).result;
  assert.equal(list.unread, 2);
  assert.ok(list.notifications.every(item => item.subject === enquiry && item.message && item.created_at > 0 && item.read_at === null));

  // Marking read is per account.
  const mine = list.notifications[0].id;
  await call('notifications/read', {id:mine}, pro, 404);
  await call('notifications/read', {id:'1'}, family, 400);
  assert.equal((await call('notifications/read', {id:mine}, family)).result.unread, 1);
  assert.equal((await call('notifications/read', {}, family)).result.unread, 0);
  assert.equal((await call('notifications', undefined, pro)).result.unread, 4);
});

test('cancelled requests and withdrawn introductions are announced', async () => {
  const admin = (await call('login', {email:'admin@example.test', password})).cookie;
  const family = await signUp('family2', 'family');
  const pro = await signUp('pro2', 'professional');
  const service = {category:'Cooking', locality:'Other locality'};
  await call('profile', {...service, experience:3, skills:'Home cooking', availability:'Weekdays', charges:12000,
    charges_unit:'month', consent:true, visible:true, directoryConsent:true}, pro);
  await call('requirements', {...service, schedule:'Weekdays', budget:12000, budget_unit:'month', details:''}, family);
  await call('requirements', {...service, schedule:'Weekends', budget:9000, budget_unit:'month', details:''}, family);
  const {professionals, requirements} = (await adminLists(admin));
  const proId = professionals.find(item => item.name === 'pro2').user_id;
  const [second, first] = requirements.filter(item => item.family_name === 'family2').map(item => item.id);
  await passChecks((path, body) => call(path, body, admin), proId);
  await call('admin/review', {id:proId, approved:true}, admin);
  await call('admin/introduce', {id:first, professional:proId}, admin);
  await call('requirements/cancel', {id:first}, family);
  assert.equal((await kinds(pro))[0], 'request_cancelled');

  await call('admin/introduce', {id:second, professional:proId}, admin);
  const enquiry = (await call('dashboard', undefined, pro)).result.enquiries.find(item => item.status === 'requested').id;
  await call('enquiries/respond', {id:enquiry, status:'accepted'}, pro);
  await call('admin/review', {id:proId, approved:false}, admin);
  assert.deepEqual(await kinds(family), ['introduction_withdrawn', 'introduction_accepted']);
});

test('older updates stay scoped and stable as new messages arrive', async () => {
  const admin = (await call('login', {email:'admin@example.test', password})).cookie;
  const family = await signUp('history', 'family');
  const submit = () => call('requirements', {category:'Cooking', locality:'Sector 56', schedule:'Weekdays',
    budget:1, budget_unit:'month', details:'', again:true}, family);
  const initial = (await call('notifications', undefined, admin)).result.unread;
  for (let i = 0; i < 31; i++) await submit();
  const first = (await call('notifications', undefined, admin)).result;
  assert.equal(first.notifications.length, 30);
  assert.equal(first.nextBefore, first.notifications.at(-1).id);
  await submit();
  const path = 'notifications?before=' + first.nextBefore;
  const older = (await call(path, undefined, admin)).result;
  assert.equal(older.unread, initial + 32);
  assert.ok(older.notifications.length > 0);
  assert.ok(older.notifications.every(item => item.id < first.nextBefore));
  assert.equal(older.notifications[0].id, first.nextBefore - 1);
  assert.deepEqual((await call(path, undefined, family)).result, {notifications:[], unread:0});
  await call(path, undefined, undefined, 401);
  for (const invalid of ['', '0', '-1', '1.5', '9007199254740992', '2&before=3']) {
    await call('notifications?before=' + invalid, undefined, family, 400);
  }
});
