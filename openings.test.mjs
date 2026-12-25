import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { localTime, openTimes, patternOf } from './src/openings.mjs';
import { migrate } from './src/migrations.mjs';
import { call, care, connect, join, professional, signInAdmin } from './scripts/test-app.mjs';

const at = local => Date.parse(local + ':00+05:30');
const admin = await signInAdmin();
const family = await join('Booking Family', 'family');
const enquiries = async person => (await call('dashboard', undefined, person.cookie)).enquiries;
const times = async (person, extra = {}, status = 200) => call('directory/openings', {id:person.id, duration_minutes:60, ...extra}, family, status);
const slot = days => `${days[0].date}T${days[0].times[0]}`;

test('open times respect the weekly pattern, visits, offers, time off and notice', () => {
  const db = new DatabaseSync(':memory:');
  migrate(db);
  db.exec(`INSERT INTO users(id,email,name,password,role) VALUES (1,'f','F','','family'),(2,'p','P','','professional');
    INSERT INTO professionals(user_id,category,locality,experience,skills,availability,charges,consent_at,visible,approved,avail_days,avail_periods) VALUES (2,'Cooking','x',1,'','',1,'',1,1,${0b0000001},${0b0100});
    INSERT INTO requirements(id,family_id,category,locality,schedule,budget,details,status) VALUES (1,1,'Cooking','x','',1,'','connected');
    INSERT INTO enquiries(id,requirement_id,professional_id,status) VALUES (1,1,2,'connected');`);
  const all = (sql, ...args) => db.prepare(sql).all(...args);
  const profile = {user_id:2, avail_days:1, avail_periods:4}; // Monday evenings, 5 to 9 pm.
  const now = at('2027-01-01T12:00'); // A Friday.
  assert.deepEqual(openTimes(all, profile, 60, now), [{date:'2027-01-04', times:['17:00', '18:00', '19:00', '20:00']}, {date:'2027-01-11', times:['17:00', '18:00', '19:00', '20:00']}]);
  assert.deepEqual(openTimes(all, profile, 180, now)[0].times, ['17:00', '18:00']);
  assert.deepEqual(openTimes(all, profile, 300, now), []);
  assert.deepEqual(openTimes(all, profile, 60, at('2027-01-03T18:30'))[0].times, ['19:00', '20:00'], 'at least a day of notice');
  assert.deepEqual(openTimes(all, {...profile, avail_days:null}, 60, now), [], 'nothing is claimed for someone who has not said');
  const visit = (start, end, status) => db.prepare('INSERT INTO visits(enquiry_id,starts_at,ends_at,status) VALUES (1,?,?,?)').run(at(start), at(end), status);
  visit('2027-01-04T17:30', '2027-01-04T18:00', 'confirmed');
  visit('2027-01-04T20:00', '2027-01-04T21:00', 'offered');
  visit('2027-01-11T17:00', '2027-01-11T18:00', 'cancelled');
  db.prepare('INSERT INTO professional_time_off(professional_id,starts_at,ends_at) VALUES (2,?,?)').run(at('2027-01-11T18:00'), at('2027-01-11T20:00'));
  assert.deepEqual(openTimes(all, profile, 60, now).map(day => day.times), [['18:00', '19:00'], ['17:00', '20:00']]);
  assert.deepEqual(patternOf(at('2027-01-04T20:00'), at('2027-01-04T22:00')), {avail_days:1, avail_periods:0b1100});
  assert.equal(localTime(at('2027-01-04T20:00')), '2027-01-04T20:00');
});

test('open times are private until the professional shares them', async () => {
  const cook = await professional(admin, 'Private Cook');
  await times(cook, {}, 404);
  await call('profile/openings', {enabled:'yes'}, cook.cookie, 400);
  await call('profile/openings', {enabled:true}, family, 403);
  await call('profile/openings', {enabled:true}, cook.cookie);
  const {profile} = await call('dashboard', undefined, cook.cookie);
  assert.equal(profile.approved, 1, 'sharing times does not send the profile back for review');
  const {days} = await times(cook);
  assert.ok(days.length > 10);
  assert.deepEqual(Object.keys(days[0]), ['date', 'times']);
  await call('directory/openings', {id:cook.id}, cook.cookie, 403);
  await call('directory/openings', {id:cook.id}, undefined, 401);
  await call('profile/openings', {enabled:false}, cook.cookie);
  await times(cook, {}, 404);
  const unlisted = await professional(admin, 'Unlisted Cook', {directoryConsent:false});
  await call('profile/openings', {enabled:true}, unlisted.cookie, 409);
  await times(unlisted, {}, 404);
});

test('with team review, a requested first visit is booked once both sides agree', async () => {
  const cook = await professional(admin, 'Reviewed Cook');
  await call('requirements', {...care, professional:cook.id, duration_minutes:60, start:'2030-01-07T18:00'}, family, 409); // Not shared yet.
  await call('profile/openings', {enabled:true}, cook.cookie);
  const start = slot((await times(cook)).days);
  await call('requirements', {...care, professional:cook.id, start}, family, 400); // No length.
  await call('requirements', {...care, duration_minutes:60, start}, family, 409); // Nobody chosen.
  await call('requirements', {...care, professional:cook.id, duration_minutes:60, start:start.slice(0, 11) + '03:00'}, family, 409);
  const {request} = await connect(admin, family, cook, {professional:cook.id, duration_minutes:60, start});
  const {visits} = await call('dashboard', undefined, family);
  const booked = visits.find(item => item.request_id === request);
  assert.equal(booked.status, 'confirmed');
  assert.equal(localTime(booked.starts_at), start);
  const after = (await times(cook)).days.find(day => day.date === start.slice(0, 10));
  assert.ok(!after?.times.includes(start.slice(11)), 'a booked time is no longer open');

  // Someone else can't take the same time, and is told so before anything is saved.
  const second = await join('Late Family', 'family');
  await call('requirements', {...care, professional:cook.id, duration_minutes:60, start}, second, 409);
  assert.deepEqual((await call('dashboard', undefined, second)).requirements, []);

  // If the team introduces somebody else, the chosen time does not carry over.
  const stand = await professional(admin, 'Stand-in Cook');
  const other = slot((await times(cook)).days);
  const swapped = await connect(admin, family, stand, {professional:cook.id, duration_minutes:60, start:other});
  assert.ok(!(await call('dashboard', undefined, family)).visits.some(item => item.request_id === swapped.request));
  assert.equal((await enquiries(stand)).find(item => item.id === swapped.enquiry).requested_start, null);
});

test('without team review, a named professional is asked at once and accepting connects', async () => {
  const cook = await professional(admin, 'Direct Cook');
  await call('profile/openings', {enabled:true}, cook.cookie);
  await call('admin/settings/save', {key:'booking', review:'no'}, admin, 400);
  await call('admin/settings/save', {key:'booking', review:false}, admin);
  const {days} = await times(cook);
  const clash = await call('requirements', {...care, professional:cook.id, duration_minutes:60, start:slot(days)}, family, 409);
  assert.match(clash.error, /already have a visit/);
  const start = slot(days.slice(2));
  await call('requirements', {...care, professional:cook.id, duration_minutes:60, start}, family);
  const [asked] = await enquiries(cook);
  assert.deepEqual([asked.status, asked.asked_for, asked.direct], ['requested', 1, 1]);
  await call('enquiries/respond', {id:asked.id, status:'accepted'}, cook.cookie);
  const home = await call('dashboard', undefined, family);
  assert.equal(home.requirements[0].status, 'connected');
  assert.equal(localTime(home.visits.find(item => item.request_id === home.requirements[0].id).starts_at), start);
  assert.ok((await call('notifications', undefined, family)).notifications.some(item => item.kind === 'visit_booked'));

  // Requests that name nobody still come to the team, and a professional can still say no.
  await call('requirements', care, family);
  assert.equal((await call('dashboard', undefined, family)).requirements[0].status, 'submitted');
  await call('requirements', {...care, professional:cook.id}, family);
  await call('enquiries/respond', {id:(await enquiries(cook))[0].id, status:'declined'}, cook.cookie);
  assert.equal((await call('dashboard', undefined, family)).requirements[0].status, 'declined');

  // An introduction made by the team still needs the family's answer.
  await call('admin/settings/save', {key:'booking', review:true}, admin);
  await call('requirements', {...care, professional:cook.id}, family);
  const waiting = (await call('dashboard', undefined, family)).requirements[0];
  assert.equal(waiting.status, 'submitted');
  await call('admin/introduce', {id:waiting.id, professional:cook.id}, admin);
  await call('enquiries/respond', {id:(await enquiries(cook))[0].id, status:'accepted'}, cook.cookie);
  assert.equal((await call('dashboard', undefined, family)).requirements[0].status, 'accepted');
});

test('the directory can be searched by days or times alone', async () => {
  await professional(admin, 'Sunday Cook', {days:['sun'], periods:['morning']});
  const names = async filters => (await call('directory/search', {offset:0, ...filters}, family)).professionals.map(item => item.name);
  assert.ok((await names({days:['sun']})).includes('Sunday Cook'));
  assert.ok(!(await names({days:['mon']})).includes('Sunday Cook'));
  assert.ok((await names({periods:['morning']})).includes('Sunday Cook'));
  assert.ok(!(await names({periods:['night']})).includes('Sunday Cook'));
  await call('directory/search', {offset:0, days:['someday']}, family, 400);
});

test('a first visit is never before the day a family wants to start', async () => {
  const { call, care, join, professional, signInAdmin } = await import('./scripts/test-app.mjs');
  const { indiaDate } = await import('./public/agreement-terms.js');
  const { bookRequested } = await import('./src/routes/visits.mjs');
  const admin = await signInAdmin();
  const cook = await professional(admin, 'Start Date Cook');
  await call('profile/openings', { enabled:true }, cook.cookie);
  const from = indiaDate(Date.now() + 6 * 86_400_000);
  for (const review of [true, false]) {
    await call('admin/settings/save', { key:'booking', review }, admin);
    const family = await join(`Start Date Family ${review}`, 'family');
    const open = async extra => (await call('directory/openings', { id:cook.id, duration_minutes:60, ...extra }, family)).days;
    const [early] = await open();
    const [day] = await open({ from });
    assert.ok(early.date < from && day.date >= from);
    const send = (chosen, status) => call('requirements', { ...care, professional:cook.id, duration_minutes:60, start_on:day.date, start:`${chosen.date}T${chosen.times[0]}` }, family, status);
    await send(early, 400);
    await send(day, 200);
    const [saved] = (await call('dashboard', undefined, family)).requirements;
    assert.equal(indiaDate(saved.requested_start), day.date);
  }
  await call('admin/settings/save', { key:'booking', review:true }, admin);
  // Requests saved before this was checked are not booked early either.
  const start = Date.now() + 86_400_000;
  assert.equal(bookRequested({ get:() => ({ requested_start:start, start_on:indiaDate(start + 3 * 86_400_000) }) }, 1, 1), false);
});
