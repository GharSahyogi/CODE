import { passChecks } from './scripts/pass-checks.mjs';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { inferArea, localityKey, areaMatches, availabilityOverlaps, maskFrom, weekdays, availabilityText } from './public/areas.js';
import { withAreas, profileArea, requestArea } from './src/areas.mjs';
import { migrate, migrations } from './src/migrations.mjs';

test('legacy area text is split into a city and localities', () => {
  assert.deepEqual(inferArea('Sector 56, Gurugram'), {city:'delhi-ncr', localities:['Sector 56','Gurugram']});
  assert.deepEqual(inferArea('Andheri West, Bombay'), {city:'mumbai', localities:['Andheri West']});
  assert.deepEqual(inferArea('Koramangala / Bangalore'), {city:'bengaluru', localities:['Koramangala']});
  assert.deepEqual(inferArea('560034'), {city:'bengaluru', localities:['560034']});
  assert.deepEqual(inferArea('Mumbai'), {city:'mumbai', localities:[]});
  assert.deepEqual(inferArea('Test locality'), {city:'', localities:[]});
  assert.equal(localityKey('  Sector-56 '), localityKey('sector 56'));
});

test('structured matching needs the same city and a served locality', () => {
  const profile = {city:'delhi-ncr', locality:'Sector 56, DLF Phase 1', localities:['Sector 56','DLF Phase 1']};
  assert.ok(areaMatches(profile, {city:'delhi-ncr', locality:'sector-56'}));
  assert.ok(areaMatches(profile, {city:'delhi-ncr', locality:'DLF  phase 1'}));
  assert.ok(areaMatches(profile, {city:'delhi-ncr', locality:''}), 'a city-only search lists every locality');
  assert.ok(!areaMatches(profile, {city:'mumbai', locality:'Sector 56'}), 'same locality name in another city');
  assert.ok(!areaMatches(profile, {city:'delhi-ncr', locality:'Sector 57'}));
  assert.ok(!areaMatches(profile, {city:'delhi-ncr', locality:'Sector'}), 'no partial matches');
  const legacy = {city:null, locality:'Test Locality', localities:[]};
  assert.ok(areaMatches(legacy, {city:null, locality:'test   locality'}));
  assert.ok(!areaMatches(legacy, {city:'pune', locality:''}));
  assert.ok(areaMatches(legacy, {city:'', locality:''}));
});

test('stated availability must overlap on a day and a time of day', () => {
  const weekdayEvenings = {avail_days:maskFrom(['mon','tue','wed','thu','fri'], weekdays), avail_periods:0b0100};
  const saturdayEvening = {avail_days:maskFrom(['sat'], weekdays), avail_periods:0b0100};
  const mondayMorning = {avail_days:maskFrom(['mon'], weekdays), avail_periods:0b0001};
  assert.ok(availabilityOverlaps(weekdayEvenings, {avail_days:maskFrom(['fri','sat'], weekdays), avail_periods:0b0110}));
  assert.ok(!availabilityOverlaps(weekdayEvenings, saturdayEvening));
  assert.ok(!availabilityOverlaps(weekdayEvenings, mondayMorning));
  assert.ok(availabilityOverlaps(weekdayEvenings, {avail_days:null, avail_periods:null}), 'unstated never excludes');
  assert.equal(availabilityText(weekdayEvenings), 'Mon, Tue, Wed, Thu, Fri · evening');
});

test('request and profile input is validated and normalised', () => {
  const base = {city:'pune', locality:' Baner ', days:['sat'], periods:'morning'};
  assert.deepEqual(requestArea(base), {city:'pune', locality:'Baner', avail_days:32, avail_periods:1});
  assert.deepEqual(requestArea({locality:'Baner, Pune'}), {city:'pune', locality:'Baner', avail_days:null, avail_periods:null});
  assert.throws(() => requestArea({...base, city:'atlantis'}), /listed city/);
  assert.throws(() => requestArea({...base, periods:[]}), /at least one day and one time/);
  assert.throws(() => requestArea({...base, days:['someday']}), /valid days/);
  assert.throws(() => requestArea({...base, locality:' ,, '}), /locality/);
  const profile = profileArea({city:'pune', localities:'Baner, baner ; Aundh', days:['mon'], periods:['night']});
  assert.deepEqual(profile.localities, ['Baner','Aundh']);
  assert.equal(profile.locality, 'Baner, Aundh');
  assert.throws(() => profileArea({city:'pune', localities:' , '}), /at least one locality/);
  assert.throws(() => profileArea({city:'pune', localities:Array.from({length:11}, (_, i) => 'Area ' + i)}), /up to 10/);
  assert.deepEqual(profileArea({locality:'Sector 56, Gurugram'}).localities, ['Sector 56','Gurugram']);
});

test('existing records migrate to structured areas once and unknown areas stay as text', () => {
  const db = new DatabaseSync(':memory:');
  migrate(db, migrations.slice(0, migrations.findIndex(m => m.name === 'cities, localities and availability'))); // the schema before this change
  db.exec(`INSERT INTO users(id,email,name,password,role) VALUES (1,'a@x.test','A','x','professional'),(2,'b@x.test','B','x','professional'),(3,'c@x.test','C','x','family');
    INSERT INTO professionals(user_id,category,locality,experience,skills,availability,charges,consent_at,visible,approved)
      VALUES (1,'Cooking','Sector 56, Gurugram',1,'s','a',1,'t',1,1),(2,'Cooking','Somewhere quiet',1,'s','a',1,'t',1,1);
    INSERT INTO requirements(id,family_id,category,locality,schedule,budget,details)
      VALUES (10,3,'Cooking','sector 56 , gurugram','s',1,''),(11,3,'Cooking','Mumbai','s',1,''),(12,3,'Cooking','Somewhere quiet','s',1,'');`);
  migrate(db);
  migrate(db);
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, migrations.length);
  const profiles = withAreas(db, db.prepare('SELECT * FROM professionals ORDER BY user_id').all());
  assert.equal(profiles[0].city, 'delhi-ncr');
  assert.deepEqual(profiles[0].localities, ['Sector 56','Gurugram']);
  assert.equal(profiles[1].city, null);
  assert.deepEqual(profiles[1].localities, []);
  const requests = db.prepare('SELECT * FROM requirements ORDER BY id').all();
  assert.deepEqual(requests.map(r => [r.city, r.locality]),
    [['delhi-ncr','sector 56, gurugram'],['mumbai',''],[null,'Somewhere quiet']]);
  assert.ok(requests.every(r => r.avail_days === null && r.avail_periods === null));
  assert.ok(areaMatches(profiles[1], requests[2]), 'unrecognised areas still match on text as before');
});

test('directory search and introductions use structured areas and availability', async () => {
  const password = 'Local-pilot-password-123';
  Object.assign(process.env, {GHARS_TEST:'1', DB_PATH:':memory:', ADMIN_EMAIL:'admin@example.test', ADMIN_PASSWORD:password, COOKIE_SECURE:'0'});
  const {handleRequest} = await import('./server.mjs');
  async function request(path, body, cookie, expected = 200) {
    const req = Object.assign(Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]), {
      url:'/api/v1/' + path, method:body === undefined ? 'GET' : 'POST', socket:{remoteAddress:'areas-test'},
      headers:{...(body === undefined ? {} : {'content-type':'application/json'}), ...(cookie ? {cookie} : {})}});
    const headers = new Map();
    const res = {statusCode:200, setHeader:(key,value) => headers.set(key,value), end(value) { this.body = String(value); }};
    await handleRequest(req,res);
    assert.equal(res.statusCode, expected, res.body);
    return {result:JSON.parse(res.body), cookie:headers.get('Set-Cookie')?.split(';')[0]};
  }
  const signUp = (name, role) => request('register',{password,name,role,email:name + '@areas.test'});
  const admin = await request('login',{email:'admin@example.test',password});
  const family = await signUp('family','family');
  const pros = {evening:await signUp('evening','professional'), morning:await signUp('morning','professional'), mumbai:await signUp('mumbai','professional')};
  const profile = {category:'Cooking',experience:4,skills:'Meals',availability:'See days',charges:300,charges_unit:'visit',
    consent:true,visible:true,directoryConsent:true};
  await request('profile',{...profile,city:'pune',localities:['Baner','Aundh'],days:['mon','tue','wed'],periods:['evening']},pros.evening.cookie);
  await request('profile',{...profile,city:'pune',localities:'Baner',days:['mon','tue','wed'],periods:['morning']},pros.morning.cookie);
  await request('profile',{...profile,city:'mumbai',localities:'Baner',days:['mon'],periods:['evening']},pros.mumbai.cookie);
  await request('profile',{...profile,city:'pune',localities:'Baner',days:['mon']},pros.mumbai.cookie,400);
  const professionals = (await request('admin/queue',{queue:'professionals'},admin.cookie)).result.items;
  for (const p of professionals) { await passChecks((path, body) => request(path, body, admin.cookie), p.user_id); await request('admin/review',{id:p.user_id,approved:true},admin.cookie); }
  const id = name => professionals.find(p => p.name === name).user_id;
  assert.deepEqual(professionals.find(p => p.name === 'evening').localities, ['Baner','Aundh']);
  assert.deepEqual(professionals.find(p => p.name === 'evening').periods, ['evening']);

  const search = async filters => (await request('directory/search',{category:'Cooking',offset:0,...filters},family.cookie)).result;
  const names = result => result.professionals.map(p => p.name).sort();
  assert.deepEqual(names(await search({city:'pune',locality:'baner'})), ['evening','morning']);
  assert.deepEqual(names(await search({city:'pune',locality:'Aundh'})), ['evening']);
  assert.deepEqual(names(await search({city:'pune'})), ['evening','morning']);
  assert.deepEqual(names(await search({city:'mumbai',locality:'Baner'})), ['mumbai']);
  assert.deepEqual(names(await search({locality:'Baner, Pune'})), ['evening','morning'], 'legacy clients send one area string');
  assert.deepEqual(names(await search({city:'pune',locality:'Baner',days:['tue'],periods:['evening']})), ['evening']);
  assert.equal((await search({city:'pune',locality:'Baner',days:['sun'],periods:['evening']})).total, 0);
  assert.ok(!('avail_days' in (await search({city:'pune'})).professionals[0]));
  await request('directory/search',{city:'nowhere',offset:0},family.cookie,400);
  assert.deepEqual((await request('localities',{city:'pune'},family.cookie)).result.localities, ['Aundh','Baner']);
  await request('localities',{city:'pune'},undefined,401);
  await request('localities',{city:'atlantis'},family.cookie,400);

  const care = {category:'Cooking',city:'pune',locality:'BANER',days:['mon'],periods:['evening'],schedule:'Mondays',budget:300,budget_unit:'visit'};
  await request('requirements',care,family.cookie);
  const requirement = (await request('dashboard',undefined,family.cookie)).result.requirements[0];
  assert.equal(requirement.city,'pune');
  assert.deepEqual([requirement.days,requirement.periods],[['mon'],['evening']]);
  await request('admin/introduce',{id:requirement.id,professional:id('mumbai')},admin.cookie,409);
  await request('admin/introduce',{id:requirement.id,professional:id('morning')},admin.cookie,409);
  await request('admin/introduce',{id:requirement.id,professional:id('evening')},admin.cookie);
});

test('PIN codes that cannot be right are refused, and spaces in them do not matter', async () => {
  const {tidyLocality} = await import('./public/areas.js');
  const {requestArea, profileArea, searchFilter} = await import('./src/areas.mjs');
  for (const good of ['411045', '411 045', ' 411-045 ', '४११०४५']) assert.equal(tidyLocality(good), '411045', good);
  for (const name of ['', 'Baner', 'Sector 56', 'Sector 56, Gurugram', 'Phase 1, 2', 'Baner, 411045']) assert.equal(tidyLocality(name), name);
  for (const bad of ['1', '12201', '1220111', '000000', '012345', '99', 'Baner, 41104']) assert.equal(tidyLocality(bad), null, bad);
  assert.equal(requestArea({city:'pune', locality:'411 045'}).locality, '411045');
  assert.throws(() => requestArea({city:'pune', locality:'000000'}), {status:400, message:/6-digit PIN code/});
  assert.throws(() => profileArea({city:'pune', localities:'Baner, 4110'}), {status:400});
  assert.throws(() => searchFilter({locality:'12345'}), {status:400});
});
