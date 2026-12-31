// A price for several months: the monthly price behind it, its last day, and ending by itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import { indiaDate, lastDayAfterNotice, stoppedEarly } from './public/agreement-terms.js';
import { monthlyTwin } from './public/site-data.js';
import { withAttempt } from './scripts/attempt.mjs';
import { agreementRoutes, endPackages, familyAgreements } from './src/business/agreements.mjs';
import { settingsStore } from './src/business/settings.mjs';
import { openDatabase } from './src/db.mjs';
import { queueNudges } from './src/nudges.mjs';
import { fillRoutines, routineRoutes } from './src/routines.mjs';

const day = 86_400_000;
// Friday 1 January 2027, noon in India. ₹90,000 for 3 months of 26 visits, or ₹39,999 a month.
function world(terms = {}) {
  const db = openDatabase(':memory:');
  let time = Date.parse('2027-01-01T06:30:00Z');
  const deps = { ...db, now:() => time, audit:(actor, action, subject) => db.run('INSERT INTO audit(actor,action,subject) VALUES (?,?,?)', actor, action, subject) };
  deps.settings = settingsStore(deps, deps.now);
  const people = { admin:{ id:1, role:'admin' }, family:{ id:2, role:'family' }, cook:{ id:3, role:'professional' } };
  for (const { id, role } of Object.values(people)) db.run('INSERT INTO users(id,email,name,password,role) VALUES (?,?,?,?,?)', id, id + '@x', role, '', role);
  db.run("INSERT INTO professionals(user_id,category,locality,experience,skills,availability,charges,consent_at,visible,approved) VALUES (3,'Japa maid','Baner',1,'','',1,'x',1,1)");
  db.run("INSERT INTO requirements(id,family_id,category,locality,schedule,budget,details,status) VALUES (1,2,'Japa maid','Baner','',1,'','connected')");
  db.run("INSERT INTO enquiries(id,requirement_id,professional_id,status) VALUES (1,1,3,'connected')");
  const routes = { ...agreementRoutes(deps), ...routineRoutes(deps) };
  const call = (path, who, body = {}) => routes['POST /api/' + path]({ user:people[who], body:withAttempt(path, body) });
  const read = () => familyAgreements(db.all, 2, indiaDate(time))[0];
  const days = { enquiry:1, days:['mon', 'tue', 'wed', 'thu', 'fri', 'sat'], time:'09:00', duration_minutes:480 };
  const site = { ...deps, call, read,
    start(changes = {}) {
      call('admin/agreements/offer', 'admin', { enquiry:1, title:'Mother and baby care, 3 months', includes:'', price:'90000', period:'month', months:'3', visits:'26', visit_minutes:'480', notice_days:'7', monthly_price:'39999', starts_on:'2027-01-01', ...terms, ...changes });
      call('agreements/answer', 'family', { id:read().id, revision:1, answer:'accept' });
      return read();
    },
    visits(starts_on = '2027-01-04') {
      call('routines/offer', 'cook', { ...days, starts_on });
      return call('routines/answer', 'family', { id:db.get('SELECT max(id) AS id FROM routines').id, answer:'accept' });
    },
    booked:() => db.all("SELECT starts_at FROM visits WHERE status='confirmed' ORDER BY starts_at").map(row => indiaDate(row.starts_at)),
    told:kind => db.all('SELECT user_id FROM notifications WHERE kind=? ORDER BY id', kind).map(row => row.user_id),
    to(date) { time = Date.parse(date + 'T06:30:00Z'); }, hourly() { endPackages(deps, time); fillRoutines(deps, time); queueNudges(deps, time); },
    done(count) { for (const { id } of db.all("SELECT id FROM visits WHERE status='confirmed' ORDER BY starts_at LIMIT ?", count)) db.run("UPDATE visits SET status='completed' WHERE id=?", id); } };
  return site;
}

test('a package has its last day from the start, and ends by itself the day after', () => {
  const site = world();
  assert.deepEqual([site.start().status, site.read().ends_on], ['active', '2027-03-31']);
  site.to('2027-03-31');
  site.hourly();
  assert.equal(site.read().status, 'active', 'the last day still counts');
  site.to('2027-04-01');
  site.hourly();
  site.hourly();
  assert.deepEqual([site.read().status, site.read().ends_on, site.read().totals.due], ['ended', '2027-03-31', 9000000]);
  assert.deepEqual([site.told('package_ended'), site.told('team_package_ended')], [[2, 3], [1]], 'everyone hears once');
  // The next terms can be sent at once.
  site.call('admin/agreements/offer', 'admin', { enquiry:1, title:'Mother and baby care, monthly', includes:'', price:'39999', period:'month', starts_on:'2027-04-01' });
  assert.equal(site.read().status, 'offered');
});

test('regular visits stop on the last day of the package, whichever was agreed first', () => {
  for (const first of ['package', 'visits']) {
    const site = world();
    if (first === 'package') { site.start(); site.visits(); } else { site.visits(); site.start(); }
    for (let week = 1; week <= 16; week++) { site.to(indiaDate(Date.parse('2027-01-01T06:30:00Z') + week * 7 * day)); site.hourly(); }
    assert.equal(site.booked().at(-1), '2027-03-31', first);
    assert.equal(site.get('SELECT status FROM routines').status, 'ended');
  }
  const site = world();
  site.start();
  site.visits();
  const [{ id }] = site.all('SELECT id FROM routines');
  assert.throws(() => site.call('routines/end', 'family', { id, ends_on:'2027-04-02' }), /ends before that/);
  site.to('2027-03-20');
  assert.throws(() => site.call('routines/offer', 'cook', { enquiry:1, days:['sun'], time:'09:00', duration_minutes:60, starts_on:'2027-04-05' }), /Agree what comes next/);
});

test('people hear two weeks before a package ends, once', () => {
  const site = world();
  site.start();
  site.to('2027-03-16');
  site.hourly();
  assert.deepEqual(site.told('package_ending'), []);
  for (const date of ['2027-03-17', '2027-03-18', '2027-03-25']) { site.to(date); site.hourly(); }
  assert.deepEqual([site.told('package_ending'), site.told('team_package_ending')], [[2], [1]]);
});

test('stopping early never runs past the package, and the team sees what comes off', () => {
  const site = world();
  const item = site.start();
  site.visits();
  site.to('2027-01-20');
  site.hourly();
  site.done(20);
  site.call('agreements/cancel', 'family', { id:item.id, revision:site.read().revision });
  assert.equal(site.read().ends_on, '2027-01-27', 'seven days of notice');
  assert.equal(stoppedEarly(site.read(), '2027-01-27'), null, 'visits may still happen');
  // 20 visits at 39,999 / 26 each.
  assert.deepEqual(stoppedEarly(site.read(), '2027-01-28'), { visits:20, each:153842, charge:3076840, off:5923160 });
  site.to('2027-01-28');
  site.call('admin/charges/reduce', 'admin', { agreement:item.id, amount:'59231.60', reason:'Stopped on 27 January' });
  assert.equal(site.read().totals.balance, 3076840);
  // Many visits never cost more than the package, and a package that ran its course has nothing to work out.
  assert.deepEqual(stoppedEarly({ ...site.read(), completed_visits:70 }, '2027-02-01').off, 0);
  assert.equal(stoppedEarly({ ...site.read(), ends_on:'2027-03-31' }, '2027-04-01'), null);
  assert.equal(lastDayAfterNotice({ notice_days:7, months:3, period:'month', starts_on:'2027-01-01' }, '2027-03-29'), '2027-03-31');
  const late = world();
  const other = late.start();
  assert.throws(() => late.call('admin/agreements/end', 'admin', { id:other.id, ends_on:'2027-04-01', reason:'x' }), /ends before that/);
});

test('packages accepted before the site set a last day get theirs', () => {
  const site = world();
  const { id } = site.start();
  site.visits();
  site.run('UPDATE agreements SET ends_on=NULL,monthly_price_paise=NULL WHERE id=?', id);
  site.run('UPDATE routines SET ends_on=NULL');
  site.hourly();
  assert.deepEqual([site.read().ends_on, site.get('SELECT ends_on FROM routines').ends_on], ['2027-03-31', '2027-03-31']);
});

test('the monthly price comes from the plan for the same care, or from nobody', () => {
  const plan = (name, months = null, visit_minutes = 480) => ({ name, months, visit_minutes, period:'month', price_paise:name.length });
  const pack = plan('Mother and baby care, 3 months', 3);
  const plans = [pack, plan('Baby care, 8 hours'), plan('Mother and baby care, monthly'), plan('Mother and baby care, half days', null, 240)];
  assert.equal(monthlyTwin(pack, plans).name, 'Mother and baby care, monthly');
  assert.equal(monthlyTwin(pack, plans.slice(0, 2)), null);
  assert.equal(monthlyTwin(plans[1], plans), null);
});

