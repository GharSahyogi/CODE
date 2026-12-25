// What people see when a plan, a start date or the open areas change, and when a subscription is cancelled before it starts.
import assert from 'node:assert/strict';
import { indiaDate } from '../public/agreement-terms.js';
import { start } from './harness.mjs';
const {base, errors, session, professional, publishPlan, settled, section, stop} = await start();
const later = days => indiaDate(Date.now() + days * 86_400_000);

try {
  const admin = await session('admin', 'admin');
  const plan = await publishPlan(admin, {price:'9000.50', visit_minutes:60});
  const asha = await professional(admin, 'Asha Pillai');
  await asha.post('profile/openings', {enabled:true});
  const family = await session('Meera Shah', 'family', 390);
  const tab = family.page;

  // Open times start from the day the family wants to start.
  await tab.goto(base + '/help');
  await tab.goto(base + '/#dashboard');
  await tab.locator('.family-nav [data-action=directory]').click();
  await tab.locator('[data-action="choose-professional"]').click();
  await tab.locator('.open-time').nth(1).click();
  const form = tab.locator('form[data-api=requirements]');
  const from = later(6);
  await form.locator('[name=start_on]').fill(from);
  await form.locator('[name=start_on]').dispatchEvent('change');
  await tab.waitForFunction(day => [...document.querySelectorAll('[name=start]')].every(input => !input.value || input.value.slice(0, 10) >= day), from);
  assert.equal(await form.locator('[name=start]:checked').inputValue(), '', 'a time that is too early is let go');
  await form.locator('[name=start_on]').fill(later(60));
  await form.locator('[name=start_on]').dispatchEvent('change');
  await form.getByText('No open times from your start date in the next two weeks.').waitFor();
  await form.locator('[name=start_on]').fill('');
  // Safari's engine calls a date invalid once after a script empties it. Clearing it by hand is fine.
  await form.locator('[name=start_on]').evaluate(input => { input.value = ''; });

  // The price goes up while the form is open: the family sees it before agreeing, and what they typed stays.
  await form.locator('[name=locality]').fill('Baner');
  await form.locator('[name=days][value=mon]').check({force:true});
  await form.locator('[name=periods][value=evening]').check({force:true});
  await form.locator('[name=schedule]').fill('Mondays, 6 pm');
  await form.locator('.consent input').check();
  const {plans:[saved]} = await admin.post('admin/plans');
  await admin.post('admin/plans/save', {...saved, price:'12000.25'});
  await form.locator('[type=submit]').click();
  await form.locator('.error').getByText('This plan changed while you were choosing.').waitFor();
  await form.locator('.plan-choice').getByText('₹12,000.25 per month').waitFor();
  assert.equal(await form.locator('[name=schedule]').inputValue(), 'Mondays, 6 pm');
  assert.equal(await form.locator('[name=plan]:checked').inputValue(), String(plan));
  await settled(tab, 'plan-changed');
  assert.equal((await family.get('dashboard')).requirements.length, 0);
  await form.locator('[type=submit]').click();
  await tab.getByText('Plan confirmed.').waitFor();
  await tab.getByText('₹12,000.25 per month').first().waitFor();

  // The team starts from what the family chose, even after another change.
  const [{id}] = (await family.get('dashboard')).requirements;
  await admin.post('admin/introduce', {id, professional:asha.id});
  const [{id:enquiry}] = (await asha.get('dashboard')).enquiries;
  await asha.post('enquiries/respond', {id:enquiry, status:'accepted'});
  await family.post('family/respond', {id:enquiry, status:'accepted'});
  await admin.post('admin/connect', {id:enquiry});
  await admin.post('admin/plans/save', {...(await admin.post('admin/plans')).plans[0], price:'15000'});
  await admin.page.goto(base + '/#dashboard');
  let area = await section(admin, 'Agreements');
  await area.getByText('Prepare an agreement').click();
  await area.getByRole('group', {name:'What the family chose'}).getByRole('button').click();
  assert.equal(await area.locator('[name=price]').inputValue(), '12000.25');
  await area.locator('[name=starts_on]').fill(later(10));
  await settled(admin.page, 'plan-agreement');
  await area.getByRole('button', {name:'Send to the family'}).click();
  await area.getByText('Waiting for an answer').waitFor();

  // Cancelling before the first day.
  let [offer] = (await family.get('dashboard')).agreements;
  await family.post('agreements/answer', {id:offer.id, revision:offer.revision, answer:'accept'});
  await admin.page.goto(base + '/help');
  await admin.page.goto(base + '/#dashboard');
  area = await section(admin, 'Agreements');
  await area.getByText('Cancel before it starts').waitFor();
  await tab.goto(base + '/help');
  await tab.goto(base + '/#dashboard');
  await tab.locator('summary').filter({hasText:'Cancel subscription'}).click();
  await tab.getByText('It hasn’t started yet, so it stops at once and you owe nothing.').waitFor();
  await settled(tab, 'plan-cancel-early');
  await tab.getByRole('button', {name:'Cancel subscription', exact:true}).click();
  await tab.getByText('Cancelled before it started').waitFor();
  [offer] = (await family.get('dashboard')).agreements;
  assert.deepEqual([offer.status, offer.totals.due], ['ended', 0]);

  // Closing the only area says what that means, and stays closed.
  await admin.post('admin/areas/open', {city:'pune', localities:'Baner'});
  area = await section(admin, 'Open areas');
  await area.getByText('Only these areas are open.').waitFor();
  assert.match(await area.locator('form[data-api="admin/areas/close"]').getAttribute('data-confirm'), /only open area/);
  await area.getByRole('button', {name:'Close', exact:true}).click();
  await area.getByText('Closed everywhere.').waitFor();
  await settled(admin.page, 'plan-areas-closed');
  await tab.goto(base + '/services/cooking');
  await tab.getByText('Not open yet. Choose a plan to join the waiting list.').waitFor();
  await area.getByRole('button', {name:'Open everywhere'}).click();
  await area.getByText('Open everywhere: families in any area can subscribe.').waitFor();
  assert.deepEqual(errors, []);
  console.log('Plan changes, start dates, early cancelling and closed areas passed');
} finally { await stop(); }
