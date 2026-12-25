import test from 'node:test';
import assert from 'node:assert/strict';
import { call, connect, delivery, join, professional, request, signInAdmin } from './scripts/test-app.mjs';
import { phoneNumber } from './src/validation.mjs';
import { phoneText } from './public/components.js';

const admin = await signInAdmin();
const get = (path, cookie) => call(path, undefined, cookie);
// The next Monday at 6 pm in India, at least a week away.
const monday = (weeks = 1) => { const date = new Date(Date.now() + weeks * 7 * 86_400_000 + 330 * 60_000); while (date.getUTCDay() !== 1) date.setUTCDate(date.getUTCDate() + 1); return date.toISOString().slice(0, 10) + 'T18:00'; };
async function book(family, person, enquiry, start) {
  await call('visits/offer', {enquiry, start, duration_minutes:60}, person.cookie);
  const offer = (await get('dashboard', family)).visits.find(item => item.status === 'offered');
  await call('visits/confirm', {id:offer.id}, family);
  return offer.id;
}
const visitOf = async (id, cookie) => (await get('dashboard', cookie)).visits.find(item => item.id === id);
const tokenOf = link => link.split('#join=')[1];

test('mobile numbers are kept in one form', () => {
  for (const text of ['98765 43210', '098765-43210', '919876543210', '+91 98765 43210', '0091 98765 43210', '९८७६५४३२१०']) assert.equal(phoneNumber(text), '+919876543210', text);
  assert.equal(phoneNumber('+44 (0)7700 900123'.replace('(0)', '')), '+447700900123');
  assert.equal(phoneNumber(''), '');
  assert.equal(phoneText('+919876543210'), '+91 98765 43210');
  assert.equal(phoneText('+447700900123'), '+447700900123');
  for (const text of ['12345', '5876543210', '+91 12345 67890', 'call me', '+0123456789', '9'.repeat(30), {}, '<b>9876543210</b>']) assert.throws(() => phoneNumber(text, {required:true}), {status:400});
});

test('a number is for the team, until its owner chooses otherwise', async () => {
  const family = await join('Phone Family', 'family');
  const person = await professional(admin, 'Phone Helper', {phone:'98765 43210'});
  assert.equal((await get('session', person.cookie)).user.phone, '+919876543210');
  await call('account/phone', {phone:'nope'}, family, 400);
  await call('account/phone', {phone:'9812345678'}, undefined, 401);
  await call('account/phone', {phone:'9812345678'}, family);

  // Not in the directory, and not on the dashboard after connecting.
  const seen = JSON.stringify(await call('directory/search', {category:'', city:'pune', locality:'', offset:0}, family));
  assert.match(seen, /Phone Helper/);
  assert.doesNotMatch(seen, /9876543210|phone/);
  const {enquiry} = await connect(admin, family, person);
  assert.doesNotMatch(JSON.stringify(await get('dashboard', family)), /9876543210/);
  assert.doesNotMatch(JSON.stringify(await get('dashboard', person.cookie)), /9812345678|Phone Family/);

  // The team sees both.
  const [introduction] = (await call('admin/queue', {queue:'introductions', search:'Phone Helper'}, admin)).items;
  assert.deepEqual([introduction.professional_phone, introduction.family_phone, introduction.family_name], ['+919876543210', '+919812345678', 'Phone Family']);
  assert.equal((await call('admin/queue', {queue:'requests', search:'98123'}, admin)).items[0].family_phone, '+919812345678');

  // A booked visit alone shares neither number.
  const visit = await book(family, person, enquiry, monday());
  assert.equal((await visitOf(visit, family)).professional_phone, undefined);
  await call('profile/phone', {enabled:'yes'}, person.cookie, 400);
  await call('profile/phone', {enabled:true}, family, 403);
  await call('profile/phone', {enabled:true}, person.cookie);
  assert.equal((await visitOf(visit, family)).professional_phone, '+919876543210');
  assert.equal((await get('dashboard', person.cookie)).profile.approved, 1, 'showing a number does not send the profile back for review');
  await call('profile/phone', {enabled:false}, person.cookie);
  assert.equal((await visitOf(visit, family)).professional_phone, undefined);

  // Removing the number withdraws the choice too.
  await call('profile/phone', {enabled:true}, person.cookie);
  await call('account/phone', {phone:''}, person.cookie);
  await call('profile/phone', {enabled:true}, person.cookie, 409);
  await call('account/phone', {phone:'9876543210'}, person.cookie);
  assert.equal((await visitOf(visit, family)).professional_phone, undefined);
});

test('an address is shown only while a visit is booked', async () => {
  const family = await join('Place Family', 'family');
  const other = await join('Other Family', 'family');
  const person = await professional(admin, 'Place Helper');
  const stranger = await professional(admin, 'Place Stranger');
  await call('requirements', {category:'Cooking', city:'pune', locality:'Baner', days:['mon'], periods:['evening'], schedule:'Mondays', budget:500, budget_unit:'visit', details:'', phone:'9811111111'}, other);
  const {request:id, enquiry} = await connect(admin, family, person);
  const place = {request:id, address:'Flat 12, Example Towers, Baner Road', directions:'Ring the top bell'};
  await call('visits/place', place, undefined, 401);
  await call('visits/place', place, person.cookie, 403);
  await call('visits/place', place, other, 404);
  await call('visits/place', {...place, address:'Baner'}, family, 400);
  await call('visits/place', {...place, address:''}, family, 400);
  await call('visits/place', {...place, address:'x'.repeat(301)}, family, 400);
  await call('visits/place', {...place, sharePhone:true}, family, 409);
  await call('visits/place', place, family);

  // Connected, but nothing booked yet.
  assert.doesNotMatch(JSON.stringify(await get('dashboard', person.cookie)), /Example Towers/);
  await call('visits/offer', {enquiry, start:monday(), duration_minutes:60}, person.cookie);
  assert.doesNotMatch(JSON.stringify(await get('dashboard', person.cookie)), /Example Towers/, 'an offer is not a booking');
  const offer = (await get('dashboard', family)).visits.find(item => item.status === 'offered');
  await call('visits/confirm', {id:offer.id}, family);
  assert.deepEqual((await visitOf(offer.id, person.cookie)).place, {address:place.address, directions:place.directions, family_name:'Place Family'});
  assert.doesNotMatch(JSON.stringify(await get('dashboard', stranger.cookie)), /Example Towers/);
  assert.equal((await visitOf(offer.id, admin)).place.address, place.address);

  // Sharing a number is a separate choice, and a change tells the professional without saying the address.
  await call('account/phone', {phone:'9812345678'}, family);
  assert.equal((await visitOf(offer.id, person.cookie)).place.family_phone, undefined);
  await call('visits/place', {...place, address:'Flat 14, Example Towers, Baner Road', sharePhone:true}, family);
  assert.deepEqual((await visitOf(offer.id, person.cookie)).place, {address:'Flat 14, Example Towers, Baner Road', directions:place.directions, family_name:'Place Family', family_phone:'+919812345678'});
  const {notifications} = await get('notifications', person.cookie);
  assert.equal(notifications[0].kind, 'visit_place_saved');
  assert.doesNotMatch(notifications[0].message, /Towers|Place Family/);
  assert.equal((await get('dashboard', family)).lastPlace.address, 'Flat 14, Example Towers, Baner Road');
  await call('account/phone', {phone:''}, family);
  assert.equal((await visitOf(offer.id, person.cookie)).place.family_phone, undefined);

  // Removing it, or cancelling, takes it off their screen.
  await call('visits/place/remove', {request:id}, other, 404);
  await call('visits/place/remove', {request:id}, family);
  assert.equal((await visitOf(offer.id, person.cookie)).place, null);
  await call('visits/place', place, family);
  await call('visits/cancel', {id:offer.id, status:'confirmed'}, family);
  assert.doesNotMatch(JSON.stringify(await get('dashboard', person.cookie)), /Example Towers/);

  // It is in the family's own download, and goes with the account.
  assert.equal((await get('account/export', family)).visit_addresses[0].address, place.address);
  assert.doesNotMatch(JSON.stringify(await get('account/export', person.cookie)), /Example Towers/);
});

test('people without an email join, sign in and leave with links from the team', async () => {
  const family = await join('Not Admin', 'family');
  const invite = {role:'professional', name:'Lata Devi', phone:'98222 22222', language:'hi'};
  await call('admin/people/invite', invite, family, 403);
  await call('admin/people/invite', {...invite, phone:''}, admin, 400);
  await call('admin/people/invite', {...invite, role:'admin'}, admin, 400);
  const first = await call('admin/people/invite', invite, admin);
  const second = await call('admin/people/invite', invite, admin);
  assert.match(second.link, /^https:\/\/gharsahyogi\.in\/\?lang=hi#join=[a-f0-9]{64}$/);
  await call('people/open', {token:tokenOf(first.link)}, undefined, 404); // Replaced by the second.
  await call('people/open', {token:'x'}, undefined, 404);
  assert.deepEqual(await call('people/open', {token:tokenOf(second.link)}), {kind:'join', role:'professional', name:'Lata Devi', cookie:undefined});
  await call('people/join', {token:tokenOf(second.link), name:'Lata Devi'}, undefined, 400); // They have to agree.
  await call('people/sign-in', {token:tokenOf(second.link)}, undefined, 400);
  const joined = await request('/api/people/join', {method:'POST', body:{token:tokenOf(second.link), name:'Lata Devi', consent:true}});
  assert.equal(joined.status, 200);
  assert.match(joined.headers['set-cookie'], /Max-Age=7776000/);
  const lata = joined.headers['set-cookie'].split(';')[0];
  await call('people/join', {token:tokenOf(second.link), name:'Someone Else', consent:true}, undefined, 404);
  const {user} = await get('session', lata);
  assert.deepEqual([user.name, user.role, user.phone, user.language, user.email, user.link_only], ['Lata Devi', 'professional', '+919822222222', 'hi', '', 1]);

  // The made-up address is never shown, and is no use to anyone.
  await call('profile', {category:'Cooking', city:'pune', localities:['Baner'], days:['mon'], periods:['evening'], experience:4, skills:'Home cooking', availability:'Evenings', charges:400, charges_unit:'visit', consent:true, visible:true}, lata);
  for (const data of [await call('admin/queue', {queue:'professionals', search:'Lata'}, admin), await call('admin/people', {}, admin), await get('account/export', lata), await get('dashboard', lata)]) assert.doesNotMatch(JSON.stringify(data), /no-email/);
  assert.equal((await call('admin/queue', {queue:'professionals', search:'no-email'}, admin)).total, 0);
  const sent = delivery.outbox.length;
  await call('account/email/send-code', {}, lata, 409);
  await call('account/password', {currentPassword:'x', newPassword:'y'.repeat(12)}, lata, 409);
  assert.equal(delivery.outbox.length, sent);

  // A new phone: the team makes a link, and the old phone is signed out when it is used.
  const people = await call('admin/people', {search:'98222'}, admin);
  assert.deepEqual(people.people.map(item => item.name), ['Lata Devi']);
  const outsider = await join('Has Email', 'family');
  await call('admin/people/sign-in-link', {id:(await get('session', outsider)).user.id}, admin, 404); // Never for accounts with their own password.
  await call('admin/people/sign-in-link', {id:user.id}, family, 403);
  const again = await call('admin/people/sign-in-link', {id:user.id}, admin);
  assert.equal((await call('people/open', {token:tokenOf(again.link)})).kind, 'sign_in');
  await call('people/join', {token:tokenOf(again.link), name:'Lata', consent:true}, undefined, 400);
  assert.equal((await get('session', lata)).user.name, 'Lata Devi', 'making a link changes nothing until it is used');
  const fresh = (await call('people/sign-in', {token:tokenOf(again.link)})).cookie;
  assert.equal((await get('session', lata)).user, null);
  assert.equal((await get('session', fresh)).user.id, user.id);
  await call('people/sign-in', {token:tokenOf(again.link)}, undefined, 404);

  // A cancelled link stops working.
  const cancelled = await call('admin/people/sign-in-link', {id:user.id}, admin);
  const [waiting] = (await call('admin/people', {}, admin)).waiting;
  assert.equal(waiting.sign_in, 1);
  await call('admin/people/revoke', {id:waiting.id}, admin);
  await call('admin/people/revoke', {id:waiting.id}, admin, 409);
  await call('people/sign-in', {token:tokenOf(cancelled.link)}, undefined, 404);

  // Adding an email makes it an ordinary account.
  await call('account/email/add', {email:'has.email@example.test', password:'Local-link-test-123'}, fresh, 409);
  await call('account/email/add', {email:'lata.devi@example.test', password:'short'}, fresh, 400);
  await call('account/email/add', {email:'lata.devi@example.test', password:'Local-link-test-123'}, fresh);
  await call('account/email/add', {email:'lata2@example.test', password:'Local-link-test-123'}, fresh, 409);
  assert.equal((await get('session', fresh)).user.email, 'lata.devi@example.test');
  await call('login', {email:'lata.devi@example.test', password:'Local-link-test-123'});
  await call('admin/people/sign-in-link', {id:user.id}, admin, 404);
});

test('someone who joined with a link can delete their account without a password', async () => {
  const {link} = await call('admin/people/invite', {role:'family', name:'Leaving Soon', phone:'9833333333', language:'en'}, admin);
  assert.match(link, /gharsahyogi\.in\/#join=/);
  const {cookie} = await call('people/join', {token:tokenOf(link), name:'Leaving Soon', consent:true});
  await call('account/delete', {confirm:'no'}, cookie, 400);
  await call('account/delete', {confirm:'DELETE'}, cookie);
  assert.equal((await get('session', cookie)).user, null);
  assert.doesNotMatch(JSON.stringify([await call('admin/people', {}, admin), await call('admin/queue', {queue:'requests'}, admin)]), /Leaving Soon|9833333333/);
  // Everyone else still needs theirs.
  await call('account/delete', {confirm:'DELETE'}, await join('Needs Password', 'family'), 400);
});

test('the founder can ask everyone for a number', async () => {
  const family = await join('Required Family', 'family');
  const wanted = {category:'Cooking', city:'pune', locality:'Baner', days:['mon'], periods:['evening'], schedule:'Mondays', budget:500, budget_unit:'visit', details:''};
  assert.doesNotMatch((await request('/')).text, /"phone":true/);
  await call('admin/settings/save', {key:'booking', review:true, phone:true}, admin);
  assert.match((await request('/')).text, /"phone":true/);
  await call('requirements', wanted, family, 400);
  await call('requirements', {...wanted, phone:'9844444444'}, family);
  await call('requirements', {...wanted, again:true}, family); // Asked for once.
  await call('admin/settings/save', {key:'booking', review:true}, admin);
  assert.equal((await call('admin/settings', {}, admin)).booking.phone, false);
});

test('an address goes when the visit is over, follows a replacement, and is asked for once', async () => {
  const { openDatabase } = await import('./src/db.mjs');
  const { withPlaces } = await import('./src/places.mjs');
  const { replacementRoutes } = await import('./src/replacements.mjs');
  const { queueNudges } = await import('./src/nudges.mjs');
  const { prunePeopleLinks } = await import('./src/business/people.mjs');
  const { schedule } = await import('./src/routes/visits.mjs');
  const deps = { ...openDatabase(':memory:'), audit() {} };
  const { all, get:one, run } = deps;
  const hour = 3_600_000;
  // Noon in India, so that reminders may go out.
  const now = Math.floor(Date.now() / (24 * hour)) * 24 * hour + 6.5 * hour;
  for (const [id, role] of [[1, 'admin'], [2, 'family'], [3, 'professional'], [4, 'professional']]) run('INSERT INTO users(id,email,name,password,role) VALUES (?,?,?,?,?)', id, role + id + '@x', role + id, '', role);
  for (const id of [3, 4]) run("INSERT INTO professionals(user_id,category,locality,experience,skills,availability,charges,consent_at,visible,approved) VALUES (?,'Cooking','Baner',1,'','',1,'x',1,1)", id);
  run("INSERT INTO requirements(id,family_id,category,locality,schedule,budget,details,status) VALUES (1,2,'Cooking','Baner','',1,'','connected')");
  run("INSERT INTO enquiries(id,requirement_id,professional_id,status) VALUES (1,1,3,'connected')");
  const starts = now + 48 * hour;
  run("INSERT INTO visits(id,enquiry_id,starts_at,ends_at,status) VALUES (1,1,?,?,'confirmed')", starts, starts + hour);
  run("INSERT INTO audit(actor,action,subject,created_at) VALUES (2,'visit_confirmed',1,?)", new Date(now - 3 * hour).toISOString().slice(0, 19).replace('T', ' '));

  // Reminded once, a couple of hours after booking.
  const reminders = () => all("SELECT user_id FROM notifications WHERE kind='visit_place_waiting'").map(row => row.user_id);
  queueNudges(deps, now - 2.5 * hour);
  assert.deepEqual(reminders(), []);
  queueNudges(deps, now);
  queueNudges(deps, now + hour);
  assert.deepEqual(reminders(), [2]);

  run("INSERT INTO visit_places VALUES (1,'Flat 12, Example Towers','',0,1)");
  const sees = (id, time) => withPlaces(all, {id, role:'professional'}, schedule(all, {id, role:'professional'}, time), time).map(item => item.place?.address);
  assert.deepEqual(sees(3, now), ['Flat 12, Example Towers']);
  assert.deepEqual(sees(3, starts + 24 * hour), ['Flat 12, Example Towers'], 'a visit nobody has marked complete');
  assert.deepEqual(sees(3, starts + 26 * hour), [undefined], 'a day after it should have ended');
  run("UPDATE visits SET status='completed' WHERE id=1");
  assert.deepEqual(sees(3, starts + 2 * hour), [undefined]);
  run("UPDATE visits SET status='confirmed' WHERE id=1");

  // The replacement goes to the same home, and the first professional stops seeing it.
  run("INSERT INTO visit_replacements(id,visit_id,professional_id,status) VALUES (1,1,4,'accepted')");
  assert.deepEqual(sees(4, now), []);
  replacementRoutes({ ...deps, now:() => now })['POST /api/replacements/confirm']({ body:{id:1}, user:{id:2, role:'family'} });
  assert.deepEqual(sees(4, now), ['Flat 12, Example Towers']);
  assert.deepEqual(sees(3, now), [undefined]);

  // Names and numbers on old links are not kept.
  const link = expires => run("INSERT INTO people_links(token_hash,role,name,phone,language,expires,created_by,created_at) VALUES (?,'family','A','+919800000000','en',?,1,1)", 'hash' + expires, expires);
  link(now - 31 * 24 * hour); link(now - 29 * 24 * hour);
  prunePeopleLinks(deps, now);
  assert.equal(one('SELECT count(*) AS n FROM people_links').n, 1);

  // Clearing old requests takes their addresses too, and nothing newer.
  const { peopleDataRoutes } = await import('./src/business/people-data.mjs');
  const month = 31 * 24 * hour;
  run("UPDATE requirements SET created_at=? WHERE id=1", new Date(now - 6 * month).toISOString().slice(0, 19).replace('T', ' '));
  const retention = peopleDataRoutes({ ...deps, now:() => now, settings:{ read:() => ({ requests:3, support:null }) } });
  const team = { user:{ id:1, role:'admin' } };
  assert.equal(retention['POST /api/admin/retention'](team).requests, 0, 'its visit is still ahead');
  run('UPDATE visits SET starts_at=?,ends_at=? WHERE id=1', now - 5 * month, now - 5 * month + hour);
  assert.equal(retention['POST /api/admin/retention'](team).requests, 1);
  retention['POST /api/admin/retention/clear']({ ...team, body:{ approved:true, requests:1, support:0 } });
  assert.deepEqual(all('SELECT requirement_id FROM visit_places').map(row => row.requirement_id), [2]);
  assert.equal(retention['POST /api/admin/retention'](team).requests, 0);
});

test('a phone that joined with a link stays signed in while it is used, for up to a year', async () => {
  const { renewSession } = await import('./src/auth.mjs');
  const day = 86_400_000;
  const token = 'a'.repeat(64);
  const renewed = (link_only, created, expires, now) => {
    let until = expires;
    renewSession({ get:() => ({ expires, created_at:created }), run:(sql, value) => { until = value; } },
      { req:{ headers:{ cookie:'gs_session=' + token } }, res:{ setHeader() {} }, user:{ role:'professional', link_only }, session:'x' }, now);
    return Math.round((until - now) / day);
  };
  assert.equal(renewed(1, 0, 90 * day, 60 * day), 90);
  assert.equal(renewed(1, 0, 310 * day, 300 * day), 65, 'a year from joining');
  assert.equal(renewed(0, 0, 7 * day, 5 * day), 7, 'everyone else is unchanged');
});
