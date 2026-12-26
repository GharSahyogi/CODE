// Tries every action on the site against one family's and one professional's records, as people who have no business
// with them: signed out, another family and another professional. Then checks what the two sides see of each other.
// Routes come from the API contract, so new ones are included by themselves.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join as path } from 'node:path';

const folder = mkdtempSync(path(tmpdir(), 'gs-break-in-'));
process.env.TEST_DB = path(folder, 'site.sqlite');
const { call, connect, join, professional, request, signInAdmin } = await import('./scripts/test-app.mjs');
const { openDatabase } = await import('./src/db.mjs');
const db = openDatabase(process.env.TEST_DB);
after(() => { db.db.close(); rmSync(folder, { recursive:true, force:true }); });

const india = days => new Date(Date.now() + days * 86_400_000 + 330 * 60_000).toISOString().slice(0, 10);
const admin = await signInAdmin();
const family = await join('Victim Family', 'family');
const cook = await professional(admin, 'Victim Cook', { phone:'9811100001' });
const user = async cookie => (await call('session', undefined, cookie)).user;

// Everything private, each with words that can be searched for.
await call('account/phone', { phone:'9811100002' }, family);
await call('admin/settings/save', { key:'payments', upi_id:'example@bank', instructions:'' }, admin);
const { enquiry, request:wanted } = await connect(admin, family, cook, { days:['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'], details:'Secret request details' });
await call('routines/offer', { enquiry, days:['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'], time:'18:00', duration_minutes:60, starts_on:india(1) }, cook.cookie);
await call('routines/answer', { id:1, answer:'accept' }, family);
await call('routines/offer', { enquiry, days:['mon'], time:'20:00', duration_minutes:30, starts_on:india(1) }, cook.cookie);
await call('visits/place', { request:wanted, address:'Flat 9, Secret Towers', directions:'Secret gate', sharePhone:true }, family);
await call('profile/phone', { enabled:true }, cook.cookie);
await call('admin/agreements/offer', { enquiry, title:'Dinners', price:'7431', period:'month', starts_on:india(-3), includes:'', pay:'5219', pay_unit:'month' }, admin);
await call('agreements/answer', { id:1, revision:1, answer:'accept' }, family);
await call('admin/payments/record', { agreement:1, amount:'1000', method:'upi', reference:'SECRETREF1', paid_on:india(0) }, admin);
await call('payments/tell', { agreement:1, amount:'500', method:'upi', reference:'SECRETREF2', paid_on:india(0) }, family);
await call('admin/payouts/record', { professional:cook.id, month:india(0).slice(0, 7), amount:'300', method:'bank', reference:'SECRETPAYOUT', paid_on:india(0) }, admin);
await call('support/create', { kind:'general', message:'Secret family question' }, family);
await call('support/create', { kind:'general', message:'Secret cook question' }, cook.cookie);
await call('safety/report', { kind:'behaviour', urgency:'standard', details:'Secret safety worry' }, family);
const ends = Date.now() - 86_400_000;
db.run("INSERT INTO visits(enquiry_id,starts_at,ends_at,status) VALUES (?,?,?,'completed'),(?,?,?,'confirmed')", enquiry, ends - 3_600_000, ends, enquiry, ends + 3_600_000, ends + 7_200_000);
await call('feedback/give', { enquiry, score:'bad', comment:'Secret unhappy note' }, family);
await call('replacements/request', { id:db.get("SELECT min(id) AS id FROM visits WHERE status='confirmed' AND starts_at>?", Date.now()).id }, family);
const link = await call('admin/people/invite', { role:'professional', name:'Secret Invitee', phone:'9811100003', language:'en' }, admin);

const other = await join('Nosy Family', 'family');
const rival = await professional(admin, 'Nosy Cook');
// Prices are looked for as whole numbers, in rupees or paise. Their digits also turn up inside timestamps now and then.
const secrets = /Secret|9811100001|9811100002|9811100003|(?<!\d)(7431|5219)(00)?(?!\d)|SECRET|victim\.(family|cook)@/;
const shows = (text, word) => /^\d+$/.test(word) ? new RegExp(`(?<!\\d)${word}(?!\\d)`).test(text) : text.includes(word);

const contract = JSON.parse(readFileSync(new URL('./docs/openapi.json', import.meta.url), 'utf8'));
// These end the attacker's own account or session, or only change their own details.
const skipped = new Set(['/logout', '/register', '/login', '/mobile/register', '/mobile/login', '/account/delete', '/account/password', '/password/forgot', '/password/reset', '/payments/webhook', '/founding/register']);
const routes = Object.entries(contract.paths).flatMap(([route, methods]) => Object.entries(methods).filter(() => !skipped.has(route)).map(([method, about]) =>
  ({ route, method, fields:Object.keys(about.requestBody?.content?.['application/json']?.schema?.properties ?? {}) })));
const later = india(5);
const guesses = { enabled:true, name:'Nosy', score:'good', comment:'x', month:india(0).slice(0, 7), amount:'100', method:'upi', reference:'NOSY', paid_on:india(0), reason:'x', outcome:'cancelled', note:'x', message:'x', status:'open', address:'Somewhere else 12', directions:'', sharePhone:true,
  ends_on:india(0), starts_on:india(1), days:['mon'], time:'06:00', duration_minutes:60, start:later + 'T06:00', end:later + 'T08:00', confirmed:[], offered:[], revision:1, version:1, kind:'general', urgency:'standard', details:'x', from:india(-30), to:india(30), report:'payments', city:'pune', category:'', locality:'Baner',
  localities:'Baner', search:'', offset:0, approved:true, agreed:true, language:'en', phone:'9800000009', role:'family', title:'x', price:'1', period:'month', queue:'requests', consent:true, stopVisits:true, extra:true, issued:india(-1), score_:'' };
const variants = [{}, { status:'accepted', decision:'accept', answer:'accept', filter:'all' }, { status:'confirmed', decision:'decline', answer:'decline', scope:'remaining' }, { status:'offered', filter:'open' }];
const ids = [...new Set([1, 2, 3, 4, 5, wanted, enquiry, cook.id, (await user(family)).id, ...db.all('SELECT id FROM visits ORDER BY id DESC LIMIT 3').map(row => row.id)])];
const idFields = ['id', 'enquiry', 'request', 'agreement', 'professional', 'visit', 'replaces', 'replace', 'plan', 'owner', 'before'];

// Every row, apart from logs that grow by themselves.
const tables = db.all("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").map(row => row.name).filter(name => !['audit', 'notifications', 'email_outbox', 'push_outbox', 'verification_codes', 'sign_in_challenges', 'nudges'].includes(name));
const rows = () => new Map(tables.map(name => [name, new Map(db.all(`SELECT rowid AS _row,* FROM ${name}`).map(row => [row._row, JSON.stringify({ ...row, last_seen_at:0, expires:0 })]))]));
const mine = async cookie => cookie ? (await user(cookie)).id : null;

async function attack(cookie, name) {
  const me = await mine(cookie);
  const before = rows();
  const leaks = new Set();
  let tries = 0;
  for (const { route, method, fields } of routes) {
    const used = fields.length ? fields : ['id'];
    const targets = used.some(field => idFields.includes(field)) ? ids : [1];
    for (const id of method === 'get' ? [1] : targets) for (const variant of method === 'get' ? [{}] : variants) {
      const body = { ...guesses, ...variant, ...Object.fromEntries(idFields.map(field => [field, id])), ids:[id], weeks:1 };
      for (const field of ['replaces', 'replace', 'plan']) if (!used.includes(field)) delete body[field];
      if (!used.includes('replace') || variant.scope) delete body.replace;
      const response = await request('/api/v1' + route, method === 'get' ? { cookie } : { method:'POST', body, cookie });
      tries++;
      assert.ok(response.status < 500, `${name}: ${route} broke with ${response.text}`);
      if (secrets.test(response.text)) leaks.add(`${route} showed ${response.text.match(secrets)[0]}`);
      if (!cookie && response.status === 200 && !['/catalog', '/session', '/survey/privileges'].includes(route)) leaks.add(`${route} answered without signing in`);
      if (/^\/admin\//.test(route) && response.status === 200) leaks.add(`${route} is open to them`);
    }
  }
  const changed = [];
  const now = rows();
  for (const [table, was] of before) for (const [row, text] of was) {
    if (now.get(table).get(row) === text) continue;
    const data = JSON.parse(text);
    if ([data.user_id, data.professional_id, data.family_id, table === 'users' ? data.id : null].includes(me) && me) continue; // Their own.
    changed.push(`${table} ${row}: ${text} became ${now.get(table).get(row) ?? 'nothing'}`);
  }
  return { tries, leaks:[...leaks], changed };
}

for (const [name, cookie] of [['Signed out', undefined], ['Another family', other], ['Another professional', rival.cookie]]) {
  test(`${name} cannot see or change anyone else's records`, async () => {
    const { tries, leaks, changed } = await attack(cookie, name);
    assert.ok(tries > 500, String(tries));
    assert.deepEqual(leaks, []);
    assert.deepEqual(changed, []);
  });
}

test('the two sides of a booking see only their own half', async () => {
  const month = india(0).slice(0, 7);
  const seen = async (cookie, extra = []) => JSON.stringify(await Promise.all([...['dashboard', 'account/export', 'notifications', 'session'].map(route => call(route, undefined, cookie)), call('support/list', { filter:'all' }, cookie), ...extra]));
  const professionalSees = await seen(cook.cookie, [call('statements/mine', { month }, cook.cookie), ...[1, 2].map(id => request('/api/payments/receipt', { method:'POST', body:{ id }, cookie:cook.cookie }))]);
  for (const hidden of ['7431', '743100', 'SECRETREF', 'Secret safety', 'Secret unhappy', 'Secret family question', 'victim.family@', 'Secret request details']) assert.ok(!shows(professionalSees, hidden), 'the professional sees ' + hidden);
  const familySees = await seen(family);
  for (const hidden of ['5219', '521900', 'SECRETPAYOUT', 'Secret cook question', 'victim.cook@']) assert.ok(!shows(familySees, hidden), 'the family sees ' + hidden);
  assert.ok(professionalSees.includes('Secret Towers') && familySees.includes('743100'), 'each still sees what is theirs');
});

test('links from the team cannot be guessed or read back', async () => {
  const token = link.link.split('#join=')[1];
  assert.equal(db.all('SELECT * FROM people_links').some(row => JSON.stringify(row).includes(token)), false);
  for (const wrong of [token.slice(0, -1), token.slice(0, -1) + (token.endsWith('0') ? '1' : '0'), token.toUpperCase() + ' ', [token], { $ne:'' }, null]) await call('people/open', { token:wrong }, undefined, 404);
  assert.equal((await call('people/open', { token })).name, 'Secret Invitee');
});

test('duties are read by the professional who is asked, and only when the family was told', async () => {
  const third = await join('Duties Family', 'family');
  const { enquiry:pair } = await connect(admin, third, cook, { days:['mon'], details:'No peanuts please', detailsShown:'true' });
  const read = async cookie => (await call('dashboard', undefined, cookie)).enquiries?.find(item => item.id === pair);
  assert.equal((await read(cook.cookie)).details, 'No peanuts please');
  assert.doesNotMatch(JSON.stringify(await call('dashboard', undefined, rival.cookie)), /peanuts/);
  const older = (await call('dashboard', undefined, cook.cookie)).enquiries.find(item => item.id === enquiry);
  assert.deepEqual([older.details, older.details_private], ['', 1], 'an older request only says that there is something to ask about');
  // Someone who says no can no longer read it.
  db.run("UPDATE enquiries SET status='declined' WHERE id=?", pair);
  assert.equal((await read(cook.cookie)).details, '');
});
