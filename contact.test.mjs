import test from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from './src/db.mjs';
import { contactRoutes, mostWaiting } from './src/business/contact.mjs';
import { peopleDataRoutes } from './src/business/people-data.mjs';
import { settingsStore } from './src/business/settings.mjs';
import { queueNudges } from './src/nudges.mjs';
import { authLimits } from './src/http.mjs';
import { publicPage } from './public-pages.mjs';
import { call, join, request, signInAdmin } from './scripts/test-app.mjs';

const day = 86_400_000;
const hello = { name:'Neha Kulkarni', contact:'neha@example.test', message:'Do you cover Kothrud?' };

test('someone without an account can write to the team, and only the team can read it', async () => {
  const admin = await signInAdmin();
  const family = await join('Contact Family', 'family');
  for (const changes of [{ name:'' }, { message:' ' }, { contact:'' }, { contact:'neha@' }, { contact:'12345' }, { message:'x'.repeat(2001) }]) await call('contact/send', { ...hello, ...changes }, undefined, 400);
  await call('contact/send', hello);
  await call('contact/send', { ...hello, contact:'98200 00001' });
  for (const path of ['admin/contact', 'admin/contact/done', 'admin/contact/delete']) {
    await call(path, { id:1 }, undefined, 401);
    await call(path, { id:1 }, family, 403);
  }
  const { items } = await call('admin/contact', {}, admin);
  assert.deepEqual(items.map(item => item.contact), ['+919820000001', 'neha@example.test']);
  assert.equal((await call('dashboard', undefined, admin)).counts.help_messages, 2);
  await call('admin/contact/done', { id:items[0].id }, admin);
  await call('admin/contact/done', { id:items[0].id }, admin, 409);
  await call('admin/contact/delete', { id:items[1].id }, admin);
  await call('admin/contact/delete', { id:items[1].id }, admin, 404);
  assert.equal((await call('admin/contact', {}, admin)).items.length, 0);
  assert.equal((await call('admin/contact', { filter:'all' }, admin)).items.length, 1);
  assert.match((await request('/help')).text, /data-api="contact\/send"[^>]*method="post"/);
});

test('a flood is slowed, capped and announced once, and answered messages follow the retention period', () => {
  const db = openDatabase(':memory:');
  let time = Date.parse('2027-01-05T06:30:00Z');
  const deps = { ...db, now:() => time, settings:settingsStore(db, () => time) };
  db.run("INSERT INTO users(id,email,name,password,role) VALUES (1,'a@x','Team','','admin')");
  const user = { id:1, role:'admin' };
  const routes = { ...contactRoutes(deps), ...peopleDataRoutes(deps) };
  const send = (address, body = hello) => routes['POST /api/contact/send']({ req:{ headers:{}, socket:{ remoteAddress:address } }, body });
  const told = kind => db.get('SELECT count(*) AS n FROM notifications WHERE kind=?', kind).n;
  for (let count = 0; count < authLimits.contact; count++) send('flood');
  assert.throws(() => send('flood'), { status:429 });
  assert.equal(told('contact_received'), 1);
  time += 25 * 3_600_000;
  queueNudges(deps, time);
  assert.equal(told('team_contact_waiting'), authLimits.contact);
  for (let count = authLimits.contact; count < mostWaiting; count++) db.run("INSERT INTO contact_messages(name,contact,message,created_at) VALUES ('a','b','c',?)", time);
  assert.throws(() => send('late'), { status:503 });

  deps.settings.save('retention', { requests:null, support:1 }, user);
  routes['POST /api/admin/contact/done']({ user, body:{ id:1 } });
  assert.equal(routes['POST /api/admin/retention']({ user }).support, 0);
  time += 40 * day;
  assert.equal(routes['POST /api/admin/retention']({ user }).support, 1);
  routes['POST /api/admin/retention/clear']({ user, body:{ approved:true, requests:0, support:1 } });
  assert.equal(db.get('SELECT count(*) AS n FROM contact_messages').n, mostWaiting - 1, 'messages nobody answered are kept');
});

test('the policies say who to contact and how long data is kept, or that it is undecided', () => {
  const template = '<html><head><title></title></head><main id="main"></main></html>';
  assert.match(publicPage('/privacy', template), /Retention periods are pending approval/);
  const site = { business:{ email:'help@example.test', complaints_name:'Ila <Rao>' }, retention:{ requests:24, support:1 } };
  const privacy = publicPage('/privacy', template, site);
  assert.match(privacy, /after 24 months\. We clear answered messages after 1 month\./);
  assert.match(privacy, /mailto:help@example\.test[\s\S]*Complaints are handled by Ila &lt;Rao&gt;/);
  assert.doesNotMatch(privacy + publicPage('/terms', template, site), /<!--|pending approval\. Until they/);
});
