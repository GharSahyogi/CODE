import assert from 'node:assert/strict';
import { test } from 'node:test';
import { indiaDate } from './public/agreement-terms.js';
import { cell, csv } from './src/business/reports.mjs';
process.env.ALERT_EMAIL = 'team@example.test';
const { call, care, connect, delivery, join, password, professional, signInAdmin } = await import('./scripts/test-app.mjs');
const { openDatabase } = await import('./src/db.mjs');
const { attendanceRoutes } = await import('./src/business/attendance.mjs');
const { reportRoutes } = await import('./src/business/reports.mjs');
const { peopleDataRoutes } = await import('./src/business/people-data.mjs');
const { settingsStore } = await import('./src/business/settings.mjs');

const admin = await signInAdmin();
const family = await join('Safe Family', 'family');
const cook = await professional(admin, 'Safe Cook');
const home = cookie => call('dashboard', undefined, cookie);

test('safety concerns stay between the reporter and the team', async () => {
  const report = {kind:'behaviour', urgency:'urgent', details:'Something private happened'};
  await call('safety/report', report, undefined, 401);
  await call('safety/report', {...report, kind:'gossip'}, family, 400);
  await call('safety/report', {...report, details:''}, family, 400);
  await call('safety/report', {...report, visit:99}, family, 404);
  const sent = delivery.outbox.length;
  const {id} = await call('safety/report', report, family);
  await new Promise(resolve => setImmediate(resolve));
  const alert = delivery.outbox.slice(sent).find(item => item.to === 'team@example.test');
  assert.match(alert.subject, /Urgent safety concern/);
  assert.ok(!JSON.stringify(alert).includes('private happened') && !JSON.stringify(alert).includes('Safe Family'));
  assert.equal((await home(admin)).counts.safety_urgent, 1);

  for (const path of ['admin/safety', 'admin/safety/update']) await call(path, {}, family, 403);
  await call('safety/add', {id, note:'Mine now'}, cook.cookie, 404);
  assert.deepEqual((await home(cook.cookie)).safety, []);

  const [item] = (await call('admin/safety', {}, admin)).items;
  const update = {id, version:item.version, status:'looking', note:'Called the police station', shared:false, owner:1};
  await call('admin/safety/update', {...update, status:'closed'}, admin, 400); // Needs a decision.
  await call('admin/safety/update', update, admin);
  await call('admin/safety/update', update, admin, 409); // Someone else changed it first.
  await call('admin/safety/update', {...update, version:2, note:'We have spoken to everyone', shared:true}, admin);
  await call('admin/safety/update', {...update, version:3, status:'closed', note:'', outcome:'Approval removed'}, admin);
  const [mine] = (await home(family)).safety;
  assert.deepEqual(mine.notes.map(note => note.note), ['Something private happened', 'We have spoken to everyone']);
  assert.ok(!JSON.stringify(mine).includes('police station'));
  assert.equal(mine.outcome, undefined, 'the decision is private to the team');
  assert.equal((await home(admin)).counts.safety_open, 0);
  await call('safety/add', {id, note:'It happened again'}, family);
  assert.equal((await home(family)).safety[0].status, 'open');
});

test('spreadsheet cells cannot run as formulas', () => {
  assert.equal(cell('=HYPERLINK("x")'), `"'=HYPERLINK(""x"")"`);
  for (const text of ['+1', '-1', '@a', '\ta']) assert.ok(cell(text).includes("'"), text);
  assert.equal(cell(-500), '-500');
  assert.equal(csv(['A'], [['x,y'], [null]]), '\ufeffA\r\n"x,y"\r\n\r\n');
});

// Visits in the past, with a clock that can be moved.
function history() {
  const database = openDatabase(':memory:');
  const {run} = database;
  run("INSERT INTO users(id,email,name,password,role) VALUES (1,'a','Admin','','admin'),(2,'f','=Family','','family'),(3,'p','Pro','','professional'),(4,'o','Other','','family')");
  run("INSERT INTO professionals(user_id,category,locality,experience,skills,availability,charges,consent_at,visible,approved) VALUES (3,'Cooking','x',1,'','',1,'',1,1)");
  run("INSERT INTO requirements(id,family_id,category,locality,schedule,budget,details,status,created_at) VALUES (1,2,'Cooking','x','Evenings',1,'Private words','connected','2027-01-01 00:00:00')");
  run("INSERT INTO enquiries(id,requirement_id,professional_id,status) VALUES (1,1,3,'connected')");
  const at = local => Date.parse(local + ':00+05:30');
  const visit = (id, start, minutes, status) => run('INSERT INTO visits(id,enquiry_id,starts_at,ends_at,status) VALUES (?,1,?,?,?)', id, at(start), at(start) + minutes * 60_000, status);
  visit(1, '2027-01-04T18:00', 90, 'confirmed');
  visit(2, '2027-01-05T18:00', 60, 'completed');
  visit(3, '2027-01-31T23:30', 60, 'completed');
  visit(4, '2027-02-01T00:30', 60, 'completed');
  visit(5, '2027-03-01T18:00', 60, 'confirmed');
  const settings = settingsStore(database);
  return {...database, settings, at, now:() => at('2027-02-10T12:00'), admin:{id:1, role:'admin'}, family:{id:2, role:'family'}, pro:{id:3, role:'professional', name:'Pro'}};
}

test('a visit record is corrected with a reason, and the original is kept', () => {
  const deps = history();
  const routes = attendanceRoutes(deps);
  const correct = (body, user = deps.admin) => routes['POST /api/admin/attendance/correct']({user, body:{visit:1, outcome:'happened', started:'2027-01-04T18:10', finished:'2027-01-04T19:30', reason:'Both sides agreed', ...body}});
  assert.throws(() => correct({}, deps.family), {status:403});
  assert.throws(() => correct({reason:''}), {status:400});
  assert.throws(() => correct({visit:5}), {status:409}, 'not started');
  assert.throws(() => correct({visit:99}), {status:404});
  assert.throws(() => correct({finished:'2027-01-04T18:00'}), {status:400});
  assert.throws(() => correct({started:'2027-01-08T18:00', finished:'2027-01-08T19:00'}), {status:400});
  correct({});
  assert.deepEqual({...deps.get('SELECT status,checked_in_at,completed_at FROM visits WHERE id=1')}, {status:'completed', checked_in_at:deps.at('2027-01-04T18:10'), completed_at:deps.at('2027-01-04T19:30')});
  correct({outcome:'missed', reason:'The family was away'});
  const {corrections} = routes['POST /api/admin/attendance']({user:deps.admin, body:{visit:1}});
  assert.deepEqual(corrections.map(item => [item.before.status, item.after.status]), [['completed', 'cancelled'], ['confirmed', 'completed']]);
  assert.equal(deps.get("SELECT count(*) AS n FROM notifications WHERE kind='attendance_corrected'").n, 4);
});

test('statements, exports and the monthly summary use months in India', () => {
  const deps = history();
  const agree = (pay, unit) => deps.run(`INSERT INTO agreements(enquiry_id,family_id,professional_id,category,title,includes,price_paise,period,starts_on,status,revision,pay_paise,pay_unit,created_by,created_at,answered_at)
    VALUES (1,2,3,'Cooking','Dinners','',90000,'visit','2027-01-05','active',1,?,?,1,0,?)`, pay, unit, deps.at('2027-01-05T09:00'));
  agree(30000, 'hour');
  deps.run(`INSERT INTO payments(agreement_id,kind,status,method,amount_paise,reference,paid_on,receipt_number,issued_to,created_by,created_at) VALUES (1,'payment','recorded','upi',90000,'+91','2027-01-31','GS/1','=Family',2,0),(1,'refund','recorded','upi',10050,'R','2027-02-01','GSR/1','=Family',1,0)`);
  const routes = reportRoutes(deps);
  const mine = month => routes['POST /api/statements/mine']({user:deps.pro, body:{month}}).statement;
  assert.deepEqual(mine('2027-01').visits.map(visit => [visit.id, visit.minutes, visit.pay]), [[2, 60, 30000], [3, 60, 30000]]);
  assert.equal(mine('2027-01').pay, 60000);
  assert.deepEqual(mine('2027-02').visits.map(visit => visit.id), [4]);
  assert.throws(() => mine('2027-13'), {status:400});
  assert.throws(() => routes['POST /api/statements/mine']({user:deps.family, body:{month:'2027-01'}}), {status:403});
  const {summary} = routes['POST /api/admin/reports']({user:deps.admin, body:{month:'2027-01'}});
  assert.deepEqual([summary.received, summary.refunded, summary.visits, summary.missed, summary.agreements], [90000, 0, 2, 1, 1]);
  assert.equal(summary.owed_now, 3 * 90000 - (90000 - 10050));
  const {filename, content} = routes['POST /api/admin/reports/export']({user:deps.admin, body:{report:'payments', from:'2027-01-01', to:'2027-02-28'}});
  assert.equal(filename, 'gharsahyogi-payments-2027-01-01-to-2027-02-28.csv');
  assert.match(content, /GS\/1,2027-01-31,payment,900,upi,'\+91,'=Family/);
  assert.match(content, /refund,-100\.5,/);
  for (const report of ['requests', 'visits', 'agreements']) assert.ok(routes['POST /api/admin/reports/export']({user:deps.admin, body:{report, from:'2027-01-01', to:'2027-12-31'}}).content.includes("'=Family"), report);
  assert.throws(() => routes['POST /api/admin/reports/export']({user:deps.family, body:{}}), {status:403});
});

test('old free text is cleared only after a period is set, previewed and confirmed', () => {
  const deps = history();
  const routes = peopleDataRoutes(deps);
  const preview = () => { const {requests, support} = routes['POST /api/admin/retention']({user:deps.admin}); return {requests, support}; };
  const clear = body => routes['POST /api/admin/retention/clear']({user:deps.admin, body});
  assert.deepEqual(preview(), {requests:0, support:0});
  deps.settings.save('retention', {requests:1, support:1}, deps.admin);
  assert.deepEqual(preview(), {requests:0, support:0}, 'a request with recent or upcoming visits is kept');
  deps.run('DELETE FROM visits WHERE id IN (3,4,5)');
  assert.deepEqual(preview(), {requests:1, support:0});
  assert.throws(() => clear({requests:1, support:0, approved:false}), {status:400});
  assert.throws(() => clear({requests:5, support:0, approved:true}), {status:409});
  clear({requests:1, support:0, approved:true});
  assert.equal(deps.get('SELECT details FROM requirements WHERE id=1').details, '');
  assert.deepEqual(preview(), {requests:0, support:0});
});

test('people can download their own data and nobody else’s', async () => {
  const other = await join('Unrelated Family', 'family');
  await call('requirements', {...care, details:'Secret to Unrelated'}, other);
  await connect(admin, family, cook, {details:'Mine alone'});
  const mine = await call('account/export', undefined, family);
  const text = JSON.stringify(mine);
  assert.ok(text.includes('Mine alone') && text.includes('Something private happened'));
  for (const secret of ['Secret to Unrelated', 'unrelated.family', 'police station', '"password"', 'token']) assert.ok(!text.includes(secret), secret);
  const pro = JSON.stringify(await call('account/export', undefined, cook.cookie));
  assert.ok(pro.includes('Safe Cook'));
  for (const secret of ['safe.family', 'Something private happened', 'Mine alone']) assert.ok(!pro.includes(secret), secret);
  await call('account/export', undefined, undefined, 401);
  await call('account/export', undefined, admin, 403);
});

test('long histories load a page at a time', async () => {
  const busy = await join('Busy Family', 'family');
  for (let i = 0; i < 23; i++) {
    await call('requirements', {...care, schedule:'Request ' + i}, busy);
    if (i < 22) await call('requirements/cancel', {id:(await home(busy)).requirements[0].id}, busy);
  }
  const first = await home(busy);
  assert.equal(first.requirements.length, 21);
  assert.equal(first.requirements[0].status, 'submitted');
  const rest = await call('requests/older', {before:first.olderRequests}, busy);
  assert.deepEqual(rest.requirements.map(item => item.schedule), ['Request 1', 'Request 0']);
  assert.equal(rest.olderRequests, null);
  await call('requests/older', {before:1}, cook.cookie, 403);
});

test('the launch checklist says what is set without showing it', async () => {
  await call('admin/checklist', {}, family, 403);
  const before = await call('admin/checklist', {}, admin);
  const state = (list, id) => list.groups.flatMap(group => group.items).find(item => item.id === id).done;
  assert.equal(state(before, 'details'), false);
  assert.equal(state(before, 'alerts'), true);
  assert.equal(state(before, 'professionals'), true);
  assert.ok(!JSON.stringify(before).includes('team@example.test'));
  await call('admin/settings/save', {key:'business', legal_name:'A', address:'B', email:'c@example.test', complaints_name:'D'}, admin);
  await call('admin/settings/save', {key:'launch', phones:true, unknown:true}, admin);
  const after = await call('admin/checklist', {}, admin);
  assert.equal(state(after, 'details'), true);
  assert.deepEqual([after.manual.phones, after.manual.lawyer, after.manual.unknown], [true, false, undefined]);
  assert.equal(password.length > 11 && indiaDate().length, 10);
});
