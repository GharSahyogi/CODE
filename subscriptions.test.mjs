import test from 'node:test';
import assert from 'node:assert/strict';
import { call, care, connect, join, professional, signInAdmin } from './scripts/test-app.mjs';
import { coveredUntil, agreementTotals, indiaDate, lastDayAfterNotice, neverStarted } from './public/agreement-terms.js';

const admin = await signInAdmin();
const cook = await professional(admin, 'Asha Pillai');
await call('admin/plans/save', {category:'Cooking', name:'Weeknights', price:'9000', period:'month', visits:22, visit_minutes:90, notice_days:7}, admin);
const plan = (await call('admin/plans', {}, admin)).plans[0];
const {budget, budget_unit, ...chosen} = {...care, plan:plan.id, plan_revision:plan.revision};

test('a subscription takes its price and visit length from a published plan', async () => {
  const family = await join('Plan Family', 'family');
  await call('requirements', chosen, family, 409); // Still a draft.
  await call('admin/plans/status', {id:plan.id, status:'published', revision:plan.revision}, admin);
  await call('requirements', {...chosen, start_on:'2021-01-01'}, family, 400);
  await call('requirements', {...chosen, start_on:'soon'}, family, 400);
  await call('requirements', {...chosen, budget:1, budget_unit:'hour', start_on:'2099-01-01'}, family);
  const [saved] = (await call('dashboard', undefined, family)).requirements;
  assert.deepEqual([saved.plan_name, saved.budget, saved.budget_unit, saved.duration_minutes, saved.start_on], ['Weeknights', 9000, 'month', 90, '2099-01-01']);
});

test('a plan can have one price for several months', async () => {
  const pack = {category:'Cooking', name:'Three months', price:'24000', period:'month', visits:22, visit_minutes:90, months:3, kind:'Everyday help', kind_hi:'रोज़ की मदद'};
  for (const wrong of [{months:1}, {months:13}, {period:'week'}, {period:'visit'}]) await call('admin/plans/save', {...pack, ...wrong}, admin, 400);
  await call('admin/plans/save', pack, admin);
  const saved = (await call('admin/plans', {}, admin)).plans.find(item => item.name === pack.name);
  await call('admin/plans/status', {id:saved.id, status:'published', revision:saved.revision}, admin);
  assert.deepEqual([saved.kind, saved.kind_hi], ['Everyday help', 'रोज़ की मदद']);
  const family = await join('Package Family', 'family');
  const {enquiry} = await connect(admin, family, cook, {...chosen, plan:saved.id, plan_revision:saved.revision});
  const read = async () => await call('dashboard', undefined, family);
  const [request] = (await read()).requirements;
  assert.deepEqual([request.plan_price_paise, request.plan_months], [2400000, 3]);
  const terms = {enquiry, plan:saved.id, title:pack.name, price:'24000', period:'month', months:3, includes:'', starts_on:indiaDate()};
  assert.match((await call('admin/agreements/offer', terms, admin, 400)).error, /monthly price/);
  await call('admin/agreements/offer', {...terms, monthly_price:'7999'}, admin, 400); // Less than a month of the package.
  await call('admin/agreements/offer', {...terms, monthly_price:'9000'}, admin);
  const [offered] = (await read()).agreements;
  await call('agreements/answer', {id:offered.id, revision:offered.revision, answer:'accept'}, family);
  const [active] = (await read()).agreements;
  assert.deepEqual([active.months, active.monthly_price_paise, active.totals.due, active.owed_since], [3, 900000, 2400000, indiaDate()]);
  assert.equal(active.ends_on, coveredUntil(active), 'the last day is known from the start');
});

test('a professional is never told what the family pays for a plan', async () => {
  const family = await join('Private Family', 'family');
  await connect(admin, family, cook, chosen);
  const [seen] = (await call('dashboard', undefined, cook.cookie)).enquiries;
  assert.deepEqual([seen.budget, seen.budget_unit], [null, null]);
});

test('a family cancels by itself, and the last day follows the notice', async () => {
  const [family, other] = [await join('Leaving Family', 'family'), await join('Other Family', 'family')];
  const {enquiry} = await connect(admin, family, cook, chosen);
  const today = indiaDate();
  await call('admin/agreements/offer', {enquiry, title:'Weeknights', price:'9000', period:'month', notice_days:7, includes:'', starts_on:today}, admin);
  const read = async () => (await call('dashboard', undefined, family)).agreements[0];
  const offered = await read();
  await call('agreements/cancel', {id:offered.id, revision:offered.revision}, family, 409); // Not started.
  await call('agreements/answer', {id:offered.id, revision:offered.revision, answer:'accept'}, family);
  const active = await read();
  await call('agreements/cancel', {id:active.id, revision:active.revision}, other, 404);
  await call('agreements/cancel', {id:active.id, revision:active.revision}, cook.cookie, 403);
  await call('agreements/cancel', {id:active.id, revision:offered.revision}, family, 409);

  // Regular visits stop after the last day.
  const start = new Date(Date.parse(today) + 86_400_000).toISOString().slice(0, 10);
  await call('routines/offer', {enquiry, days:['mon','tue'], time:'18:00', duration_minutes:90, starts_on:start}, cook.cookie);
  const routine = (await call('dashboard', undefined, family)).routines[0];
  await call('routines/answer', {id:routine.id, revision:routine.revision, answer:'accept'}, family);
  const lastDay = lastDayAfterNotice({notice_days:7}, today);
  const booked = async () => (await call('dashboard', undefined, family)).visits.filter(visit => visit.status === 'confirmed').map(visit => indiaDate(visit.starts_at));
  assert.ok((await booked()).some(day => day > lastDay));

  await call('agreements/cancel', {id:active.id, revision:active.revision}, family);
  const ended = await read();
  assert.deepEqual([ended.status, ended.ends_on], ['ended', lastDay]);
  assert.ok((await booked()).length);
  assert.ok((await booked()).every(day => day <= lastDay));
  await call('agreements/cancel', {id:active.id, revision:ended.revision}, family, 409);
  assert.ok((await call('notifications', undefined, admin)).notifications.some(item => item.kind === 'agreement_cancelled'));
});

test('notice counts from today, across months', () => {
  assert.equal(lastDayAfterNotice({notice_days:null}, '2026-12-26'), '2026-12-26');
  assert.equal(lastDayAfterNotice({notice_days:7}, '2026-12-26'), '2027-01-02');
});

test('a price keeps its paise from the plan to the receipt', async () => {
  for (const [name, price, exact] of [['Exact Family', '9000.50', 900050], ['Odd Family', '4999.49', 499949]]) {
    await call('admin/plans/save', {category:'Babysitter', name:'For ' + name, price, period:'month', visits:20, visit_minutes:60}, admin);
    const made = (await call('admin/plans', {}, admin)).plans.find(item => item.name === 'For ' + name);
    await call('admin/plans/status', {id:made.id, status:'published', revision:made.revision}, admin);
    const helper = await professional(admin, 'Helper for ' + name, {category:'Babysitter'});
    const family = await join(name, 'family');
    const {enquiry} = await connect(admin, family, helper, {...chosen, category:'Babysitter', plan:made.id, plan_revision:made.revision});
    assert.equal((await call('dashboard', undefined, family)).requirements[0].plan_price_paise, exact);
    assert.equal((await call('admin/queue', {queue:'requests', search:name}, admin)).items[0].plan_price_paise, exact);
    assert.equal((await call('account/export', undefined, family)).requests[0].plan.price_paise, exact);
    assert.doesNotMatch(JSON.stringify(await call('dashboard', undefined, helper.cookie)), new RegExp(`price_paise|plan_terms|${exact}`), 'the professional is not told');
    const ready = (await call('admin/agreements', {}, admin)).ready.find(item => item.id === enquiry);
    assert.equal(ready.chosen.price_paise, exact);
    await call('admin/agreements/offer', {enquiry, title:'Care', price, period:'month', includes:'', starts_on:indiaDate()}, admin);
    const [offered] = (await call('dashboard', undefined, family)).agreements;
    await call('agreements/answer', {id:offered.id, revision:offered.revision, answer:'accept'}, family);
    await call('admin/payments/record', {agreement:offered.id, method:'cash', amount:price, paid_on:indiaDate()}, admin);
    const [paid] = (await call('dashboard', undefined, family)).agreements;
    assert.deepEqual([paid.price_paise, paid.totals.balance, paid.payments[0].amount_paise], [exact, 0, exact]);
  }
});

test('a plan with a set visit length does not take another one', async () => {
  const family = await join('Length Family', 'family');
  await call('requirements', {...chosen, duration_minutes:60}, family, 400);
  await call('requirements', {...chosen, duration_minutes:90}, family);
  await call('requirements', {...chosen, again:true}, family);
  assert.deepEqual((await call('dashboard', undefined, family)).requirements.map(item => item.duration_minutes), [90, 90]);
});

test('a plan that changes while someone is choosing needs a fresh yes, and older choices keep their terms', async () => {
  const family = await join('Careful Family', 'family');
  const now = async () => (await call('catalog')).plans.find(item => item.id === plan.id);
  const seen = await now();
  await call('requirements', {...chosen, plan_revision:seen.revision}, family);
  await call('admin/plans/save', {...seen, price:'12000', name:'Weeknights plus', visits:22}, admin);
  const {plan_revision, ...unseen} = chosen;
  assert.equal((await call('requirements', unseen, family, 409)).code, 'plan_changed', 'the revision has to be sent');
  const refused = await call('requirements', {...chosen, plan_revision:seen.revision}, family, 409);
  assert.equal(refused.code, 'plan_changed');
  const fresh = await now();
  assert.equal(fresh.price_paise, 1200000);
  await call('requirements', {...chosen, plan_revision:String(fresh.revision), again:true}, family);
  const read = async () => (await call('dashboard', undefined, family)).requirements.map(item => [item.plan_name, item.plan_price_paise]);
  assert.deepEqual(await read(), [['Weeknights plus', 1200000], ['Weeknights', 900000]]);
  await call('admin/plans/status', {id:plan.id, status:'draft'}, admin);
  assert.equal((await call('requirements', {...chosen, plan_revision:fresh.revision}, family, 409)).code, 'plan_changed');
  await call('admin/plans/save', {...fresh, price:'9000', name:'Weeknights'}, admin);
  await call('admin/plans/status', {id:plan.id, status:'published', revision:fresh.revision + 1}, admin);
  chosen.plan_revision = fresh.revision + 1;
});

test('cancelling before the first day stops at once, for the family and for the team', async () => {
  const today = indiaDate();
  const later = days => new Date(Date.parse(today) + days * 86_400_000).toISOString().slice(0, 10);
  for (const who of ['family', 'admin']) {
    const helper = await professional(admin, `Early ${who} helper`);
    const family = await join(`Early ${who} home`, 'family');
    const {enquiry} = await connect(admin, family, helper, chosen);
    await call('admin/agreements/offer', {enquiry, title:'Weeknights', price:'9000', period:'month', notice_days:7, includes:'', starts_on:later(5), pay:'5000', pay_unit:'month'}, admin);
    const read = async () => (await call('dashboard', undefined, family)).agreements[0];
    let item = await read();
    await call('agreements/answer', {id:item.id, revision:item.revision, answer:'accept'}, family);
    await call('routines/offer', {enquiry, days:['mon','tue'], time:'18:00', duration_minutes:90, starts_on:later(5)}, helper.cookie);
    const routine = (await call('dashboard', undefined, family)).routines[0];
    await call('routines/answer', {id:routine.id, revision:routine.revision, answer:'accept'}, family);
    const booked = async () => (await call('dashboard', undefined, family)).visits.filter(visit => visit.status === 'confirmed').length;
    assert.ok(await booked());
    item = await read();
    if (who === 'family') await call('agreements/cancel', {id:item.id, revision:item.revision}, family);
    else await call('admin/agreements/end', {id:item.id, ends_on:today, reason:'Changed their mind'}, admin);
    const ended = await read();
    assert.deepEqual([ended.status, ended.ends_on, neverStarted(ended), ended.totals.due, ended.owed_since, ended.next_due], ['ended', today, true, 0, null, null], who);
    assert.equal(agreementTotals(ended, [], later(90)).due, 0, 'nothing becomes due later');
    assert.equal(await booked(), 0);
    assert.deepEqual((await call('dashboard', undefined, family)).routines, []);
    for (const month of [today, later(5)]) assert.equal((await call('statements/mine', {month:month.slice(0, 7)}, helper.cookie)).statement.total, 0, 'and nobody is owed pay for it');
  }
});

test('from the first day the notice applies, and the team cannot end it before it began', async () => {
  const family = await join('First Day Family', 'family');
  const {enquiry} = await connect(admin, family, await professional(admin, 'First Day Helper'), chosen);
  await call('admin/agreements/offer', {enquiry, title:'Weeknights', price:'9000', period:'month', notice_days:7, includes:'', starts_on:indiaDate()}, admin);
  const read = async () => (await call('dashboard', undefined, family)).agreements[0];
  let item = await read();
  await call('agreements/answer', {id:item.id, revision:item.revision, answer:'accept'}, family);
  item = await read();
  await call('admin/agreements/end', {id:item.id, ends_on:'2026-01-01', reason:'Mistake'}, admin, 400);
  await call('agreements/cancel', {id:item.id, revision:item.revision}, family);
  item = await read();
  assert.deepEqual([item.ends_on, neverStarted(item), item.totals.due], [lastDayAfterNotice({notice_days:7}), false, 900000]);
});

test('ending an agreement also cancels visits that a stand-in took over, and tells them', async () => {
  const today = indiaDate();
  const later = days => new Date(Date.parse(today) + days * 86_400_000).toISOString().slice(0, 10);
  for (const early of [true, false]) {
    const tag = early ? 'Before' : 'After';
    const [helper, first, second] = [await professional(admin, `${tag} helper`), await professional(admin, `${tag} standin`), await professional(admin, `${tag} second`)];
    const family = await join(`${tag} household`, 'family');
    const everyDay = {days:['mon','tue','wed','thu','fri','sat','sun']};
    const {enquiry} = await connect(admin, family, helper, {...chosen, ...everyDay});
    await call('admin/agreements/offer', {enquiry, title:'Weeknights', price:'9000', period:'month', notice_days:7, includes:'', starts_on:early ? later(3) : today}, admin);
    const read = async () => (await call('dashboard', undefined, family)).agreements[0];
    let item = await read();
    await call('agreements/answer', {id:item.id, revision:item.revision, answer:'accept'}, family);
    await call('routines/offer', {enquiry, ...everyDay, time:'18:00', duration_minutes:90, starts_on:later(3)}, helper.cookie);
    const routine = (await call('dashboard', undefined, family)).routines[0];
    await call('routines/answer', {id:routine.id, revision:routine.revision, answer:'accept'}, family);
    const visits = async cookie => (await call('dashboard', undefined, cookie)).visits.filter(visit => visit.status === 'confirmed').map(visit => ({...visit, date:indiaDate(visit.starts_at)}));
    const visitOn = async date => (await visits(family)).find(visit => visit.date === date).id;
    const propose = async (visit, person) => {
      await call('replacements/request', {id:visit}, family);
      const {id} = (await call('dashboard', undefined, admin)).replacements.find(entry => entry.visit_id === visit);
      await call('replacements/propose', {id, professional:person.id}, admin);
      return id;
    };
    const handOver = async (visit, person) => {
      const id = await propose(visit, person);
      await call('replacements/respond', {id, decision:'accept'}, person.cookie);
      await call('replacements/confirm', {id}, family);
    };
    const [soon, far, twice, asked] = [later(4), later(12), later(13), later(14)];
    await handOver(await visitOn(soon), first);
    await handOver(await visitOn(far), first);
    await handOver(await visitOn(twice), first);
    await handOver(await visitOn(twice), second); // The stand-in could not come either.
    await propose(await visitOn(asked), second);
    assert.deepEqual([(await visits(first.cookie)).map(visit => visit.date), (await visits(second.cookie)).map(visit => visit.date)], [[soon, far], [twice]]);

    item = await read();
    await call('agreements/cancel', {id:item.id, revision:item.revision}, family);
    // With seven days' notice the visit in four days still happens. Before the first day nothing does.
    assert.deepEqual((await visits(first.cookie)).map(visit => visit.date), early ? [] : [soon], tag);
    assert.deepEqual(await visits(second.cookie), []);
    assert.ok((await visits(family)).every(visit => !early && visit.date <= later(7)));
    assert.deepEqual((await call('dashboard', undefined, second.cookie)).replacements, []);
    const kinds = async cookie => (await call('notifications', undefined, cookie)).notifications.map(entry => entry.kind);
    assert.equal((await kinds(first.cookie)).filter(kind => kind === 'visit_cancelled').length, 1);
    assert.ok((await kinds(second.cookie)).includes('replacement_withdrawn'));
  }
});
