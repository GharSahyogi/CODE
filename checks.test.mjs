import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checks, checkIds, checksLeft } from './public/checks.js';
import { checkRoutes, checkRecords, missingChecks, pauseUnchecked, publicChecks } from './src/checks.mjs';
import { openDatabase } from './src/db.mjs';
import { accountRoutes } from './src/routes/account.mjs';
import { introductionRoutes } from './src/routes/introductions.mjs';
import { professionalRoutes } from './src/routes/professionals.mjs';
import { passChecks } from './scripts/pass-checks.mjs';

const day = 86_400_000;
const admin = {id:1, role:'admin'}, pro = {id:2, role:'professional'}, family = {id:3, role:'family'};
const isoDay = time => new Date(time + 19_800_000).toISOString().slice(0, 10);

function setup(t) {
  const database = openDatabase(':memory:');
  t.after(() => database.db.close());
  const { run, get } = database;
  for (const [id, role, name] of [[1,'admin','Admin'],[2,'professional','Ravi'],[3,'family','Asha']]) {
    run('INSERT INTO users(id,email,name,password,role) VALUES (?,?,?,?,?)', id, name + '@example.test', name, 'x', role);
  }
  run(`INSERT INTO professionals(user_id,category,locality,experience,skills,availability,charges,consent_at,visible,approved)
    VALUES (2,'Cooking','Baner',3,'Meals','Daily',100,'now',1,0)`);
  const routes = {...checkRoutes(database), ...professionalRoutes(database), ...introductionRoutes(database), ...accountRoutes(database)};
  const call = (path, body, user = admin) => routes['POST /api/' + path]({body, user});
  const approved = () => get('SELECT approved FROM professionals WHERE user_id=2').approved;
  const introduce = status => {
    const request = Number(run(`INSERT INTO requirements(family_id,category,locality,schedule,budget,details,status) VALUES (3,'Cooking','Baner','Daily',100,'',?)`, status).lastInsertRowid);
    return Number(run('INSERT INTO enquiries(requirement_id,professional_id,status) VALUES (?,2,?)', request, status).lastInsertRowid);
  };
  return {...database, call, approved, introduce};
}

test('approval needs every check, recorded by an administrator', async t => {
  const {call, approved, all} = setup(t);
  assert.throws(() => call('admin/check', {id:2, kind:'identity', outcome:'passed', method:'Passport'}, pro), {status:403});
  for (const check of checks) {
    assert.throws(() => call('admin/review', {id:2, approved:true}), {status:409});
    call('admin/check', {id:2, kind:check.id, outcome:'passed', method:check.methods[0], ...(check.days ? {issued:isoDay(Date.now() - day)} : {})});
  }
  call('admin/review', {id:2, approved:true});
  assert.equal(approved(), 1);
  assert.deepEqual(publicChecks(all, [2]).get(2).map(item => item.kind), checkIds);
  // Families never learn which document was used.
  assert.deepEqual(Object.keys(publicChecks(all, [2]).get(2)[0]), ['kind','checked_at']);
});

test('invalid results are refused', t => {
  const {call, all} = setup(t);
  const police = issued => () => call('admin/check', {id:2, kind:'police', outcome:'passed', method:checks[3].methods[0], issued});
  assert.throws(() => call('admin/check', {id:2, kind:'astrology', outcome:'passed', method:'x'}), {status:400});
  assert.throws(() => call('admin/check', {id:2, kind:'identity', outcome:'passed', method:'Passport 1234567'}), {status:400});
  assert.throws(() => call('admin/check', {id:2, kind:'identity', outcome:'maybe', method:'Passport'}), {status:400});
  assert.throws(() => call('admin/check', {id:3, kind:'identity', outcome:'passed', method:'Passport'}), {status:404});
  for (const issued of [undefined, '', 'yesterday', '2026-02-31', isoDay(Date.now() + 2 * day), isoDay(Date.now() - 366 * day)]) assert.throws(police(issued), {status:400}, String(issued));
  police(isoDay(Date.now()))();
  assert.equal(checkRecords(all, [2]).get(2).length, 1);
});

test('an expired check pauses approval and blocks connecting', async t => {
  const {call, approved, all, get, introduce, ...database} = setup(t);
  await passChecks(call, 2);
  call('admin/review', {id:2, approved:true});
  const enquiry = introduce('family_accepted');
  const deps = {...database, all, get};
  assert.equal(pauseUnchecked(deps), 0);
  const later = Date.now() + 366 * day;
  assert.deepEqual(missingChecks(all, 2, later).map(check => check.id), ['police']);
  assert.equal(pauseUnchecked(deps, later), 1);
  assert.equal(approved(), 0);
  assert.equal(get("SELECT count(*) AS n FROM notifications WHERE user_id=2 AND kind='checks_needed'").n, 1);
  database.run("UPDATE professional_checks SET expires_at=1 WHERE kind='police'");
  assert.throws(() => call('admin/connect', {id:enquiry}), {status:409});
  await passChecks(call, 2);
  call('admin/connect', {id:enquiry});
  assert.equal(get('SELECT status FROM enquiries WHERE id=?', enquiry).status, 'connected');
});

test('approvals from before checks existed are paused', t => {
  const {run, approved, ...database} = setup(t);
  run('UPDATE professionals SET approved=1');
  assert.equal(pauseUnchecked({...database, run}), 1);
  assert.equal(approved(), 0);
});

test('a problem removes approval, withdraws introductions and cancels upcoming visits', async t => {
  const {call, approved, get, run, introduce, all} = setup(t);
  await passChecks(call, 2);
  call('admin/review', {id:2, approved:true});
  const open = introduce('accepted'), connected = introduce('connected');
  const visit = Number(run("INSERT INTO visits(enquiry_id,starts_at,ends_at,status) VALUES (?,?,?,'confirmed')", connected, Date.now() + day, Date.now() + day + 3_600_000).lastInsertRowid);
  call('admin/check', {id:2, kind:'references', outcome:'problem'});
  assert.equal(approved(), 0);
  assert.equal(get('SELECT status FROM enquiries WHERE id=?', open).status, 'cancelled');
  assert.equal(get('SELECT status FROM visits WHERE id=?', visit).status, 'cancelled');
  assert.deepEqual(all('SELECT kind FROM notifications WHERE user_id=3 ORDER BY kind').map(item => item.kind), ['introduction_withdrawn','visit_cancelled']);
  assert.throws(() => call('admin/review', {id:2, approved:true}), {status:409});
});

test('a new account name needs new identity and police checks', async t => {
  const {call, approved, all} = setup(t);
  await passChecks(call, 2);
  call('admin/review', {id:2, approved:true});
  call('account/name', {name:'Ravi'}, pro);
  assert.equal(approved(), 1, 'saving the same name changes nothing');
  call('account/name', {name:'Someone Else'}, pro);
  assert.equal(approved(), 0);
  assert.deepEqual(checksLeft(checkRecords(all, [2]).get(2)).map(check => check.id), ['identity','police']);
});
