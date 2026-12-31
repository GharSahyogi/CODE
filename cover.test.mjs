import test from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from './src/db.mjs';
import { coverOf } from './src/business/cover.mjs';
import { call, join, signInAdmin } from './scripts/test-app.mjs';

const now = Date.parse('2027-01-05T06:30:00Z');
function world() {
  const db = openDatabase(':memory:');
  const user = (id, role) => db.run('INSERT INTO users(id,email,name,password,role) VALUES (?,?,?,?,?)', id, id + '@x', role + id, '', role);
  user(1, 'admin');
  let next = 10;
  return { ...db,
    cook(days, periods, places = ['baner'], extra = {}) { const id = next++; user(id, 'professional'); db.run("INSERT INTO professionals(user_id,category,locality,city,avail_days,avail_periods,experience,skills,availability,charges,consent_at,visible,approved) VALUES (?,?,'Baner','pune',?,?,1,'','',1,'x',1,?)", id, extra.category ?? 'Cooking', days, periods, extra.approved ?? 1); for (const name of places) db.run('INSERT INTO professional_localities VALUES (?,?,?)', id, name, name); return id; },
    family(cook, routine, locality = 'Baner', status = 'connected') { const id = next++; user(id, 'family'); db.run("INSERT INTO requirements(id,family_id,category,city,locality,schedule,budget,details,status) VALUES (?,?,'Cooking','pune',?,'',1,'',?)", id, id, locality, status); if (cook) { db.run("INSERT INTO enquiries(id,requirement_id,professional_id,status) VALUES (?,?,?,'connected')", id, id, cook); db.run("INSERT INTO routines(enquiry_id,days,start_minute,duration_minutes,starts_on,ends_on,status,created_by,created_at) VALUES (?,?,?,?,'2027-01-01',?,'active',1,1)", id, routine.days, routine.start, routine.minutes, routine.ends ?? null); } },
    cover:() => coverOf(db.all, now) };
}
const at = (day, part) => day * 4 + part; // Monday is 0, morning is 0.

test('cover counts who is free and finds the times nobody could step in', () => {
  const site = world();
  const asha = site.cook(31, 4); // Weekday evenings.
  site.family(asha, { days:31, start:18 * 60, minutes:90 });
  let [place] = site.cover();
  assert.deepEqual([place.people.length, place.families, place.free[at(0, 2)], place.short], [1, 1, 0, true]);
  assert.deepEqual(place.alone, [0, 1, 2, 3, 4].map(day => at(day, 2)));
  // A second cook covers all but Friday.
  site.cook(15, 4 | 1);
  [place] = site.cover();
  assert.deepEqual([place.alone, place.free[at(0, 2)], place.free[at(0, 0)]], [[at(4, 2)], 1, 1]);
  // One without a stated week is counted at any time, as in matching. Unapproved people and other services are not.
  site.cook(127, 15, ['baner'], { approved:0 }); site.cook(127, 15, ['baner'], { category:'Elderly care' });
  assert.equal(site.cover()[0].alone.length, 1);
  site.cook(null, null);
  assert.deepEqual([site.cover()[0].alone, site.cover()[0].short], [[], false]);
});

test('visits across parts of the day and past midnight count everywhere they touch', () => {
  const site = world();
  site.family(site.cook(127, 15), { days:64, start:20 * 60, minutes:11 * 60 }); // Sunday 8 pm to Monday 7 am.
  assert.deepEqual(site.cover()[0].booked, [at(0, 0), at(0, 3), at(6, 2), at(6, 3)]);
  const ended = world();
  ended.family(ended.cook(31, 4), { days:31, start:1080, minutes:90, ends:'2027-01-04' }, 'Baner');
  assert.deepEqual(ended.cover(), [], 'finished timetables are not demand');
});

test('demand with nobody to meet it comes first', () => {
  const site = world();
  site.cook(127, 15);
  site.run("INSERT INTO open_areas(category,city,locality,locality_key) VALUES ('','pune','Baner','baner'),('Cooking','mumbai','','')");
  site.family(null, null, 'Aundh', 'submitted');
  site.run("INSERT INTO waiting_list(user_id,category,city,locality,locality_key,created_at) VALUES (1,'Babysitter','pune','Kothrud','kothrud',1)");
  const seen = site.cover().map(item => [item.category, item.city, item.locality, item.open, item.waiting, item.people.length, item.short]);
  // Both have one family and nobody to send, so they share the top of the list, in order of name.
  assert.deepEqual(seen[1], ['Cooking', 'pune', 'Aundh', 1, 0, 0, true]);
  assert.deepEqual(seen[0], ['Babysitter', 'pune', 'Kothrud', 0, 1, 0, true]);
  assert.ok(seen.some(item => item[0] === 'Elderly care' && item[2] === 'Baner' && item[6]), 'opened for every service, but nobody offers this one');
  assert.deepEqual(seen.at(-1), ['Cooking', 'pune', 'Baner', 0, 0, 1, false]);
});

test('only the team can see cover', async () => {
  assert.deepEqual((await call('admin/cover', {}, await signInAdmin())).places, []);
  await call('admin/cover', {}, await join('Cover Family', 'family'), 403);
  await call('admin/cover', {}, undefined, 401);
});
