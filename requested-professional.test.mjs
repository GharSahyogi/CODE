import { passChecks } from './scripts/pass-checks.mjs';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import { whenText } from './public/areas.js';

const password = 'Local-pilot-password-123';
Object.assign(process.env, {GHARS_TEST:'1', DB_PATH:':memory:', COOKIE_SECURE:'0', DELIVERY_PROVIDER:'stub',
  ADMIN_EMAIL:'admin@example.test', ADMIN_PASSWORD:password});
const { handleRequest } = await import('./server.mjs');

let address = 0;
async function call(path, body, cookie, status = 200) {
  const req = Object.assign(Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]), {
    url:'/api/' + path, method:body === undefined ? 'GET' : 'POST', socket:{remoteAddress:'asked-' + address++},
    headers:{...(body === undefined ? {} : {'content-type':'application/json'}), ...(cookie ? {cookie} : {})}
  });
  const headers = {};
  const res = {statusCode:200, setHeader(name, value) { headers[name.toLowerCase()] = value; }, end(value) { this.body = String(value); }};
  await handleRequest(req, res);
  assert.equal(res.statusCode, status, `${path}: ${res.body}`);
  return {result:JSON.parse(res.body), cookie:headers['set-cookie']?.toString().split(';')[0]};
}
const join = async (name, role) => (await call('register', {name, role, email:name.toLowerCase().replace(/ /g, '.') + '@example.test', password})).cookie;
const admin = (await call('login', {email:'admin@example.test', password})).cookie;
const week = {days:['mon','tue'], periods:['evening']};
const care = {category:'Cooking', city:'pune', locality:'Baner', ...week, schedule:'Mondays, 6 pm', budget:500, budget_unit:'visit', details:''};

async function professional(name, profile = {}, approve = true) {
  const cookie = await join(name, 'professional');
  const save = extra => call('profile', {category:'Cooking', city:'pune', localities:['Baner','Aundh'], ...week, experience:4, skills:'Home cooking',
    availability:'Evenings', charges:500, charges_unit:'visit', consent:true, visible:true, directoryConsent:true, ...profile, ...extra}, cookie);
  await save();
  const id = (await call('admin/queue', {queue:'professionals', search:name}, admin)).result.items[0].user_id;
  if (approve) {
    await passChecks((path, body) => call(path, body, admin), id);
    await call('admin/review', {id, approved:true}, admin);
  }
  return {id, cookie, save};
}
const latest = async cookie => (await call('dashboard', undefined, cookie)).result.requirements[0];
const queued = async id => (await call('admin/queue', {queue:'requests'}, admin)).result.items.find(item => item.id === id);

test('weekly availability reads as a sentence', () => {
  assert.equal(whenText({days:['tue','mon'], periods:['night','morning']}), 'on Mondays and Tuesdays, in the morning and at night');
  assert.equal(whenText({days:['sat','sun'], periods:['morning','afternoon','evening','night']}), 'at weekends, at any time');
  assert.equal(whenText({days:['mon'], periods:[]}), '');
  assert.equal(whenText({}), '');
});

test('a family can ask for a listed professional and the team sees who to introduce', async () => {
  const family = await join('Asking Family', 'family');
  const asked = await professional('Asked Cook');
  const other = await professional('Other Cook'); // Newer, so it would otherwise be suggested first.
  await call('requirements', {...care, professional:String(asked.id)}, family);
  const request = await latest(family);
  assert.equal(request.requested_name, 'Asked Cook');

  const item = await queued(request.id);
  assert.equal(item.requested_name, 'Asked Cook');
  assert.equal(item.matching.requested, 'available');
  assert.deepEqual(item.matching.candidates.map(person => person.user_id), [asked.id, other.id]);
  const page = (await call('admin/matches', {id:request.id, offset:0}, admin)).result;
  assert.equal(page.requested_name, 'Asked Cook');
  assert.equal(page.matching.candidates[0].user_id, asked.id);

  // Asking introduces nobody by itself.
  assert.deepEqual((await call('dashboard', undefined, asked.cookie)).result.enquiries, []);
  await call('admin/introduce', {id:request.id, professional:asked.id}, admin);
  const [enquiry] = (await call('dashboard', undefined, asked.cookie)).result.enquiries;
  assert.equal(enquiry.asked_for, 1);

  await call('enquiries/respond', {id:enquiry.id, status:'declined'}, asked.cookie);
  const again = await queued(request.id);
  assert.equal(again.matching.requested, 'introduced');
  assert.equal(again.matching.candidates[0].user_id, other.id, 'someone who declined is not suggested first again');

  // The next professional is not told who the family asked for.
  await call('admin/introduce', {id:request.id, professional:other.id}, admin);
  const second = (await call('dashboard', undefined, other.cookie)).result.enquiries[0];
  assert.equal(second.asked_for, 0);
  assert.ok(!JSON.stringify(second).includes('Asked Cook') && !('requested_professional_id' in second));
});

test('only a listed professional who fits the request can be asked for', async () => {
  const family = await join('Careful Family', 'family');
  const cook = await professional('Fitting Cook');
  const ask = async (changes, pattern) => {
    const {result} = await call('requirements', {...care, professional:cook.id, ...changes}, family, 409);
    assert.match(result.error, pattern);
  };
  await ask({category:'Babysitter'}, /listed under cooking/);
  await ask({locality:'Kothrud'}, /serves Baner and Aundh in Pune/);
  await ask({city:'mumbai'}, /serves Baner and Aundh in Pune/);
  await ask({days:['sun'], periods:['morning']}, /usually free on Mondays and Tuesdays, in the evening/);
  await call('requirements', {...care, professional:'someone'}, family, 400);

  // People who aren't in the directory are refused the same way whatever the reason, and never named.
  const hidden = await professional('Private Cook', {directoryConsent:false});
  const paused = await professional('Paused Cook', {visible:false});
  const waiting = await professional('Waiting Cook', {}, false);
  for (const id of [hidden.id, paused.id, waiting.id, 999999]) {
    const {result} = await call('requirements', {...care, professional:id}, family, 409);
    assert.equal(result.error, 'This professional is no longer taking requests. Let our team choose someone, or pick another profile.');
  }
  assert.equal(await latest(family), undefined, 'nothing was saved');

  // Without a choice, or with times left open, requests work as before.
  await call('requirements', {...care, professional:''}, family);
  assert.equal((await latest(family)).requested_professional_id, null);
  await call('requirements', {...care, days:[], periods:[], professional:cook.id}, family);
  assert.equal((await latest(family)).requested_name, 'Fitting Cook');
});

test('the team is told when the person asked for can no longer be introduced', async () => {
  const family = await join('Waiting Family', 'family');
  const cook = await professional('Leaving Cook');
  await call('requirements', {...care, professional:cook.id}, family);
  const {id} = await latest(family);
  await cook.save({visible:false});
  const item = await queued(id);
  assert.equal(item.matching.requested, 'unavailable');
  assert.ok(item.matching.candidates.every(person => person.user_id !== cook.id));

  await call('account/delete', {password, confirm:'DELETE'}, cook.cookie);
  const after = await latest(family);
  assert.equal(after.requested_professional_id, null);
  assert.equal(after.requested_name, null);
  assert.equal((await queued(id)).matching.requested, null);
});
