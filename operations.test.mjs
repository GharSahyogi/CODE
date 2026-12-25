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
    url:'/api/' + path, method:body === undefined ? 'GET' : 'POST', socket:{remoteAddress:'ops-' + address++},
    headers:{...(body === undefined ? {} : {'content-type':'application/json'}), ...(cookie ? {cookie} : {})}
  });
  const headers = new Map();
  const res = {statusCode:200, setHeader:(key,value) => headers.set(key,value), end(value) { this.body = String(value); }};
  await handleRequest(req,res);
  assert.equal(res.statusCode, expected, res.body);
  return {result:JSON.parse(res.body), cookie:headers.get('Set-Cookie')?.split(';')[0]};
}

test('administrators page, filter and search queues on the server', async () => {
  const admin = (await call('login', {email:'admin@example.test', password})).cookie;
  const family = (await call('register', {email:'fam@example.test', password, name:'Asha 100%_family', role:'family'})).cookie;
  const pro = (await call('register', {email:'pro@example.test', password, name:'Ravi', role:'professional'})).cookie;
  const queue = (body, expected) => call('admin/queue', body, admin, expected).then(response => response.result);

  for (let i = 0; i < 23; i++) {
    await call('requirements', {category:i < 20 ? 'Cooking' : 'Babysitting', city:'pune', locality:i % 2 ? 'Baner' : 'Aundh',
      days:['mon'], periods:['morning'], schedule:'Weekdays', budget:1000 + i, budget_unit:'month', details:'Note ' + i, again:true}, family);
  }
  await call('profile', {category:'Cooking', city:'pune', localities:'Baner', days:['mon'], periods:['morning'], experience:5,
    skills:'Meals', availability:'Weekdays', charges:900, charges_unit:'month', consent:true, visible:true, directoryConsent:true}, pro);

  // Only administrators, only known queues and filters.
  await call('admin/queue', {queue:'requests'}, family, 403);
  await call('admin/queue', {queue:'requests'}, undefined, 401);
  await queue({queue:'users'}, 400);
  await queue({queue:'requests', filter:'pending'}, 400);
  await queue({queue:'requests', search:'x'.repeat(101)}, 400);

  const first = await queue({queue:'requests'});
  assert.deepEqual([first.items.length, first.total, first.offset, first.pageSize, first.hasMore], [20, 23, 0, 20, true]);
  assert.equal(first.items[0].details, 'Note 22', 'newest first');
  const second = await queue({queue:'requests', offset:20});
  assert.deepEqual([second.items.length, second.hasMore], [3, false]);

  // Search is a plain substring match, so % and _ are literal.
  assert.equal((await queue({queue:'requests', search:'note 1'})).total, 11);
  assert.equal((await queue({queue:'requests', search:'100%_'})).total, 23);
  assert.equal((await queue({queue:'requests', search:'100%x'})).total, 0);
  assert.equal((await queue({queue:'requests', search:'babysitting'})).total, 3);

  // Matching suggestions follow the introduce rules: Baner Monday mornings match once the profile is reviewed.
  const pending = first.items.find(item => item.locality === 'Baner' && item.category === 'Cooking');
  assert.deepEqual([pending.matching.candidates.length, pending.matching.pending], [0, 1]);
  assert.deepEqual((await queue({queue:'professionals', filter:'pending'})).total, 1);
  const proId = (await queue({queue:'professionals'})).items[0].user_id;
  await passChecks((path, body) => call(path, body, admin), proId);
  await call('admin/review', {id:proId, approved:true}, admin);
  assert.equal((await queue({queue:'professionals', filter:'pending'})).total, 0);
  const ready = (await queue({queue:'requests'})).items;
  const baner = ready.find(item => item.id === pending.id);
  assert.deepEqual(baner.matching.candidates.map(item => item.name), ['Ravi']);
  assert.deepEqual(ready.find(item => item.locality === 'Aundh' && item.category === 'Cooking').matching.otherAreas, ['Baner, Pune']);
  assert.equal(ready.find(item => item.category === 'Babysitting').matching.candidates.length, 0);

  await call('admin/introduce', {id:pending.id, professional:proId}, admin);
  assert.equal((await queue({queue:'requests', filter:'requested'})).total, 1);
  assert.equal((await queue({queue:'requests', filter:'needs'})).total, 22);
  assert.equal((await queue({queue:'requests', search:'note'})).items.find(item => item.id === pending.id).matching, undefined);
  assert.equal((await queue({queue:'introductions'})).items[0].professional_name, 'Ravi');
  assert.equal((await queue({queue:'introductions', filter:'ready'})).total, 0);

  const {counts} = (await call('dashboard', undefined, admin)).result;
  assert.deepEqual(counts, {open_requests:23, profiles_to_review:0, ready_to_connect:0, safety_open:0, safety_urgent:0, families_late:0, families_unhappy:0, help_messages:0, payments_to_check:0});
});
