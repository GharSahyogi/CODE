import test from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from './src/db.mjs';
import { feedbackDue, feedbackRoutes } from './src/business/feedback.mjs';
import { queueNudges } from './src/nudges.mjs';
import { call, join, professional, signInAdmin } from './scripts/test-app.mjs';

const day = 86_400_000;
test('families are asked after a finished visit, and an unhappy answer reaches the team', () => {
  const db = openDatabase(':memory:');
  let time = Date.parse('2027-01-05T06:30:00Z');
  const deps = { ...db, now:() => time, audit() {} };
  const [admin, family, cook, other] = [[1, 'admin'], [2, 'family'], [3, 'professional'], [4, 'family']].map(([id, role]) => { db.run('INSERT INTO users(id,email,name,password,role) VALUES (?,?,?,?,?)', id, id + '@x', role + id, '', role); return { id, role }; });
  db.run("INSERT INTO professionals(user_id,category,locality,experience,skills,availability,charges,consent_at,visible,approved) VALUES (3,'Cooking','Baner',1,'','',1,'x',1,1)");
  db.run("INSERT INTO requirements(id,family_id,category,locality,schedule,budget,details,status) VALUES (1,2,'Cooking','Baner','',1,'','connected')");
  db.run("INSERT INTO enquiries(id,requirement_id,professional_id,status) VALUES (1,1,3,'connected')");
  const routes = feedbackRoutes(deps);
  const send = (path, user, body) => routes['POST /api/' + path]({ user, body });
  const give = (changes = {}, user = family) => send('feedback/give', user, { enquiry:1, score:'good', comment:'', ...changes });
  const told = kind => db.all('SELECT user_id FROM notifications WHERE kind=?', kind).map(row => row.user_id);
  assert.throws(() => give(), { status:409 }, 'nothing has happened yet');
  db.run("INSERT INTO visits(enquiry_id,starts_at,ends_at,status) VALUES (1,?,?,'completed')", time - 25 * 3_600_000, time - 24 * 3_600_000);
  queueNudges(deps, time); queueNudges(deps, time);
  assert.deepEqual(told('feedback_waiting'), [2]);
  assert.throws(() => give({ score:'great' }), { status:400 });
  assert.throws(() => give({}, other), { status:409 });
  assert.throws(() => give({}, cook), { status:403 });
  give();
  assert.deepEqual([told('feedback_unhappy'), feedbackDue(db.all, 2, time)], [[], []]);
  assert.throws(() => give(), { status:409 });
  time += 31 * day;
  assert.deepEqual(feedbackDue(db.all, 2, time), [], 'not when the work has stopped');
  db.run("INSERT INTO visits(enquiry_id,starts_at,ends_at,status) VALUES (1,?,?,'completed')", time - 2 * day, time - day);
  give({ score:'bad', comment:'Often late' });
  assert.deepEqual(told('feedback_unhappy'), [1]);
  for (const who of [family, cook]) assert.throws(() => send('admin/feedback', who, {}), { status:403 });
  const open = send('admin/feedback', admin, {});
  assert.deepEqual([open.items.length, open.items[0].comment, open.counts], [1, 'Often late', { total:2, good:1, mixed:0, bad:1 }]);
  assert.throws(() => send('admin/feedback/done', admin, { id:2, outcome:'' }), { status:400 });
  send('admin/feedback/done', admin, { id:2, outcome:'Called and agreed a new time' });
  assert.throws(() => send('admin/feedback/done', admin, { id:2, outcome:'Again' }), { status:409 });
  assert.equal(send('admin/feedback', admin, {}).items.length, 0);
  assert.equal(send('admin/feedback', admin, { filter:'all' }).items.length, 2);
});

test('a professional is never sent feedback', async () => {
  const person = await professional(await signInAdmin(), 'Quiet Helper');
  await call('admin/feedback', {}, person.cookie, 403);
  assert.doesNotMatch(JSON.stringify([await call('dashboard', undefined, person.cookie), await call('account/export', undefined, person.cookie)]), /feedback/i);
  assert.deepEqual((await call('dashboard', undefined, await join('Feedback Family', 'family'))).feedbackDue, []);
});

test('families are asked in Hindi too', async () => {
  const { feedbackPanel } = await import('./public/feedback-view.js');
  const { translatePage } = await import('./public/translate.js');
  const text = translatePage(feedbackPanel([{ enquiry:1, category:'Cooking', professional_name:'Asha' }])).replace(/<[^>]+>/g, ' ');
  assert.match(text, /सब कैसा चल रहा है/);
  assert.doesNotMatch(text.replace('Asha', ''), /[A-Za-z]{2}/);
});
