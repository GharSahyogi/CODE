import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { openDatabase } from './src/db.mjs';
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
  const refund = cash({kind:'refund', amount:'100'});
  await call('admin/payments/record', refund, admin);
  await call('admin/payments/record', refund, admin);
  assert.match((await call('admin/payments/record', cash({kind:'refund', amount:'100'}), admin, 409)).error, /refund/);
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
    'You already asked for this, and we’re arranging it. Do you want a second one?', 'A cash payment of this amount on this date is already here. Is this a second one?', 'Yes, add a second one']) assert.doesNotMatch(inHindi(text).replace('GharSahyogi', ''), /[A-Za-z]{2}/, text);
});
