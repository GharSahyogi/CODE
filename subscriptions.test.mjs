import test from 'node:test';
import assert from 'node:assert/strict';
import { call, care, connect, join, professional, signInAdmin } from './scripts/test-app.mjs';
import { indiaDate, lastDayAfterNotice } from './public/agreement-terms.js';

const admin = await signInAdmin();
const cook = await professional(admin, 'Asha Pillai');
await call('admin/plans/save', {category:'Cooking', name:'Weeknights', price:'9000', period:'month', visits:22, visit_minutes:90, notice_days:7}, admin);
const plan = (await call('admin/plans', {}, admin)).plans[0];
const {budget, budget_unit, ...chosen} = {...care, plan:plan.id};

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
