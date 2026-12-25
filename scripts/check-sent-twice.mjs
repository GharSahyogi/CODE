// The connection drops after the server has saved something but before the answer arrives, and people press the button again.
import assert from 'node:assert/strict';
import { indiaDate } from '../public/agreement-terms.js';
import { start } from './harness.mjs';
const {base, errors, session, professional, publishPlan, connect, settled, section, stop} = await start();
// Loses the first answer. Later ones arrive.
async function dropAnswer(tab, path) {
  let dropped = false;
  await tab.route('**/api/v1/' + path, async route => {
    if (dropped) return route.continue();
    dropped = true;
    await route.fetch();
    await route.abort('connectionreset');
  });
}

try {
  // In Safari's engine requests go through the background worker, where a test can't drop them.
  const direct = {serviceWorkers:'block'};
  const admin = await session('admin', 'admin', 1440, direct);
  await publishPlan(admin);
  const asha = await professional(admin, 'Asha Pillai');
  const family = await session('Meera Shah', 'family', 390, direct);
  const tab = family.page;
  const wanted = async () => (await family.get('dashboard')).requirements.length;
  const form = tab.locator('form[data-api=requirements]');
  async function fill() {
    await tab.goto(base + '/plans');
    await tab.locator('[data-action=subscribe][data-plan]').first().click();
    await form.locator('[name=city]').selectOption('pune');
    await form.locator('[name=locality]').fill('Baner');
    await form.locator('[name=days][value=mon]').check({force:true});
    await form.locator('[name=periods][value=evening]').check({force:true});
    await form.locator('[name=schedule]').fill('Mondays, 6 pm');
    await form.locator('.consent input').check();
  }
  const unsure = 'We didn’t get an answer, so we can’t tell if this was saved. Try again: it won’t be saved twice.';

  await dropAnswer(tab, 'requirements');
  await fill();
  await form.locator('[type=submit]').click();
  await form.locator('.error').getByText(unsure).waitFor();
  assert.equal(await wanted(), 1, 'the first try was saved');
  await form.locator('[type=submit]').click();
  await tab.getByText('Plan confirmed.').waitFor();
  assert.equal(await wanted(), 1);

  // A new form for the same thing asks first, and a second one is still possible.
  await fill();
  await form.locator('[type=submit]').click();
  await form.locator('.error').getByText('You already asked for this').waitFor();
  await settled(tab, 'twice-subscription');
  assert.equal(await wanted(), 1);
  await form.getByRole('button', {name:'Yes, add a second one'}).click();
  await tab.getByText('Plan confirmed.').waitFor();
  assert.equal(await wanted(), 2);
  for (const {id} of (await family.get('dashboard')).requirements) await family.post('requirements/cancel', {id});

  // Cash, told by the family and recorded by the team.
  const {enquiry} = await connect(admin, family, asha);
  await admin.post('admin/agreements/offer', {enquiry, title:'Dinners', price:'9000', period:'month', includes:'', starts_on:indiaDate()});
  const agreement = async () => (await family.get('dashboard')).agreements[0];
  const {id, revision} = await agreement();
  await family.post('agreements/answer', {id, revision, answer:'accept'});
  await tab.goto(base + '/help');
  await tab.goto(base + '/#dashboard');
  await tab.getByText('Tell us you’ve paid').click();
  const tell = tab.locator('form[data-api="payments/tell"]');
  await dropAnswer(tab, 'payments/tell');
  await tell.locator('[name=amount]').fill('500');
  await tell.locator('[name=method]').selectOption('cash');
  await tell.locator('[type=submit]').click();
  await tell.locator('.error').getByText(unsure).waitFor();
  await tell.locator('[type=submit]').click();
  await tab.getByText('Thank you. We’ll check and confirm it here.').waitFor();
  assert.equal((await agreement()).payments.length, 1);

  await admin.page.goto(base + '/#dashboard');
  const area = await section(admin, 'Agreements');
  const record = area.locator('form[data-api="admin/payments/record"]').first();
  await area.getByText('Record a payment').click();
  await record.locator('[name=amount]').fill('500');
  await record.locator('[name=method]').selectOption('cash');
  await record.locator('[type=submit]').click();
  await record.locator('.error').getByText('already here. Is this a second one?').waitFor();
  for (const text of ['₹500', 'Meera Shah', 'Waiting to be checked']) await record.locator('.earlier-payment').getByText(text).waitFor();
  await settled(admin.page, 'twice-cash');
  await dropAnswer(admin.page, 'admin/payments/record');
  await record.getByRole('button', {name:'Yes, add a second one'}).click();
  await record.locator('.error').getByText(unsure).waitFor();
  assert.equal((await agreement()).payments.length, 2);
  await record.locator('[type=submit]').click();
  await admin.page.getByText('Payment recorded.').waitFor();
  assert.equal((await agreement()).payments.length, 2);
  await area.getByRole('button', {name:'Confirm', exact:true}).click();
  await area.getByText('A cash payment of this amount is already here.').waitFor();
  await area.locator('.earlier-payment').getByText(/^GS\//).waitFor();
  assert.equal((await agreement()).payments.filter(item => item.receipt_number).length, 1);
  assert.deepEqual(errors, []);
  console.log('Dropped answers and second copies passed');
} finally { await stop(); }
