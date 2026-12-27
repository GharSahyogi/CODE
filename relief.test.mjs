// Two people sharing one subscription (src/relief.mjs).
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join as path } from 'node:path';
import { indiaDate } from './public/agreement-terms.js';
import { openDatabase } from './src/db.mjs';

// Finished visits can't be made through the site today, so this opens the same database beside it.
const folder = mkdtempSync(path(tmpdir(), 'gs-relief-'));
process.env.TEST_DB = path(folder, 'site.sqlite');
const { call, connect, join, password, professional, signInAdmin } = await import('./scripts/test-app.mjs');
const db = openDatabase(process.env.TEST_DB);
after(() => { db.db.close(); rmSync(folder, { recursive:true, force:true }); });

const all = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const daily = { days:all, schedule:'Every day, 6 pm' };
const admin = await signInAdmin();
const inDays = count => indiaDate(Date.now() + count * 86_400_000);
const dashboard = person => call('dashboard', undefined, person.cookie ?? person);
const matches = async () => (await call('admin/queue', { queue:'introductions', filter:'connected' }, admin)).items;
const told = async person => (await call('notifications', undefined, person.cookie ?? person)).notifications.map(item => item.kind);

// A family with a professional for every day, and a second one asked to share the visits.
async function shared(name, { connected = true, pay = {} } = {}) {
  const family = await join(name + ' Family', 'family');
  const main = await professional(admin, name + ' Main');
  const relief = await professional(admin, name + ' Relief');
  const { enquiry, request } = await connect(admin, family, main, daily);
  await call('admin/relief/ask', { enquiry, professional:relief.id, ...pay }, admin);
  const { id } = (await dashboard(relief)).enquiries[0];
  if (connected) {
    await call('enquiries/respond', { id, status:'accepted' }, relief.cookie);
    await call('family/respond', { id, status:'accepted' }, family);
    await call('admin/connect', { id }, admin);
  }
  return { family, main, relief, enquiry, request, second:id };
}
async function regular(family, person, enquiry, days, time = '18:00', status = 200) {
  await call('routines/offer', { enquiry, days, time, duration_minutes:60, starts_on:inDays(1) }, person.cookie, status);
  if (status !== 200) return;
  const { id } = (await dashboard(family)).routines.find(item => item.status === 'offered');
  await call('routines/answer', { id, answer:'accept' }, family);
}
async function agree(family, enquiry, terms = {}) {
  await call('admin/agreements/offer', { enquiry, title:'Every day', price:'900', period:'visit', starts_on:inDays(0), notice_days:7, ...terms }, admin);
  const [{ id, revision }] = (await dashboard(family)).agreements;
  await call('agreements/answer', { id, revision, answer:'accept' }, family);
  return (await dashboard(family)).agreements[0];
}

test('a second professional joins a running subscription once both sides agree', async () => {
  const { family, main, relief, enquiry, request, second } = await shared('Join', { connected:false, pay:{ pay:'450', pay_unit:'visit' } });
  // Nothing about the running subscription changes, and the family hears only once the professional has said yes.
  const before = await dashboard(family);
  assert.equal(before.requirements[0].status, 'connected');
  assert.equal((await told(family)).filter(kind => kind === 'introduction_accepted').length, 1, 'only about the first professional');
  assert.deepEqual((await told(relief))[0], 'relief_requested');
  const asked = (await dashboard(relief)).enquiries[0];
  assert.deepEqual([asked.relief_for, asked.relief_pay_paise, asked.relief_pay_unit], [enquiry, 45000, 'visit']);

  // Nobody is asked twice, and the main professional can't be asked to share with themselves.
  await call('admin/relief/ask', { enquiry, professional:relief.id }, admin, 409);
  await call('admin/relief/ask', { enquiry, professional:main.id }, admin, 409);
  await call('admin/relief/ask', { enquiry:second, professional:main.id }, admin, 404);
  await call('admin/relief/ask', { enquiry, professional:relief.id }, main.cookie, 403);
  await call('admin/relief/withdraw', { id:enquiry }, admin, 409);
  await call('routines/offer', { enquiry:second, days:['sun'], time:'18:00', duration_minutes:60, starts_on:inDays(1) }, relief.cookie, 404);

  await call('enquiries/respond', { id:second, status:'accepted' }, relief.cookie);
  const deciding = await dashboard(family);
  assert.equal(deciding.requirements[0].status, 'connected');
  const offered = deciding.enquiries.find(item => item.id === second);
  assert.equal(offered.status, 'accepted');
  assert.equal(offered.checks.length, 4, 'the family sees their checks first');
  assert.doesNotMatch(JSON.stringify(deciding), /relief_pay|45000/, 'families never see the pay');
  assert.doesNotMatch(JSON.stringify(await dashboard(main)), /45000/);
  await call('family/respond', { id:second, status:'accepted' }, family);
  await call('admin/connect', { id:second }, admin);
  const row = (await matches()).find(item => item.id === enquiry);
  assert.deepEqual(row.relief.people.map(person => [person.name, person.status]), [['Join Relief', 'connected']]);
  assert.equal((await matches()).find(item => item.id === second).shares_with, 'Join Main');
  assert.equal((await dashboard(family)).requirements.find(item => item.id === request).status, 'connected');
});

test('the two share the week, and their visits count towards one agreement', async () => {
  const { family, main, relief, enquiry, second } = await shared('Week', { pay:{ pay:'450', pay_unit:'visit' } });
  await regular(family, main, enquiry, all.slice(0, 6));
  assert.equal((await dashboard(relief)).enquiries[0].days_taken, 63, 'Monday to Saturday are taken');
  await regular(family, relief, second, ['sat', 'sun'], '18:00', 409);
  await regular(family, relief, second, ['sun']);
  const visits = (await dashboard(family)).visits.filter(visit => visit.status === 'confirmed');
  const days = new Set(visits.map(visit => indiaDate(visit.starts_at)));
  assert.equal(days.size, visits.length, 'one visit a day');
  assert.equal(visits.length, 28);

  // The agreement is with the main professional. The other never needs one of their own.
  assert.ok((await call('admin/agreements', {}, admin)).ready.every(item => item.id !== second));
  await call('admin/agreements/offer', { enquiry:second, title:'x', price:'900', period:'visit', starts_on:inDays(0) }, admin, 404);
  await agree(family, enquiry);
  assert.equal((await dashboard(family)).routines.find(item => item.enquiry_id === second).notice_days, 7);
  assert.deepEqual((await dashboard(relief)).agreements, []);
});

test('a visit by the second professional is charged and paid like any other', async () => {
  const { family, main, relief, enquiry, second } = await shared('Paid', { pay:{ pay:'300', pay_unit:'hour' } });
  await agree(family, enquiry, { pay:'500', pay_unit:'visit', starts_on:inDays(-1) });
  // One finished visit each, an hour and a half long.
  const start = Date.now() - 3 * 3_600_000;
  for (const id of [enquiry, second]) db.run("INSERT INTO visits(enquiry_id,starts_at,ends_at,status,completed_at) VALUES (?,?,?,'completed',?)", id, start, start + 5_400_000, start + 5_400_000);
  const [agreement] = (await dashboard(family)).agreements;
  assert.deepEqual([agreement.totals.count, agreement.totals.due], [2, 180000]);
  const month = indiaDate(start).slice(0, 7);
  const owed = async person => (await call('statements/mine', { month }, person.cookie)).statement;
  assert.deepEqual([(await owed(main)).pay, (await owed(relief)).pay, (await owed(relief)).unpriced], [50000, 45000, 0]);
});

test('when the agreement ends, the shared visits stop on the same day', async () => {
  const { family, main, relief, enquiry, second } = await shared('Ending');
  await regular(family, main, enquiry, all.slice(0, 6));
  await regular(family, relief, second, ['sun']);
  const agreement = await agree(family, enquiry);
  await call('agreements/cancel', { id:agreement.id, revision:agreement.revision }, family);
  const last = inDays(7);
  const left = (await dashboard(family)).visits.filter(visit => visit.status === 'confirmed').map(visit => indiaDate(visit.starts_at));
  assert.ok(left.length && left.every(date => date <= last), left.join());
  assert.ok((await told(relief)).includes('routine_ending'));
});

test('cancelling before the first day clears both people’s visits and any open question', async () => {
  const { family, main, relief, enquiry, second } = await shared('Early');
  const third = await professional(admin, 'Early Third');
  await regular(family, main, enquiry, all.slice(0, 6));
  await regular(family, relief, second, ['sun']);
  await call('admin/relief/ask', { enquiry, professional:third.id }, admin);
  const agreement = await agree(family, enquiry, { starts_on:inDays(20) });
  await call('agreements/cancel', { id:agreement.id, revision:agreement.revision }, family);
  assert.deepEqual((await dashboard(family)).visits.filter(visit => visit.status === 'confirmed'), []);
  assert.ok((await told(relief)).includes('visit_cancelled'));
  assert.deepEqual((await dashboard(third)).enquiries, []);
  assert.equal((await told(third))[0], 'relief_withdrawn');
});

test('saying no, or losing approval, leaves the running subscription alone', async () => {
  const { family, relief, enquiry, second } = await shared('No', { connected:false });
  await call('enquiries/respond', { id:second, status:'declined' }, relief.cookie);
  assert.equal((await dashboard(family)).requirements[0].status, 'connected');
  assert.ok(!(await told(family)).includes('introduction_declined'));
  assert.ok((await told(admin)).includes('relief_declined'));

  await call('admin/relief/ask', { enquiry, professional:relief.id }, admin);
  const again = (await dashboard(relief)).enquiries.find(item => item.status === 'requested').id;
  await call('enquiries/respond', { id:again, status:'accepted' }, relief.cookie);
  await call('admin/review', { id:relief.id, approved:false }, admin);
  const view = await dashboard(family);
  assert.equal(view.requirements[0].status, 'connected', 'not put back in the queue');
  assert.equal(view.enquiries.find(item => item.id === again).status, 'cancelled');

  await call('admin/review', { id:relief.id, approved:true }, admin);
  await call('admin/relief/ask', { enquiry, professional:relief.id }, admin);
  const last = (await dashboard(relief)).enquiries.find(item => item.status === 'requested').id;
  await call('account/delete', { password, confirm:'DELETE' }, relief.cookie);
  assert.equal((await dashboard(family)).requirements[0].status, 'connected');
  assert.equal((await dashboard(family)).enquiries.find(item => item.id === last).status, 'cancelled');
});

test('if the main professional closes their account, nobody is left working without an agreement', async () => {
  const { family, main, relief, enquiry, second } = await shared('Leaves');
  await regular(family, main, enquiry, all.slice(0, 6));
  await regular(family, relief, second, ['sun']);
  await agree(family, enquiry);
  await call('account/delete', { password, confirm:'DELETE' }, main.cookie);
  assert.deepEqual((await dashboard(family)).visits.filter(visit => visit.status === 'confirmed' && indiaDate(visit.starts_at) > inDays(0)), []);
  assert.ok((await told(relief)).includes('routine_ending'));
});

test('a subscription waiting for a decision stays in sight, however old it is', async () => {
  const { family, relief, second } = await shared('Old', { connected:false });
  await call('enquiries/respond', { id:second, status:'accepted' }, relief.cookie);
  const { requirements } = await dashboard(family);
  assert.equal(requirements.length, 1);
  assert.deepEqual((await call('requests/older', { before:1_000_000 }, family)).requirements, [], 'never listed twice');
});
