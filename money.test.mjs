import { withAttempt } from './scripts/attempt.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { coveredUntil, indiaDate, periodStart, unitsPaid, visitWorth } from './public/agreement-terms.js';
import { openDatabase } from './src/db.mjs';
import { bookRoutes, lateCount, owing, remindPayments } from './src/business/books.mjs';
import { agreementRoutes, familyAgreements } from './src/business/agreements.mjs';
import { reportRoutes } from './src/business/reports.mjs';
import { settingsStore } from './src/business/settings.mjs';
import { routineRoutes } from './src/routines.mjs';
import { pushText } from './src/push.mjs';

const day = 86_400_000;
// One team member, two families and a professional, with an agreement for ₹9,000 a month from 5 January 2027.
function world(terms = {}) {
  const db = openDatabase(':memory:');
  let time = Date.parse('2027-01-05T06:30:00Z'); // Noon in India.
  const deps = { ...db, now:() => time, audit:(actor, action, subject) => db.run('INSERT INTO audit(actor,action,subject) VALUES (?,?,?)', actor, action, subject) };
  deps.settings = settingsStore(deps, deps.now);
  const people = { admin:{ id:1, role:'admin' }, family:{ id:2, role:'family' }, cook:{ id:3, role:'professional', name:'Cook' }, other:{ id:4, role:'family' } };
  for (const { id, role } of Object.values(people)) db.run('INSERT INTO users(id,email,name,password,role,phone) VALUES (?,?,?,?,?,?)', id, id + '@x', role + id, '', role, '+9198000000' + id);
  db.run("INSERT INTO professionals(user_id,category,locality,experience,skills,availability,charges,consent_at,visible,approved) VALUES (3,'Cooking','Baner',1,'','',1,'x',1,1)");
  db.run("INSERT INTO requirements(id,family_id,category,locality,schedule,budget,details,status) VALUES (1,2,'Cooking','Baner','',1,'','connected')");
  db.run("INSERT INTO enquiries(id,requirement_id,professional_id,status) VALUES (1,1,3,'connected')");
  const agree = { price:900000, period:'month', starts:'2027-01-05', pay:700000, unit:'month', ...terms };
  db.run(`INSERT INTO agreements(id,enquiry_id,family_id,professional_id,category,title,includes,price_paise,period,notice_days,starts_on,status,revision,pay_paise,pay_unit,created_by,created_at) VALUES (1,1,2,3,'Cooking','Dinners','',?,?,7,?,'active',1,?,?,1,1)`, agree.price, agree.period, agree.starts, agree.pay, agree.unit);
  const routes = { ...bookRoutes(deps), ...agreementRoutes(deps), ...reportRoutes(deps), ...routineRoutes(deps) };
  return { ...deps, people, call:(path, who, body = {}) => routes['POST /api/' + path]({ user:people[who], body:withAttempt(path, body) }),
    pay:(amount, reference, paid_on = '2027-01-05') => routes['POST /api/admin/payments/record']({ user:people.admin, body:withAttempt('admin/payments/record', { agreement:1, amount, method:'upi', reference, paid_on }) }),
    visit:(date, status = 'completed') => { const at = Date.parse(date + 'T18:00:00+05:30'); db.run('INSERT INTO visits(enquiry_id,starts_at,ends_at,status) VALUES (1,?,?,?)', at, at + 3_600_000, status); },
    first:() => familyAgreements(db.all, 2, indiaDate(time))[0], owes:() => owing(db.all, time).map(({ balance, since, days, reported }) => [balance, since, days, reported]),
    told:kind => db.all('SELECT user_id FROM notifications WHERE kind=? ORDER BY id', kind).map(row => row.user_id), pass:days => { time += days * day; }, remind:() => remindPayments(deps, time) };
}

test('months and weeks start on the right day', () => {
  const from = (period, starts_on) => index => periodStart({ period, starts_on }, index);
  assert.deepEqual([0, 1, 2, 3].map(from('month', '2027-01-31')), ['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
  assert.deepEqual([1, 12, 13].map(from('month', '2027-12-15')), ['2028-01-15', '2028-12-15', '2029-01-15']);
  assert.deepEqual([0, 1, 9].map(from('week', '2026-12-28')), ['2026-12-28', '2027-01-04', '2027-03-01']);
  assert.deepEqual([[900, -5], [900, 0], [900, 899], [900, 900], [900, 2700]].map(([price_paise, paid]) => unitsPaid({ price_paise }, { paid })), [0, 0, 0, 1, 3]);
});

test('a price for several months is charged once and never renews', () => {
  const site = world({ price:6000000 });
  site.run('UPDATE agreements SET months=3 WHERE id=1');
  assert.deepEqual(site.owes(), [[6000000, '2027-01-05', 0, 0]]);
  site.pay('20000', 'P1');
  site.pass(40);
  assert.deepEqual(site.owes().map(([balance, since]) => [balance, since]), [[4000000, '2027-01-05']], 'the rest is still owed, and nothing is added');
  site.pay('40000', 'P2', '2027-02-14');
  assert.equal(site.first().next_due, null);
  site.pass(120);
  assert.deepEqual(site.owes(), []);
  assert.equal(coveredUntil(site.first()), '2027-04-04');
  assert.equal(coveredUntil({ period:'month', months:3, starts_on:'2027-01-31' }), '2027-04-29');
});

// The rules at /cancellation, with a month at ₹9,000 from 5 January 2027.
function refunds(options) {
  const site = world(options);
  let number = 0;
  const refund = (amount, more = {}) => site.call('admin/payments/record', 'admin', { agreement:1, kind:'refund', amount:String(amount), method:'upi', reference:'R' + ++number, paid_on:'2027-01-05', ...more });
  const sums = () => { const { charged, taken_off, received, refunded, extra, balance } = site.first().totals; return [charged, taken_off, received, refunded, extra, balance].map(value => value / 100); };
  return { ...site, refund, sums, end:date => site.run("UPDATE agreements SET status='ended',ends_on=? WHERE id=1", date) };
}

test('a family that gets money back for visits it doesn’t pay for owes nothing', () => {
  const site = refunds();
  site.pay('9000', 'P1');
  assert.throws(() => site.refund(346), /what this refund is for/);
  site.refund(346, { refund_for:'visits' });
  assert.deepEqual(site.sums(), [9000, 346, 9000, 346, 0, 0]);
  assert.deepEqual(site.owes(), [], 'nobody is asked to pay it back');
  assert.equal(site.first().next_due, '2027-02-05', 'the month still counts as settled');
  site.pass(31);
  assert.deepEqual(site.owes().map(([balance, since]) => [balance, since]), [[900000, '2027-02-05']], 'only the new month is owed');
});

test('stopping early gives the rest back and leaves nothing owing', () => {
  const site = refunds();
  site.pay('9000', 'P1');
  site.end('2027-01-15');
  site.refund(4000);
  assert.deepEqual(site.sums(), [9000, 4000, 9000, 4000, 0, 0]);
  site.pass(60);
  assert.deepEqual(site.owes(), []);
  // A package for three months works the same way.
  const pack = refunds({ price:9000000 });
  pack.run('UPDATE agreements SET months=3 WHERE id=1');
  pack.pay('90000', 'P1');
  pack.end('2027-01-20');
  pack.refund(50001);
  assert.deepEqual([pack.sums().at(-1), pack.owes()], [0, []]);
});

test('money paid ahead goes back without changing what was charged', () => {
  const site = refunds();
  site.pay('18000', 'P1');
  assert.throws(() => site.refund(9001, { refund_for:'ahead' }), /haven’t paid that much ahead/);
  site.refund(9000, { refund_for:'ahead' });
  assert.deepEqual(site.sums(), [9000, 0, 18000, 9000, 0, 0]);
  // Stopping with a month paid ahead: that month goes back first, and only the rest comes off the charge.
  const stopped = refunds();
  stopped.pay('18000', 'P1');
  stopped.end('2027-01-15');
  stopped.refund(12000);
  assert.deepEqual(stopped.sums(), [9000, 3000, 18000, 12000, 0, 0]);
  // Before the first day nothing was charged, so everything goes back.
  const early = refunds();
  early.pay('9000', 'P1');
  early.end('2027-01-04');
  early.refund(9000);
  assert.deepEqual(early.sums(), [0, 0, 9000, 9000, 0, 0]);
  // The notice can run into a month that is already paid for. The sums are the ones of the last day.
  const notice = refunds();
  notice.pay('18000', 'P1');
  notice.end('2027-02-10');
  notice.refund(12000);
  notice.pass(40);
  assert.deepEqual([notice.sums().at(-1), notice.owes()], [0, []]);
});

test('the extra we add for cancelling late can be more than they paid, and settles nothing', () => {
  const site = refunds();
  site.pay('9000', 'P1');
  assert.throws(() => site.refund(13500, { refund_for:'visits' }), /under “Extra”/);
  site.refund(13500, { refund_for:'visits', extra:'4500' });
  assert.deepEqual(site.sums(), [9000, 9000, 9000, 9000, 4500, 0]);
  assert.throws(() => site.refund(100, { extra:'101' }), /cannot be more/);
  // Someone who hasn't paid yet still gets it, and still owes the month.
  const unpaid = refunds();
  unpaid.refund(173, { extra:'173' });
  assert.deepEqual(unpaid.sums(), [9000, 0, 0, 0, 173, 9000]);
});

test('cancelling a refund entry brings the charge back, and a payment can’t go before its refund', () => {
  const site = refunds();
  site.pay('9000', 'P1');
  site.refund(4000, { refund_for:'visits' });
  const [refund, payment] = site.first().payments;
  assert.throws(() => site.call('admin/payments/void', 'admin', { id:payment.id, reason:'Wrong family' }), /Cancel the refund/);
  site.call('admin/payments/void', 'admin', { id:refund.id, reason:'Never sent' });
  assert.deepEqual(site.sums(), [9000, 0, 9000, 0, 0, 0]);
  site.call('admin/payments/void', 'admin', { id:payment.id, reason:'Wrong family' });
  assert.equal(site.sums().at(-1), 9000);
});

test('a family that hasn’t paid yet owes only the part we keep', () => {
  const site = refunds();
  const reduce = (amount, reason = 'No visit on 5 January') => site.call('admin/charges/reduce', 'admin', { agreement:1, amount:String(amount), reason });
  assert.throws(() => site.call('admin/charges/reduce', 'family', { agreement:1, amount:'100', reason:'x' }), { status:403 });
  assert.throws(() => reduce(100, ''), { status:400 });
  assert.throws(() => reduce(9001), /more than we have charged/);
  reduce(346);
  assert.deepEqual(site.sums(), [9000, 346, 0, 0, 0, 8654]);
  assert.deepEqual(site.owes(), [[865400, '2027-01-05', 0, 0]]);
  assert.deepEqual(site.told('charge_reduced'), [2]);
  site.pay('8654', 'P1');
  assert.deepEqual([site.sums().at(-1), site.first().next_due], [0, '2027-02-05'], 'paying the rest settles the month');

  // Stopping early after paying part of the month: the rest is taken off, and what is then paid ahead goes back.
  const part = refunds();
  part.pay('5000', 'P1');
  part.end('2027-01-12');
  part.call('admin/charges/reduce', 'admin', { agreement:1, amount:'6000', reason:'Stopped on 12 January' });
  assert.equal(part.sums().at(-1), -2000);
  part.refund(2000);
  assert.deepEqual([part.sums(), part.owes()], [[9000, 6000, 5000, 2000, 0, 0], []]);

  // For someone who has paid, it counts towards the next payment.
  const paid = refunds();
  paid.pay('9000', 'P1');
  paid.call('admin/charges/reduce', 'admin', { agreement:1, amount:'346', reason:'No visit' });
  paid.pass(31);
  assert.equal(paid.sums().at(-1), 8654);
});

test('an amount taken off is sent once, stays in the records and can be cancelled', () => {
  const site = refunds();
  const once = { agreement:1, amount:'500', reason:'No visit', attempt:'0123456789abcdef' };
  for (let i = 0; i < 2; i++) site.call('admin/charges/reduce', 'admin', once);
  assert.equal(site.sums().at(-1), 8500);
  const [{ id }] = site.first().reductions;
  assert.throws(() => site.call('admin/charges/restore', 'admin', { id, reason:'' }), { status:400 });
  site.call('admin/charges/restore', 'admin', { id, reason:'They came after all' });
  assert.throws(() => site.call('admin/charges/restore', 'admin', { id, reason:'Again' }), /already cancelled/);
  assert.deepEqual([site.sums().at(-1), site.first().reductions[0].void_reason], [9000, 'They came after all']);
  assert.ok(!('recorded_by' in site.first().reductions[0]), 'families are not told who on the team did it');
});

test('one visit is worth its share of the price', () => {
  assert.deepEqual([visitWorth({ price_paise:1769900, period:'month', visits:26 }), visitWorth({ price_paise:9000000, period:'month', visits:26, months:3 }), visitWorth({ price_paise:99900, period:'visit' }), visitWorth({ price_paise:1, period:'month', visits:null })], [68073, 115385, 99900, null]);
});

test('refunds recorded before the site asked what they were for count as they did', () => {
  const site = refunds();
  site.pay('18000', 'P1');
  site.run("INSERT INTO payments(agreement_id,kind,status,method,amount_paise,reference,paid_on,created_by,created_at) VALUES (1,'refund','recorded','upi',900000,'OLD','2027-01-05',1,1)");
  assert.deepEqual(site.sums(), [9000, 0, 18000, 9000, 0, 0]);
});

test('the team sees who owes, how much and since when', () => {
  const site = world();
  assert.deepEqual(site.owes(), [[900000, '2027-01-05', 0, 0]]);
  site.pay('9000', 'A1');
  assert.deepEqual(site.owes(), []);
  // Half of February paid: still owed since the day February's payment fell due.
  site.pass(35);
  site.pay('4500', 'A2', '2027-02-09');
  assert.deepEqual(site.owes(), [[450000, '2027-02-05', 4, 0]]);
  site.call('payments/tell', 'family', { agreement:1, amount:'4500', method:'upi', reference:'A3', paid_on:'2027-02-09' });
  assert.deepEqual(site.owes(), [[450000, '2027-02-05', 4, 450000]], 'said to be paid, not yet checked');
  const { families, owed } = site.call('admin/money', 'admin');
  assert.deepEqual([owed, families[0].family_name, families[0].family_phone], [450000, 'family2', '+91980000002']);
  assert.throws(() => site.call('admin/money', 'family'), { status:403 });
  assert.throws(() => site.call('admin/money', 'cook'), { status:403 });
  assert.throws(() => site.call('admin/money', 'admin', { month:'2027-13' }), { status:400 });
});

test('a price for each visit is due from the first unpaid visit', () => {
  const site = world({ price:50000, period:'visit' });
  assert.deepEqual(site.owes(), []);
  site.pass(6);
  for (const date of ['2027-01-06', '2027-01-08', '2027-01-10']) site.visit(date);
  site.visit('2027-01-09', 'cancelled');
  assert.deepEqual(site.owes(), [[150000, '2027-01-06', 5, 0]]);
  site.pay('500', 'V1', '2027-01-10');
  assert.deepEqual(site.owes(), [[100000, '2027-01-08', 3, 0]]);
  assert.equal(site.first().next_due, null);
});

test('a family that is up to date sees when the next payment falls due', () => {
  const site = world();
  assert.deepEqual([site.first().owed_since, site.first().next_due], ['2027-01-05', null]);
  site.pay('18000', 'N1');
  assert.deepEqual([site.first().owed_since, site.first().next_due], [null, '2027-03-05'], 'two months ahead');
  assert.equal(site.first().pay_paise, undefined, 'never what the professional is paid');
  site.call('admin/agreements/end', 'admin', { id:1, ends_on:'2027-02-20', reason:'Moving' });
  assert.equal(site.first().next_due, null);
});

test('reminders are off until the founder chooses, then sent once for each payment', () => {
  const site = world();
  assert.equal(site.remind(), 0);
  assert.throws(() => site.call('admin/money/remind', 'family', { agreement:1 }), { status:403 });
  site.settings.save('reminders', { due:true, three:true, seven:true }, site.people.admin);
  assert.equal(site.remind() + site.remind(), 1);
  assert.deepEqual(site.told('payment_due'), [2]);
  site.pass(4);
  assert.equal(site.remind() + site.remind(), 1);
  // Not while the team is checking a payment the family reported.
  site.call('payments/tell', 'family', { agreement:1, amount:'9000', method:'upi', reference:'R1', paid_on:'2027-01-09' });
  site.pass(4);
  assert.equal(site.remind(), 0);
  assert.equal(lateCount(site.all, site.now()), 0);
  site.call('admin/payments/void', 'admin', { id:site.get('SELECT max(id) AS id FROM payments').id, reason:'Not received' });
  assert.equal(site.remind(), 1);
  assert.deepEqual([site.told('payment_overdue'), site.told('team_payment_overdue'), lateCount(site.all, site.now())], [[2, 2], [1], 1]);
  site.pass(30);
  assert.equal(site.remind(), 0, 'nothing old is sent late');
  // Nobody is written to at night.
  const night = world();
  night.settings.save('reminders', { due:true, three:true, seven:true }, night.people.admin);
  night.pass(0.6);
  assert.equal(night.remind(), 0);
  // The messages never show an amount, or say anything about money on a locked phone.
  for (const kind of ['payment_due', 'payment_overdue', 'payout_recorded']) assert.equal(pushText(kind), 'You have a new update.');
});

test('the team hears about a late payment even with reminders off, and can send one by hand', () => {
  const site = world();
  site.pass(8);
  site.remind(); site.remind();
  assert.deepEqual([site.told('payment_overdue'), site.told('team_payment_overdue')], [[], [1]]);
  site.call('admin/money/remind', 'admin', { agreement:1 });
  assert.throws(() => site.call('admin/money/remind', 'admin', { agreement:1 }), { status:409, message:/already reminded/ });
  assert.ok(site.call('admin/money', 'admin').families[0].reminded_at);
  site.pass(1);
  site.call('admin/money/remind', 'admin', { agreement:1 });
  site.pay('9000', 'H1');
  assert.throws(() => site.call('admin/money/remind', 'admin', { agreement:1 }), { status:409, message:/nothing left/ });
});

test('a UPI link opens with the right person, amount and note', async () => {
  const site = world();
  await assert.rejects(site.call('payments/upi', 'family', { agreement:1 }), { status:409, message:/isn’t set up/ });
  site.settings.save('payments', { upi_id:'example@bank', instructions:'' }, site.people.admin);
  site.settings.save('business', { legal_name:'Example & Sons Home Services' }, site.people.admin);
  await assert.rejects(site.call('payments/upi', 'other', { agreement:1 }), { status:404 });
  await assert.rejects(site.call('payments/upi', 'cook', { agreement:1 }), { status:403 });
  site.pay('2499.50', 'U1');
  const details = await site.call('payments/upi', 'family', { agreement:1 });
  assert.equal(details.link, 'upi://pay?pa=example@bank&pn=Example%20%26%20Sons%20Home%20Services&am=6500.50&cu=INR&tn=GharSahyogi%201');
  assert.equal(new URL(details.link).searchParams.get('pn'), 'Example & Sons Home Services');
  assert.match(Buffer.from(details.qr.split(',')[1], 'base64').toString(), /^<svg [\s\S]*<\/svg>\s*$/);
  assert.equal(site.get('SELECT count(*) AS n FROM payments').n, 1, 'opening it records nothing');
  // Someone who has said they paid is not asked for it again.
  site.call('payments/tell', 'family', { agreement:1, amount:'6000', method:'upi', reference:'U3', paid_on:'2027-01-05' });
  assert.equal((await site.call('payments/upi', 'family', { agreement:1 })).amount_paise, 50050);
  site.call('payments/tell', 'family', { agreement:1, amount:'500.50', method:'upi', reference:'U4', paid_on:'2027-01-05' });
  await assert.rejects(site.call('payments/upi', 'family', { agreement:1 }), { status:409, message:/already checking/ });
  for (const { id } of site.all("SELECT id FROM payments WHERE status='reported'")) site.call('admin/payments/void', 'admin', { id, reason:'Test' });
  site.pay('6500.50', 'U2');
  await assert.rejects(site.call('payments/upi', 'family', { agreement:1 }), { status:409, message:/nothing to pay/ });
});

test('what professionals are paid is written down, checked and shown to them', () => {
  const site = world();
  site.visit('2027-01-05');
  const record = (changes = {}, who = 'admin') => site.call('admin/payouts/record', who, { professional:3, month:'2027-01', amount:'3000', method:'bank', paid_on:'2027-01-05', reference:'P1', ...changes });
  for (const who of ['family', 'cook']) assert.throws(() => record({}, who), { status:403 });
  for (const [changes, status] of [[{ month:'2027-02' }, 400], [{ month:'x' }, 400], [{ amount:'0' }, 400], [{ amount:'-5' }, 400], [{ method:'cheque' }, 400], [{ reference:'' }, 400], [{ paid_on:'2027-01-06' }, 400], [{ professional:2 }, 404]]) assert.throws(() => record(changes), { status }, JSON.stringify(changes));
  record();
  assert.throws(() => record({ reference:'p1' }), { status:409 });
  record({ method:'cash', reference:'', amount:'1500' });
  let [person] = site.call('admin/money', 'admin').professionals;
  assert.deepEqual([person.total, person.paid, person.visits, person.monthly], [700000, 450000, 1, true]);
  const mine = () => site.call('statements/mine', 'cook', { month:'2027-01' }).statement;
  assert.deepEqual([mine().total, mine().paid, mine().payouts.length], [700000, 450000, 2]);
  assert.equal(JSON.stringify(mine()).includes('900000'), false, 'never what the family pays');
  assert.deepEqual(site.told('payout_recorded'), [3, 3]);

  // A mistake is cancelled with a reason, and stays in the team's records.
  assert.throws(() => site.call('admin/payouts/void', 'admin', { id:1, reason:'' }), { status:400 });
  site.call('admin/payouts/void', 'admin', { id:1, reason:'Wrong person' });
  assert.throws(() => site.call('admin/payouts/void', 'admin', { id:1, reason:'Again' }), { status:409 });
  record();
  [person] = site.call('admin/money', 'admin').professionals;
  assert.deepEqual([person.paid, person.payouts.length, mine().payouts.length], [450000, 3, 2]);
  assert.equal(site.call('admin/reports', 'admin', { month:'2027-01' }).summary.paid_out, 450000);
  const { content } = site.call('admin/reports/export', 'admin', { report:'payouts', from:'2027-01-01', to:'2027-01-31' });
  assert.equal(content.trim().split('\r\n').length, 4);
  assert.match(content, /Wrong person/);
});

test('ending an agreement stops its regular visits, and stopping visits tells the team', () => {
  const site = world();
  const start = () => { site.call('routines/offer', 'cook', { enquiry:1, days:['mon', 'wed', 'fri'], time:'18:00', duration_minutes:60, starts_on:'2027-01-06' }); const { id } = site.get('SELECT max(id) AS id FROM routines'); site.call('routines/answer', 'family', { id, answer:'accept' }); return id; };
  const id = start();
  site.call('routines/end', 'family', { id, ends_on:'2027-01-29' });
  assert.deepEqual(site.told('visits_ending'), [1]);
  site.call('routines/offer', 'cook', { enquiry:1, days:['sun'], time:'09:00', duration_minutes:60, starts_on:'2027-01-06' });
  site.call('admin/agreements/end', 'admin', { id:1, ends_on:'2027-01-15', reason:'Moving', stopVisits:true });
  assert.deepEqual(site.all('SELECT ends_on,status FROM routines ORDER BY id').map(row => ({ ...row })), [{ ends_on:'2027-01-15', status:'active' }, { ends_on:null, status:'withdrawn' }]);
  assert.equal(site.get("SELECT max(starts_at) AS at FROM visits WHERE status='confirmed'").at, Date.parse('2027-01-15T18:00:00+05:30'));
  assert.throws(() => site.call('admin/agreements/end', 'admin', { id:1, ends_on:'2027-01-16', reason:'Again' }), { status:409 });
  // The team can also leave the visits alone.
  const kept = world();
  kept.call('routines/offer', 'cook', { enquiry:1, days:['mon'], time:'18:00', duration_minutes:60, starts_on:'2027-01-06' });
  kept.call('routines/answer', 'family', { id:1, answer:'accept' });
  kept.call('admin/agreements/end', 'admin', { id:1, ends_on:'2027-01-15', reason:'New agreement' });
  assert.equal(kept.get('SELECT ends_on FROM routines').ends_on, null);
});
