import test from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from './src/db.mjs';
import { clash, datesOf, fillRoutines, horizonDays, routineList, routineRoutes } from './src/routines.mjs';
import { closeVisits, schedule, visitRoutes } from './src/routes/visits.mjs';
import { queueVisitReminders } from './src/visit-reminders.mjs';
import { queueNudges } from './src/nudges.mjs';
import { closeMissedVisits } from './src/time-off.mjs';
import { notifier } from './src/notifications.mjs';

const hour = 3_600_000;
const day = 24 * hour;
// Friday 1 January 2027, noon in India.
const friday = Date.parse('2027-01-01T06:30:00Z');
const everyDay = 127, weekdaysOnly = 31;

// One team member, two families and two professionals. Everyone cooks unless told otherwise.
function world() {
  const db = openDatabase(':memory:');
  let time = friday;
  const deps = { ...db, now:() => time, audit:(actor, action, subject) => db.run('INSERT INTO audit(actor,action,subject) VALUES (?,?,?)', actor, action, subject) };
  const people = { admin:{ id:1, role:'admin' }, family:{ id:2, role:'family' }, cook:{ id:3, role:'professional' }, nanny:{ id:4, role:'professional' }, other:{ id:5, role:'family' } };
  for (const { id, role } of Object.values(people)) db.run('INSERT INTO users(id,email,name,password,role) VALUES (?,?,?,?,?)', id, id + '@x', role + id, '', role);
  for (const [id, service] of [[3, 'Cooking'], [4, 'Nanny services']]) db.run("INSERT INTO professionals(user_id,category,locality,experience,skills,availability,charges,consent_at,visible,approved) VALUES (?,?,'Baner',1,'','',1,'x',1,1)", id, service);
  const pair = (id, family, professional, service, extra = {}) => {
    db.run("INSERT INTO requirements(id,family_id,category,locality,schedule,budget,details,status,avail_days,avail_periods,duration_minutes) VALUES (?,?,?,'Baner','',1,'','connected',?,?,?)", id, family, service, extra.days ?? null, extra.periods ?? null, extra.minutes ?? null);
    db.run("INSERT INTO enquiries(id,requirement_id,professional_id,status) VALUES (?,?,?,'connected')", id, id, professional);
  };
  pair(1, 2, 3, 'Cooking'); pair(2, 2, 4, 'Nanny services'); pair(3, 5, 3, 'Cooking');
  const routes = { ...routineRoutes(deps), ...visitRoutes(deps) };
  const call = (path, who, body) => routes['POST /api/' + path]({ user:people[who], body });
  const plan = { enquiry:1, days:['mon', 'tue', 'wed', 'thu', 'fri'], time:'18:00', duration_minutes:90, starts_on:'2027-01-04' };
  return { ...deps, people, pair, call, plan,
    offer(changes = {}, who = 'cook') { call('routines/offer', who, { ...plan, ...changes }); return db.get('SELECT max(id) AS id FROM routines').id; },
    accept(changes, who, family = 'family') { const id = this.offer(changes, who); return { id, ...call('routines/answer', family, { id, answer:'accept' }) }; },
    dates:(id = 1, status = 'confirmed') => db.all('SELECT starts_at FROM visits WHERE routine_id=? AND status=? ORDER BY starts_at', id, status).map(row => new Date(row.starts_at + 330 * 60_000).toISOString().slice(0, 16)),
    told:kind => db.all('SELECT user_id FROM notifications WHERE kind=? ORDER BY id', kind).map(row => row.user_id),
    status:id => db.get('SELECT status FROM routines WHERE id=?', id).status,
    list:who => routineList(db.all, people[who], time), fill:() => fillRoutines(deps, time), pass:amount => { time += amount; return time; } };
}

test('weekly patterns know their dates and when they overlap', () => {
  assert.deepEqual(datesOf({ days:weekdaysOnly }, '2027-01-01', '2027-01-06'), ['2027-01-01', '2027-01-04', '2027-01-05', '2027-01-06']);
  const at = (days, start_minute, duration_minutes) => ({ days, start_minute, duration_minutes });
  assert.equal(clash(at(1, 600, 60), at(1, 660, 60)), false, 'one after the other');
  assert.equal(clash(at(1, 600, 61), at(1, 660, 60)), true);
  assert.equal(clash(at(1, 600, 60), at(2, 600, 60)), false, 'different days');
  assert.equal(clash(at(1, 1380, 480), at(2, 300, 60)), true, 'a night into the next morning');
  assert.equal(clash(at(64, 1380, 480), at(1, 300, 60)), true, 'Sunday night into Monday');
});

test('a family accepts once and visits stay booked four weeks ahead', () => {
  const site = world();
  const id = site.offer();
  assert.deepEqual(site.told('routine_offered'), [2]);
  assert.equal(site.dates().length, 0, 'nothing is booked until the family accepts');
  const [suggested] = site.list('family');
  assert.deepEqual([suggested.status, suggested.days.length, suggested.first_date, suggested.family_id], ['offered', 5, '2027-01-04', undefined]);
  for (const who of ['cook', 'admin']) assert.throws(() => site.call('routines/answer', who, { id, answer:'accept' }), { status:403 });
  assert.throws(() => site.call('routines/answer', 'other', { id, answer:'accept' }), { status:404 });
  assert.throws(() => site.call('routines/answer', 'family', { id, answer:'maybe' }), { status:400 });
  assert.equal(site.call('routines/answer', 'family', { id, answer:'accept' }).booked, 20);
  assert.deepEqual([site.dates()[0], site.dates().at(-1)], ['2027-01-04T18:00', '2027-01-29T18:00']);
  assert.deepEqual(site.told('routine_accepted'), [3]);
  assert.throws(() => site.call('routines/answer', 'family', { id, answer:'accept' }), { status:409 });
  assert.equal(site.fill(), 0, 'filling again adds nothing');
  site.pass(3 * day);
  assert.equal(site.fill(), 1);
  assert.equal(site.dates().at(-1), '2027-02-01T18:00');
  assert.equal(horizonDays, 28);
});

test('a cancelled day stays cancelled, and time off and other bookings are left out', () => {
  const site = world();
  site.run('INSERT INTO professional_time_off(professional_id,starts_at,ends_at) VALUES (3,?,?)', Date.parse('2027-01-11T00:00:00+05:30'), Date.parse('2027-01-13T00:00:00+05:30'));
  site.run("INSERT INTO visits(enquiry_id,starts_at,ends_at,status) VALUES (3,?,?,'confirmed')", Date.parse('2027-01-20T19:00:00+05:30'), Date.parse('2027-01-20T20:00:00+05:30'));
  assert.equal(site.accept().booked, 17);
  const [routine] = site.list('family');
  assert.deepEqual(routine.missing, ['2027-01-11', '2027-01-12', '2027-01-20']);
  const visit = site.get('SELECT id FROM visits WHERE routine_id=1 ORDER BY starts_at').id;
  site.call('visits/cancel', 'family', { id:visit, status:'confirmed' });
  site.pass(2 * hour);
  site.fill();
  assert.equal(site.dates()[0], '2027-01-05T18:00');
  assert.equal(site.list('cook')[0].missing[0], '2027-01-04');
});

test('a cook and a nanny can come at the same time, but one person cannot be in two homes', () => {
  const site = world();
  site.accept();
  assert.equal(site.accept({ enquiry:2 }, 'nanny').booked, 20);
  assert.throws(() => site.offer({ enquiry:3, time:'19:00' }), { status:409, message:/overlap other regular visits/ });
  assert.ok(site.offer({ enquiry:3, time:'19:30' }));
  assert.ok(site.offer({ time:'08:00' }), 'two meals a day');
});

test('who may suggest regular visits, and what they have to say', () => {
  const site = world();
  for (const [changes, status] of [[{ days:[] }, 400], [{ days:['someday'] }, 400], [{ time:'25:00' }, 400], [{ time:undefined }, 400], [{ duration_minutes:'' }, 400], [{ duration_minutes:2000 }, 400],
    [{ starts_on:'2026-12-31' }, 400], [{ starts_on:'2027-04-01' }, 400], [{ starts_on:'2027-02-30' }, 400], [{ enquiry:3, replaces:9 }, 409], [{ enquiry:99 }, 404], [{ enquiry:0 }, 400]]) {
    assert.throws(() => site.offer(changes), { status }, JSON.stringify(changes));
  }
  assert.throws(() => site.offer({}, 'nanny'), { status:404 });
  assert.throws(() => site.offer({}, 'family'), { status:403 });
  assert.throws(() => site.call('routines/offer', undefined, site.plan), { status:401 });
  assert.throws(() => site.offer({}, 'admin'), { status:400 }, 'the team has to have spoken to them');
  site.offer({ agreed:true }, 'admin');
  assert.deepEqual([site.told('routine_offered'), site.told('routine_offered_for_you')], [[2], [3]]);
  // The days have to suit what both sides said about their week.
  site.pair(4, 5, 4, 'Nanny services', { days:weekdaysOnly, periods:1, minutes:60 });
  assert.throws(() => site.offer({ enquiry:4, time:'18:00', duration_minutes:60 }, 'nanny'), { status:409, message:/suit both weeks/ });
  assert.throws(() => site.offer({ enquiry:4, time:'08:00', duration_minutes:90 }, 'nanny'), { status:400, message:/requested visit length/ });
  assert.ok(site.offer({ enquiry:4, time:'08:00', duration_minutes:60 }, 'nanny'));
  // A professional who is being checked again cannot suggest any.
  site.run('UPDATE professionals SET approved=0 WHERE user_id=4');
  assert.throws(() => site.offer({ enquiry:2 }, 'nanny'), { status:409 });
});

test('suggestions can be withdrawn or declined, and only a few wait at once', () => {
  const site = world();
  const first = site.offer({ time:'06:00', duration_minutes:60 });
  assert.throws(() => site.call('routines/withdraw', 'nanny', { id:first }), { status:404 });
  site.call('routines/withdraw', 'cook', { id:first });
  assert.throws(() => site.call('routines/answer', 'family', { id:first, answer:'accept' }), { status:409 });
  const second = site.offer({ time:'06:00', duration_minutes:60 });
  site.call('routines/answer', 'family', { id:second, answer:'decline' });
  assert.deepEqual(site.told('routine_declined'), [3]);
  for (const time of ['06:00', '08:00', '10:00']) site.offer({ time, duration_minutes:60 });
  assert.throws(() => site.offer({ time:'12:00', duration_minutes:60 }), { status:409, message:/Withdraw one/ });
  assert.equal(site.dates(1).length + site.dates(2).length, 0);
});

test('either side or the team can set a last day, and move it', () => {
  const site = world();
  const { id } = site.accept();
  assert.throws(() => site.call('routines/end', undefined, { id, ends_on:'2027-01-08' }), { status:401 });
  assert.throws(() => site.call('routines/end', 'other', { id, ends_on:'2027-01-08' }), { status:404 });
  assert.throws(() => site.call('routines/end', 'family', { id, ends_on:'2026-12-31' }), { status:400 });
  site.call('routines/end', 'family', { id, ends_on:'2027-01-08' });
  assert.deepEqual([site.dates().length, site.dates().at(-1), site.told('routine_ending')], [5, '2027-01-08T18:00', [3]]);
  site.call('routines/end', 'cook', { id, ends_on:'2027-01-15' });
  assert.equal(site.dates().at(-1), '2027-01-15T18:00', 'a later day books the days in between again');
  site.call('routines/end', 'admin', { id, ends_on:'2027-01-06' });
  assert.equal(site.dates().length, 3);
  assert.deepEqual(site.told('routine_ending').slice(-2), [2, 3]);
  site.pass(6 * day);
  site.fill();
  assert.equal(site.status(id), 'ended');
  assert.deepEqual(site.list('family'), []);
  assert.throws(() => site.call('routines/end', 'family', { id, ends_on:'2027-02-01' }), { status:409 });
});

test('a new timetable takes over from its first day', () => {
  const site = world();
  const { id } = site.accept();
  const { id:next, booked } = site.accept({ days:['mon', 'wed', 'fri'], time:'18:30', starts_on:'2027-01-11', replaces:id });
  assert.equal(booked, 9);
  assert.deepEqual([site.dates(id).length, site.dates(id).at(-1), site.dates(next)[0]], [5, '2027-01-08T18:00', '2027-01-11T18:30']);
  site.pass(10 * day);
  site.fill();
  assert.deepEqual([site.status(id), site.status(next)], ['ended', 'active']);
});

test('one visit can be moved or added without losing the rest', () => {
  const site = world();
  const { id } = site.accept();
  const visit = site.get('SELECT id FROM visits WHERE routine_id=1 ORDER BY starts_at').id;
  site.call('visits/offer', 'cook', { enquiry:1, start:'2027-01-04T20:00', duration_minutes:90 });
  const moved = site.get("SELECT id FROM visits WHERE status='offered'").id;
  assert.throws(() => site.call('visits/confirm', 'family', { id:moved }), { status:409 }, 'they have to say which');
  site.call('visits/confirm', 'family', { id:moved, replace:visit });
  assert.equal(site.get('SELECT routine_id FROM visits WHERE id=?', moved).routine_id, id, 'it still belongs, so stopping cancels it too');
  assert.deepEqual(site.list('family')[0].missing, []);
  site.call('visits/offer', 'cook', { enquiry:1, start:'2027-01-10T11:00', duration_minutes:60 });
  const extra = site.get("SELECT id FROM visits WHERE status='offered'").id;
  site.call('visits/confirm', 'family', { id:extra, extra:true });
  assert.equal(site.dates().length, 20);
  assert.equal(site.get('SELECT status FROM visits WHERE id=?', extra).status, 'confirmed');
});

test('several finished visits are settled at once, with one message', () => {
  const site = world();
  site.accept();
  site.pass(5 * day); // Wednesday noon: Monday and Tuesday are over.
  const ids = site.all('SELECT id FROM visits ORDER BY starts_at LIMIT 3').map(row => row.id);
  assert.throws(() => site.call('visits/complete', 'cook', { ids }), { status:409 });
  assert.equal(site.get("SELECT count(*) AS n FROM visits WHERE status='completed'").n, 0, 'all or nothing');
  for (const wrong of [[], 'all', [0], Array(61).fill(1)]) assert.throws(() => site.call('visits/complete', 'cook', { ids:wrong }), { status:400 });
  site.call('visits/complete', 'cook', { ids:ids.slice(0, 2) });
  assert.throws(() => site.call('visits/confirm-attendance', 'other', { ids:ids.slice(0, 2) }), { status:404 });
  site.call('visits/confirm-attendance', 'family', { ids:ids.slice(0, 2) });
  assert.deepEqual([site.told('visit_completed'), site.told('visit_attendance_confirmed')], [[2], [3]]);
  assert.equal(site.get('SELECT count(*) AS n FROM visits WHERE family_confirmed_at IS NOT NULL').n, 2);
});

test('visits pause while a professional is checked again, and end with the account', () => {
  const site = world();
  const { id } = site.accept();
  site.offer({ enquiry:3, time:'06:00' });
  site.run('UPDATE professionals SET approved=0 WHERE user_id=3');
  closeVisits(site, site.people.cook);
  assert.deepEqual([site.status(id), site.status(2), site.dates().length], ['active', 'withdrawn', 20], 'booked visits stay, suggestions close');
  site.pass(5 * day);
  assert.equal(site.fill(), 0);
  site.run('UPDATE professionals SET approved=1 WHERE user_id=3');
  assert.equal(site.fill(), 3, 'and carry on afterwards');
  const before = site.told('visit_cancelled').length;
  closeVisits({ ...site, all:site.all }, site.people.family, true);
  assert.equal(site.status(id), 'ended');
  assert.equal(site.told('visit_cancelled').length - before <= 1, true, 'one message, not one for every day');
});

test('daily visits do not flood anyone', () => {
  const site = world();
  site.accept();
  site.pass(2.5 * day);
  queueVisitReminders(site, { now:site.now });
  site.pass(day);
  queueVisitReminders(site, { now:site.now });
  assert.deepEqual(site.told('visit_reminder'), [2, 3], 'a reminder for the first visit only');
  assert.equal(schedule(site.all, site.people.admin, site.now()).length, 19, 'one is already over');
  for (const [enquiry, who, time] of [[1, 'cook', '06:00'], [1, 'cook', '08:00'], [2, 'nanny', '10:00']]) site.accept({ enquiry, time, duration_minutes:60, starts_on:'2027-01-06' }, who);
  const team = schedule(site.all, site.people.admin, site.now());
  assert.equal(team.length, 60, 'the team sees the next 60');
  assert.deepEqual(team.map(item => item.starts_at), team.map(item => item.starts_at).sort((a, b) => a - b));
  // One that needs attention is always there.
  const last = site.get('SELECT id FROM visits ORDER BY starts_at DESC,id DESC').id;
  site.call('visits/request-reschedule', 'family', { id:last });
  assert.equal(schedule(site.all, site.people.admin, site.now())[0].id, last);
  // An unanswered suggestion, and a missing address, are each asked about once.
  const quiet = world();
  quiet.offer();
  quiet.pass(25 * hour);
  queueNudges(quiet, quiet.now()); queueNudges(quiet, quiet.now());
  assert.deepEqual(quiet.told('routine_answer_waiting'), [2]);
  quiet.call('routines/answer', 'family', { id:1, answer:'accept' });
  quiet.pass(3 * hour);
  queueNudges(quiet, quiet.now());
  assert.deepEqual(quiet.told('visit_place_waiting'), [2]);
});

test('forgotten visits, expiring checks and work without an agreement are each raised in time', () => {
  const site = world();
  site.accept();
  site.run("INSERT INTO professional_checks(professional_id,kind,outcome,method,checked_at,expires_at,checked_by) VALUES (3,'police','passed','x',1,?,1)", site.now() + 32 * day);
  const nudge = () => { queueNudges(site, site.now()); queueNudges(site, site.now()); };
  nudge();
  assert.deepEqual([site.told('check_expiring'), site.told('visit_finish_waiting')], [[], []]);
  site.pass(4 * day); // Tuesday noon: Monday's visit is over and not marked complete.
  nudge();
  assert.deepEqual([site.told('check_expiring'), site.told('team_check_expiring'), site.told('visit_finish_waiting'), site.told('team_no_agreement')], [[3], [1], [3], []]);
  site.call('visits/complete', 'cook', { id:site.get('SELECT id FROM visits ORDER BY starts_at').id });
  nudge();
  assert.deepEqual([site.told('visit_finish_waiting'), site.told('team_no_agreement')], [[3], []], 'a day has not passed');
  site.pass(8 * hour);
  nudge();
  assert.deepEqual(site.told('team_no_agreement'), [1]);
  site.pass(22 * day - 8 * hour);
  nudge();
  assert.deepEqual(site.told('check_expiring'), [3, 3], 'and again in the last week');
});

test('a visit in time off that nobody moved is closed, and daily visits are not emailed', () => {
  const site = world();
  site.accept();
  site.run('INSERT INTO professional_time_off(professional_id,starts_at,ends_at) VALUES (3,?,?)', Date.parse('2027-01-04T00:00:00+05:30'), Date.parse('2027-01-05T00:00:00+05:30'));
  site.pass(4 * day);
  assert.equal(closeMissedVisits(site, site.now()), 0, 'there is a day to put it right');
  site.pass(day);
  assert.equal(closeMissedVisits(site, site.now()), 1);
  assert.equal(site.dates(1, 'cancelled')[0], '2027-01-04T18:00');
  site.run("UPDATE users SET email_verified_at='x' WHERE id=2");
  const emails = () => site.get('SELECT count(*) AS n FROM email_outbox').n;
  const before = emails();
  const single = Number(site.run("INSERT INTO visits(enquiry_id,starts_at,ends_at,status) VALUES (1,1,2,'completed')").lastInsertRowid);
  notifier(site).notify(2, 'visit_completed', site.get('SELECT id FROM visits WHERE routine_id=1').id);
  assert.equal(emails(), before);
  notifier(site).notify(2, 'visit_completed', single);
  assert.equal(emails(), before + 1, 'a single visit still is');
});
