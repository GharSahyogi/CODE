import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';
import { agreementTotals, indiaDate, periodsStarted } from './public/agreement-terms.js';
process.env.PAYMENT_PROVIDER = 'test'; // Read when the server starts. Off on the live site.
const { call, connect, join, professional, request, signInAdmin } = await import('./scripts/test-app.mjs');
const { paymentProvider } = await import('./src/business/online-payments.mjs');

const admin = await signInAdmin();
const today = indiaDate();
const shift = days => indiaDate(Date.now() + days * 86_400_000);
const mine = async cookie => (await call('dashboard', undefined, cookie)).agreements;

test('periods are counted from the start date in India', () => {
  const months = (starts_on, day, ends_on = null) => periodsStarted({period:'month', starts_on, ends_on}, day);
  assert.equal(months('2027-01-15', '2027-01-14'), 0);
  assert.equal(months('2027-01-15', '2027-01-15'), 1);
  assert.equal(months('2027-01-15', '2027-02-14'), 1);
  assert.equal(months('2027-01-15', '2027-02-15'), 2);
  assert.equal(months('2027-01-31', '2027-02-27'), 1);
  assert.equal(months('2027-01-31', '2027-02-28'), 2, 'a month without a 31st renews on its last day');
  assert.equal(months('2027-01-31', '2027-03-30'), 2);
  assert.equal(months('2026-12-10', '2028-01-10'), 14);
  assert.equal(months('2027-01-15', '2027-06-01', '2027-03-20'), 3, 'nothing is charged after the last day');
  const weeks = day => periodsStarted({period:'week', starts_on:'2027-01-01'}, day);
  assert.deepEqual([weeks('2027-01-01'), weeks('2027-01-07'), weeks('2027-01-08')], [1, 1, 2]);
  assert.equal(indiaDate(Date.parse('2026-12-31T18:30:00Z')), '2027-01-01');
  const totals = agreementTotals({status:'active', period:'visit', price_paise:50000, completed_visits:3}, [
    {kind:'payment', status:'recorded', amount_paise:120000}, {kind:'refund', status:'recorded', amount_paise:20000},
    {kind:'payment', status:'reported', amount_paise:999}, {kind:'payment', status:'void', amount_paise:999}]);
  assert.deepEqual([totals.count, totals.due, totals.paid, totals.balance], [3, 150000, 100000, 50000]);
  assert.equal(agreementTotals({status:'offered', period:'month', starts_on:'2020-01-01', price_paise:1}, []).due, 0);
});

const family = await join('Paying Family', 'family');
const stranger = await join('Other Family', 'family');
const cook = await professional(admin, 'Agreed Cook');
const pair = await connect(admin, family, cook);
const offer = {enquiry:pair.enquiry, title:'Weekday dinners', price:'9000', period:'month', starts_on:today, visits:20, includes:'Dinner', pay:'350', pay_unit:'visit'};

test('an agreement starts only when the family accepts it', async () => {
  for (const [path, body] of [['admin/agreements', {}], ['admin/agreements/offer', offer], ['admin/agreements/end', {id:1}], ['admin/agreements/withdraw', {id:1}],
    ['admin/payments/record', {}], ['admin/payments/confirm', {id:1}], ['admin/payments/void', {id:1}]]) await call(path, body, family, 403);
  assert.deepEqual((await call('admin/agreements', {}, admin)).ready.map(item => item.id), [pair.enquiry]);
  await call('admin/agreements/offer', {...offer, enquiry:999}, admin, 404);
  await call('admin/agreements/offer', {...offer, starts_on:'2027-02-30'}, admin, 400);
  await call('admin/agreements/offer', {...offer, pay_unit:'year'}, admin, 400);
  await call('admin/agreements/offer', offer, admin);
  await call('admin/agreements/offer', offer, admin, 409);
  const [item] = await mine(family);
  assert.equal(item.status, 'offered');
  assert.equal(item.totals.due, 0);
  assert.ok(!('pay_paise' in item), 'the family is not shown what the professional is paid');
  assert.deepEqual(await mine(cook.cookie), [], 'the professional sees it once it is accepted');
  await call('admin/payments/record', {agreement:item.id, method:'cash', amount:'1', paid_on:today}, admin, 409);
  await call('agreements/answer', {id:item.id, revision:1, answer:'accept'}, stranger, 404);
  await call('agreements/answer', {id:item.id, revision:7, answer:'accept'}, family, 409);

  // Published terms must be accepted first.
  await call('admin/policies/save', {kind:'terms', revision:0, body:'These are the terms that everyone agrees to follow.'}, admin);
  await call('admin/policies/publish', {kind:'terms', revision:1, approved:true}, admin);
  assert.match((await call('agreements/answer', {id:item.id, revision:1, answer:'accept'}, family, 409)).error, /accept our terms/);
  const [{id:terms}] = (await call('dashboard', undefined, family)).policies;
  await call('policies/accept', {ids:String(terms)}, family);
  await call('agreements/answer', {id:item.id, revision:1, answer:'accept'}, family);
  await call('agreements/answer', {id:item.id, revision:1, answer:'decline'}, family, 409);
  assert.equal((await mine(family))[0].totals.due, 900000);

  const [work] = await mine(cook.cookie);
  assert.equal(work.pay_paise, 35000);
  assert.ok(!('price_paise' in work), 'the professional is not shown what the family pays');
});

test('payments are recorded once, corrected openly and numbered in order', async () => {
  const [{id}] = await mine(family);
  await call('admin/settings/save', {key:'business', legal_name:'Test Services', address:'1 Test Road'}, admin);
  const upi = {agreement:id, method:'upi', amount:'5,000.50', reference:'UPI123', paid_on:today};
  await call('admin/payments/record', {...upi, reference:''}, admin, 400);
  await call('admin/payments/record', {...upi, paid_on:shift(2)}, admin, 400);
  await call('admin/payments/record', {...upi, amount:'0'}, admin, 400);
  await call('admin/payments/record', upi, admin);
  await call('admin/payments/record', {...upi, reference:'upi123'}, admin, 409);
  await call('payments/tell', {...upi, reference:'UPI456', amount:'100'}, stranger, 404);
  await call('payments/tell', {...upi, reference:'UPI456', amount:'100'}, family);
  let [item] = await mine(family);
  assert.equal(item.totals.paid, 500050, 'a reported payment does not count yet');
  const reported = item.payments.find(entry => entry.status === 'reported');
  await call('payments/receipt', {id:reported.id}, family, 404);
  await call('admin/payments/confirm', {id:reported.id}, admin);
  await call('admin/payments/confirm', {id:reported.id}, admin, 409);
  [item] = await mine(family);
  assert.equal(item.totals.balance, 900000 - 510050);

  await call('admin/payments/record', {agreement:id, kind:'refund', method:'upi', amount:'6000', refund_for:'visits', reference:'R1', paid_on:today}, admin, 409);
  await call('admin/payments/record', {agreement:id, kind:'refund', method:'upi', amount:'100', reference:'R1', paid_on:today}, admin, 400); // What for?
  await call('admin/payments/record', {agreement:id, kind:'refund', method:'upi', amount:'100', refund_for:'visits', reference:'R1', paid_on:today}, admin);
  [item] = await mine(family);
  const year = today.slice(5) >= '04-01' ? Number(today.slice(2, 4)) : Number(today.slice(2, 4)) - 1;
  assert.deepEqual(item.payments.map(entry => entry.receipt_number), [`GSR/${year}-${year + 1}/0001`, `GS/${year}-${year + 1}/0002`, `GS/${year}-${year + 1}/0001`]);

  const first = item.payments.at(-1);
  await call('payments/receipt', {id:first.id}, stranger, 404);
  await call('payments/receipt', {id:first.id}, undefined, 401);
  await call('admin/settings/save', {key:'business', legal_name:'Renamed'}, admin);
  const {receipt} = await call('payments/receipt', {id:first.id}, family);
  assert.equal(receipt.business.legal_name, 'Test Services', 'a receipt keeps the details of the day it was issued');
  assert.equal(receipt.issued_to, 'Paying Family');

  await call('admin/payments/void', {id:first.id, reason:''}, admin, 400);
  await call('admin/payments/void', {id:first.id, reason:'Entered against the wrong family'}, admin);
  await call('admin/payments/void', {id:first.id, reason:'Again'}, admin, 409);
  [item] = await mine(family);
  assert.equal(item.totals.paid, 0);
  assert.equal(item.payments.at(-1).void_reason, 'Entered against the wrong family');
  await call('admin/payments/record', upi, admin); // The reference is free again, and the number is not reused.
  assert.equal((await mine(family))[0].payments[0].receipt_number, `GS/${year}-${year + 1}/0003`);
});

test('online payment counts only when the provider says so, and only once', async () => {
  assert.throws(() => paymentProvider({PAYMENT_PROVIDER:'test', COOKIE_SECURE:'1'}), /live site/);
  assert.throws(() => paymentProvider({PAYMENT_PROVIDER:'nobody'}), /Unknown/);
  assert.equal(paymentProvider({}), null);
  const [{id, totals}] = await mine(family);
  const {order} = await call('payments/online', {agreement:id, amount:'250'}, family);
  await call('payments/online', {agreement:id, amount:'250'}, stranger, 404);
  assert.equal((await mine(family))[0].totals.paid, totals.paid, 'starting a payment changes nothing');
  const send = (event, signature) => {
    const body = JSON.stringify(event);
    return request('/api/payments/webhook', {method:'POST', body, headers:{'x-signature':signature ?? createHmac('sha256', 'local-test-secret').update(body).digest('hex')}});
  };
  const event = {type:'paid', id:'evt_1', order, amount:25000};
  assert.equal((await send(event, 'f'.repeat(64))).status, 401);
  assert.equal((await send({...event, amount:1})).status, 409);
  assert.equal((await send({...event, id:'evt_x', order:'missing'})).status, 404);
  for (let i = 0; i < 2; i++) assert.equal((await send(event)).status, 200);
  assert.equal((await send({...event, id:'evt_2'})).status, 200); // The same order paid twice is still one payment.
  assert.equal((await mine(family))[0].totals.paid, totals.paid + 25000);
});

test('ending an agreement and closing an account stop charges but keep the records', async () => {
  const [{id}] = await mine(family);
  await call('admin/agreements/end', {id, ends_on:shift(-1), reason:'Moving away'}, admin, 400);
  await call('admin/agreements/end', {id, ends_on:today, reason:'Moving away'}, admin);
  assert.equal((await mine(family))[0].status, 'ended');
  await call('admin/agreements/offer', offer, admin);
  const [next] = await mine(family);
  await call('admin/agreements/withdraw', {id:next.id}, admin);
  await call('agreements/answer', {id:next.id, revision:1, answer:'accept'}, family, 409);
  await call('admin/agreements/offer', offer, admin);
  await call('agreements/answer', {id:next.id + 1, revision:1, answer:'accept'}, family);
  await call('account/delete', {password:'Local-pilot-password-123', confirm:'DELETE'}, family);
  const {items} = await call('admin/agreements', {filter:'closed'}, admin);
  assert.equal(items.find(item => item.id === next.id + 1).status, 'ended');
  const receipt = items.find(item => item.id === id).payments.find(entry => entry.receipt_number);
  assert.equal((await call('payments/receipt', {id:receipt.id}, admin)).receipt.issued_to, 'Paying Family');
});
