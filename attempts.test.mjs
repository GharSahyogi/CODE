import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join as path } from 'node:path';
import { earlierPayment } from './public/agreements-view.js';
import { restoreSnapshot, takeSnapshot } from './src/backups.mjs';
import { agreementRoutes } from './src/business/agreements.mjs';
import { bookRoutes } from './src/business/books.mjs';
import { settingsStore } from './src/business/settings.mjs';
import { openDatabase } from './src/db.mjs';
import { migrations } from './src/migrations.mjs';
import { attempts, pruneAttempts } from './src/attempts.mjs';
import { createApiClient } from './public/api-client.js';
import { indiaDate } from './public/agreement-terms.js';
import { inHindi } from './public/translate.js';
import { call, care, connect, join, professional, signInAdmin } from './scripts/test-app.mjs';

const admin = await signInAdmin();
const today = indiaDate();
const board = async cookie => call('dashboard', undefined, cookie);

test('a subscription sent again is saved once, and a lookalike is asked about', async () => {
  const [family, other] = [await join('Repeat Family', 'family'), await join('Other Repeat', 'family')];
  const saved = async () => (await board(family)).requirements.length;
  const attempt = randomUUID();
  for (let tries = 0; tries < 3; tries++) await call('requirements', {...care, attempt}, family);
  assert.equal(await saved(), 1);
  // The same number for something else says what happened instead of pretending to save it.
  assert.match((await call('requirements', {...care, locality:'Aundh', attempt}, family, 409)).error, /What you sent first was saved/);
  await call('requirements', {...care, attempt}, other); // Numbers belong to one account.
  await call('requirements', {...care, attempt:'short'}, family, 400);

  // Another tab or device has a new number, so the content decides.
  const twin = {...care, locality:' baner ', attempt:randomUUID()};
  assert.equal((await call('requirements', twin, family, 409)).code, 'repeat');
  assert.equal(await saved(), 1);
  await call('requirements', {...care, days:['wed']}, family);
  await call('requirements', {...twin, again:true}, family);
  await call('requirements', {...twin, again:true}, family);
  assert.equal(await saved(), 3);

  // Once the first is cancelled there is nothing to repeat.
  for (const {id} of (await board(family)).requirements) await call('requirements/cancel', {id}, family);
  await call('requirements', care, family);
  await call('account/export', undefined, family);
});

test('a refused attempt can be sent again with the same number', async () => {
  const family = await join('Corrected Family', 'family');
  const attempt = randomUUID();
  await call('requirements', {...care, schedule:'', attempt}, family, 400);
  await call('requirements', {...care, attempt}, family);
  assert.equal((await board(family)).requirements.length, 1);
});

test('cash is recorded once, by the family and by the team, and each receipt is for a real payment', async () => {
  const family = await join('Cash Family', 'family');
  const cook = await professional(admin, 'Cash Cook');
  const {enquiry} = await connect(admin, family, cook);
  await call('admin/agreements/offer', {enquiry, title:'Dinners', price:'9000', period:'month', includes:'', starts_on:today}, admin);
  const read = async () => (await board(family)).agreements[0];
  let item = await read();
  await call('agreements/answer', {id:item.id, revision:item.revision, answer:'accept'}, family);
  const cash = (changes = {}) => ({agreement:item.id, method:'cash', amount:'500', paid_on:today, reference:'', attempt:randomUUID(), ...changes});
  const count = async status => (await read()).payments.filter(entry => entry.status === status).length;

  const told = cash();
  await call('payments/tell', told, family);
  await call('payments/tell', told, family);
  assert.equal((await call('payments/tell', cash(), family, 409)).code, 'repeat');
  assert.equal(await count('reported'), 1);

  // The team recorded the same money the family told us about, then sees the family's message.
  assert.equal((await call('admin/payments/record', cash(), admin, 409)).code, 'repeat');
  const recorded = cash({again:true});
  await call('admin/payments/record', recorded, admin);
  await call('admin/payments/record', recorded, admin);
  assert.equal(await count('recorded'), 1);
  const {id} = (await read()).payments.find(entry => entry.status === 'reported');
  assert.equal((await call('admin/payments/confirm', {id}, admin, 409)).code, 'repeat');
  await call('admin/payments/confirm', {id, again:true}, admin);
  assert.equal(await count('recorded'), 2);

  // Other amounts, other days and cancelled entries are not lookalikes. A lost UPI answer is simply repeated.
  await call('admin/payments/record', cash({amount:'501'}), admin);
  const upi = cash({method:'upi', reference:'LOST1', amount:'700'});
  await call('admin/payments/record', upi, admin);
  await call('admin/payments/record', upi, admin);
  await call('admin/payments/record', {...upi, attempt:randomUUID()}, admin, 409);
  const refund = cash({kind:'refund', amount:'100', refund_for:'visits'});
  await call('admin/payments/record', refund, admin);
  await call('admin/payments/record', refund, admin);
  assert.match((await call('admin/payments/record', cash({kind:'refund', amount:'100', refund_for:'visits'}), admin, 409)).error, /refund/);
  item = await read();
  assert.equal(item.totals.paid, (500 + 500 + 501 + 700 - 100) * 100);
  const numbers = item.payments.map(entry => entry.receipt_number).filter(Boolean);
  assert.equal(new Set(numbers).size, 5);
  const wrong = item.payments.find(entry => entry.amount_paise === 50100);
  await call('admin/payments/void', {id:wrong.id, reason:'Typed wrongly'}, admin);
  await call('admin/payments/record', cash({amount:'501'}), admin);

  const pay = {professional:cook.id, month:today.slice(0, 7), amount:'300', method:'cash', paid_on:today, reference:'', attempt:randomUUID()};
  await call('admin/payouts/record', pay, admin);
  await call('admin/payouts/record', pay, admin);
  assert.equal((await call('admin/payouts/record', {...pay, attempt:randomUUID()}, admin, 409)).code, 'repeat');
  assert.equal((await call('statements/mine', {month:today.slice(0, 7)}, cook.cookie)).statement.paid, 30000);
});

test('numbers are forgotten after a week, and with a rolled back save', () => {
  const db = openDatabase(':memory:');
  let time = Date.parse('2027-01-05T06:30:00Z');
  db.run("INSERT INTO users(id,email,name,password,role) VALUES (1,'f@x','F','','family')");
  const sent = attempts({ ...db, now:() => time });
  const [user, body] = [{ id:1 }, { attempt:randomUUID(), amount:'5' }];
  assert.throws(() => db.transaction(() => { sent.keep(user, 'payment', body); throw new Error('later step failed'); }));
  assert.equal(sent.done(user, 'payment', body), false);
  sent.keep(user, 'payment', body);
  assert.equal(sent.done(user, 'payment', { amount:'5', attempt:body.attempt, again:true }), true);
  assert.equal(sent.done(user, 'payout', body), false);
  time += 6 * 86_400_000; pruneAttempts(db, time);
  assert.equal(sent.done(user, 'payment', body), true);
  time += 2 * 86_400_000; pruneAttempts(db, time);
  assert.equal(sent.done(user, 'payment', body), false);
});

test('a dropped connection is explained in plain words, in both languages', async () => {
  const failing = error => createApiClient({ fetchImpl:async () => { throw error; } });
  await assert.rejects(failing(new TypeError('Failed to fetch'))('dashboard'), { status:0, code:'offline', message:/couldn’t reach GharSahyogi/ });
  await assert.rejects(failing(new DOMException('Stopped', 'AbortError'))('dashboard'), { name:'AbortError' });
  for (const text of ['We couldn’t reach GharSahyogi. Check your connection and try again.', 'We didn’t get an answer, so we can’t tell if this was saved. Try again: it won’t be saved twice.',
    'You already asked for this, and we’re arranging it. Do you want a second one?', 'A cash payment of this amount is already here. Is this a second one?', 'This was cancelled after you sent it, so it was not recorded again. To record it again, refresh the page first.', 'Entered', 'Entered by', 'You', 'Our team', 'Waiting to be checked', 'Amount', 'Date paid', 'Receipt', 'Yes, add a second one']) assert.doesNotMatch(inHindi(text).replace('GharSahyogi', ''), /[A-Za-z]{2}/, text);
});

// One family, one agreement and two administrators, with a clock that can cross midnight.
function office(file = ':memory:', at = '2027-01-05T06:30:00Z') {
  const db = openDatabase(file);
  let time = Date.parse(at);
  const deps = { ...db, now:() => time };
  deps.settings = settingsStore(deps, deps.now);
  const add = () => {
    for (const [id, role, name] of [[1, 'admin', 'Asha Admin'], [2, 'family', 'Meera'], [3, 'professional', 'Cook'], [4, 'admin', 'Ravi Admin']]) db.run('INSERT INTO users(id,email,name,password,role) VALUES (?,?,?,?,?)', id, id + '@x', name, '', role);
    db.run("INSERT INTO professionals(user_id,category,locality,experience,skills,availability,charges,consent_at,visible,approved) VALUES (3,'Cooking','Baner',1,'','',1,'x',1,1)");
    db.run("INSERT INTO requirements(id,family_id,category,locality,schedule,budget,details,status) VALUES (1,2,'Cooking','Baner','',1,'','connected')");
    db.run("INSERT INTO enquiries(id,requirement_id,professional_id,status) VALUES (1,1,3,'connected')");
    db.run("INSERT INTO agreements(id,enquiry_id,family_id,professional_id,category,title,includes,price_paise,period,starts_on,status,revision,created_by,created_at) VALUES (1,1,2,3,'Cooking','Dinners','',900000,'month','2027-01-01','active',1,1,1)");
  };
  if (!db.get('SELECT 1 FROM users')) add();
  const routes = { ...agreementRoutes(deps), ...bookRoutes(deps) };
  const people = { admin:{ id:1, role:'admin' }, second:{ id:4, role:'admin' }, family:{ id:2, role:'family' } };
  const cash = (changes = {}) => ({ agreement:1, method:'cash', amount:'500', paid_on:indiaDate(time), reference:'', attempt:randomUUID(), ...changes });
  const send = (body, who = 'admin', route = 'admin/payments/record') => routes['POST /api/' + route]({ user:people[who], body });
  const count = sql => db.get(sql).n;
  // Everything that has to agree: money, receipts, history and what the family was told.
  const books = () => [count("SELECT coalesce(sum(amount_paise),0)/100 AS n FROM payments WHERE status='recorded'"), count('SELECT count(DISTINCT receipt_number) AS n FROM payments WHERE receipt_number IS NOT NULL'),
    count("SELECT count(*) AS n FROM audit WHERE action='payment_recorded'"), count("SELECT count(*) AS n FROM notifications WHERE kind='payment_recorded'")];
  return { db, cash, send, books, pass:minutes => { time += minutes * 60_000; }, now:() => time };
}
const repeat = { status:409, code:'repeat' };

test('a payment cannot be sent without its number', () => {
  const { send, cash, books } = office();
  for (const attempt of [undefined, '', 'short', 5]) {
    assert.throws(() => send(cash({ attempt })), { status:400 });
    assert.throws(() => send(cash({ attempt }), 'family', 'payments/tell'), { status:400 });
    assert.throws(() => send(cash({ attempt, professional:3, month:'2027-01' }), 'admin', 'admin/payouts/record'), { status:400 });
  }
  assert.deepEqual(books(), [0, 0, 0, 0]);
});

test('two administrators recording the same payment make one, and the second sees the first', () => {
  const { send, cash, books } = office();
  send(cash());
  assert.throws(() => send(cash(), 'second'), error => {
    assert.equal(error.code, 'repeat');
    assert.deepEqual(error.like, { amount_paise:50000, paid_on:'2027-01-05', entered_at:Date.parse('2027-01-05T06:30:00Z'), receipt_number:'GS/26-27/0001', status:'recorded', by:'Asha Admin', by_family:false });
    const shown = earlierPayment(error.like).replace(/<[^>]+>/g, ' ');
    for (const text of ['₹500', '5 Jan 2027', '12:00', 'Asha Admin', 'GS/26-27/0001']) assert.ok(shown.includes(text), text);
    return true;
  });
  send(cash({ method:'upi', reference:'U1' }));
  assert.throws(() => send(cash({ method:'upi', reference:'U1' }), 'second'), { status:409, message:/reference is already recorded/ });
  assert.deepEqual(books(), [1000, 2, 2, 2]);
  // A family is not told who on the team it was.
  assert.throws(() => send(cash(), 'family', 'payments/tell'), error => error.like.by === null && error.like.by_family === false);
});

test('an answer lost after choosing a second one still makes exactly two', () => {
  const { send, cash, books } = office();
  send(cash());
  const second = cash();
  assert.throws(() => send(second), repeat);
  for (let tries = 0; tries < 3; tries++) send({ ...second, again:tries < 2 });
  assert.deepEqual(books(), [1000, 2, 2, 2]);
});

test('midnight does not hide a repeat, and paying the same every day is not one', () => {
  const late = office(undefined, '2027-01-05T18:29:00Z'); // 11:59 pm in India.
  const first = late.cash();
  assert.equal(first.paid_on, '2027-01-05');
  late.send(first);
  late.pass(2);
  late.send(first); // The same form.
  const refreshed = late.cash();
  assert.equal(refreshed.paid_on, '2027-01-06');
  assert.throws(() => late.send(refreshed), repeat);
  assert.throws(() => late.send(late.cash(), 'family', 'payments/tell'), repeat);
  assert.deepEqual(late.books(), [500, 1, 1, 1]);
  const pay = late.cash({ professional:3, month:'2027-01' });
  late.send(pay, 'admin', 'admin/payouts/record');

  const daily = office(undefined, '2027-01-05T13:30:00Z'); // 7 pm each evening.
  for (let evening = 0; evening < 4; evening++) { daily.send(daily.cash()); daily.pass(24 * 60); }
  // A week written down in one sitting has its own dates.
  for (const paid_on of ['2027-01-01', '2027-01-02', '2027-01-03']) daily.send(daily.cash({ paid_on, amount:'300' }));
  assert.equal(daily.books()[1], 7);

  const payouts = office(undefined, '2027-01-05T18:29:00Z');
  payouts.send(payouts.cash({ professional:3, month:'2027-01' }), 'admin', 'admin/payouts/record');
  payouts.pass(2);
  assert.throws(() => payouts.send(payouts.cash({ professional:3, month:'2027-01' }), 'second', 'admin/payouts/record'), error => error.code === 'repeat' && error.like.by === 'Asha Admin');
});

test('a cancelled payment is never said to be recorded, and a number never expires', () => {
  const { db, send, cash, books, pass } = office();
  const first = cash();
  send(first);
  send({ id:1, reason:'Mistake' }, 'admin', 'admin/payments/void');
  assert.throws(() => send(first), { status:409, message:/cancelled after you sent it/ });
  assert.deepEqual(books(), [0, 1, 1, 1]);
  const fresh = cash();
  send(fresh);
  assert.throws(() => send({ ...fresh, amount:'600' }), { status:409, message:/What you sent first was saved/ });
  const payout = cash({ professional:3, month:'2027-01' });
  send(payout, 'admin', 'admin/payouts/record');
  pass(400 * 24 * 60);
  pruneAttempts(db, Date.parse('2028-03-01'));
  send(fresh);
  send(payout, 'admin', 'admin/payouts/record');
  assert.deepEqual(books(), [500, 2, 2, 2]);
  assert.equal(db.get('SELECT count(*) AS n FROM payouts').n, 1);
  send({ id:1, reason:'Mistake' }, 'admin', 'admin/payouts/void');
  assert.throws(() => send(payout, 'admin', 'admin/payouts/record'), { status:409, message:/cancelled after you sent it/ });
});

test('after a restore, an old form repeats nothing that was in the backup and brings back what was lost', t => {
  const folder = mkdtempSync(path(tmpdir(), 'attempts-'));
  t.after(() => rmSync(folder, { recursive:true, force:true }));
  const file = path(folder, 'site.sqlite');
  const before = office(file);
  const [kept, lost] = [before.cash(), before.cash({ amount:'750' })];
  before.send(kept);
  const copy = takeSnapshot(before.db.db, file);
  before.send(lost);
  assert.deepEqual(before.books(), [1250, 2, 2, 2]);
  before.db.db.close();
  restoreSnapshot(file, copy.name, { supported:migrations.length });
  const after = office(file);
  assert.deepEqual(after.books(), [500, 1, 1, 1]);
  after.send(kept);
  assert.deepEqual(after.books(), [500, 1, 1, 1]);
  after.send(lost);
  after.send(lost);
  assert.deepEqual(after.books(), [1250, 2, 2, 2]);
  after.db.db.close();
});
