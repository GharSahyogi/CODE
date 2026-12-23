import { passChecks } from './scripts/pass-checks.mjs';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { test } from 'node:test';

const password = 'Local-pilot-password-123';
Object.assign(process.env, {GHARS_TEST:'1', DB_PATH:':memory:', COOKIE_SECURE:'1',
  ADMIN_EMAIL:'admin@example.test', ADMIN_PASSWORD:password, DELIVERY_PROVIDER:'stub', NODE_ENV:'test'});
delete process.env.RAILWAY_ENVIRONMENT;
const {handleRequest, pruneExpired} = await import('./server.mjs');

let address = 0;
async function call(path, body, cookie, expected = 200) {
  const req = Object.assign(Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]), {
    url:'/api/' + path, method:body === undefined ? 'GET' : 'POST', socket:{remoteAddress:'audit-' + address++},
    headers:{...(body === undefined ? {} : {'content-type':'application/json'}), ...(cookie ? {cookie} : {})}
  });
  const headers = new Map();
  const res = {statusCode:200, setHeader:(key,value) => headers.set(key,value), end(value) { this.body = String(value); }};
  await handleRequest(req,res);
  assert.equal(res.statusCode, expected, res.body);
  return {result:JSON.parse(res.body), cookie:headers.get('Set-Cookie')?.split(';')[0], headers};
}
const signUp = (name, role) => call('register', {password, name, role, email:name + '@example.test'});

// The admin dashboard no longer carries full lists; read them through the paged queues.
async function adminLists(cookie) {
  const page = async queue => (await call('admin/queue', {queue}, cookie)).result.items;
  return {requirements: await page('requests'), professionals: await page('professionals'), enquiries: await page('introductions'),
    ...(await call('dashboard', undefined, cookie)).result};
}

test('secure deployments send HSTS', async () => {
  assert.equal((await call('session')).headers.get('Strict-Transport-Security'), 'max-age=15552000');
});

test('unapproving a professional withdraws their unfinished introductions', async () => {
  const admin = (await call('login', {email:'admin@example.test', password})).cookie;
  const family = (await signUp('family', 'family')).cookie;
  const pro = await signUp('pro', 'professional');
  const service = {category:'Cooking', locality:'Test locality'};
  await call('profile', {...service, experience:3, skills:'Home cooking', availability:'Weekdays', charges:12000,
    charges_unit:'month', consent:true, visible:true, directoryConsent:true}, pro.cookie);
  await call('requirements', {...service, schedule:'Weekdays', budget:12000, budget_unit:'month', details:''}, family);
  const {professionals, requirements} = (await adminLists(admin));
  const proId = professionals.find(item => item.name === 'pro').user_id;
  await passChecks((path, body) => call(path, body, admin), proId);
  await call('admin/review', {id:proId, approved:true}, admin);
  await call('admin/introduce', {id:requirements[0].id, professional:proId}, admin);
  const enquiry = (await call('dashboard', undefined, pro.cookie)).result.enquiries[0];
  await call('enquiries/respond', {id:enquiry.id, status:'accepted'}, pro.cookie);

  await call('admin/review', {id:proId, approved:false}, admin);
  const view = (await call('dashboard', undefined, family)).result;
  assert.equal(view.requirements[0].status, 'submitted');
  assert.equal(view.enquiries[0].status, 'cancelled');
  assert.deepEqual((await call('dashboard', undefined, pro.cookie)).result.enquiries, []);
  await call('family/respond', {id:enquiry.id, status:'accepted'}, family, 409);

  // The request can be introduced again once a profile is approved.
  await passChecks((path, body) => call(path, body, admin), proId);
  await call('admin/review', {id:proId, approved:true}, admin);
  await call('admin/introduce', {id:requirements[0].id, professional:proId}, admin);
});

test('expired sessions are pruned without waiting for a sign-in', async () => {
  const {cookie} = await signUp('expiring', 'family');
  assert.equal((await call('session', undefined, cookie)).result.user.name, 'expiring');
  pruneExpired(Date.now() + 8 * 86_400_000);
  assert.equal((await call('session', undefined, cookie)).result.user, null);
});
