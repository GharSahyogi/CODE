// What a new visitor does before having an account: plan, change language, choose an area, read the privacy notice
// halfway through signing up, and write to the team.
import assert from 'node:assert/strict';
import { password, start } from './harness.mjs';
const {base, errors, page, session, publishPlan, settled, section, stop} = await start();

try {
  const admin = await session('admin', 'admin');
  await publishPlan(admin);
  for (const width of [360, 1440]) {
    const tab = await page(width);
    await tab.goto(base + '/');
    const box = (name, value) => tab.locator(`[form=plan-form][name=${name}][value="${value}"]`);
    const ticked = () => tab.locator('#plan-form input:checked, [form=plan-form]:checked').evaluateAll(inputs => inputs.map(input => input.value));
    await tab.waitForFunction(() => document.querySelector('#nav [data-sound]')); // The script is ready.

    // Days are said in words as they are ticked, and a missing time is asked for.
    await box('days', 'tue').check({force:true});
    await tab.locator('[data-plan-summary]').getByText('Choose at least one time of day.').waitFor();
    await box('periods', 'morning').check({force:true});
    await box('days', 'sat').check({force:true});

    // The schedule survives a change of language, there and back, and a visit to another page.
    const chosen = ['Cooking', 'tue', 'sat', 'morning'];
    assert.deepEqual(await ticked(), chosen);
    for (const language of ['hi', 'en']) {
      await tab.locator('[data-language]:visible').first().click();
      await tab.waitForFunction(value => document.documentElement.lang === value && document.querySelector('.planner[data-touched]'), language);
      assert.deepEqual(await ticked(), chosen, language);
    }
    assert.match(await tab.locator('[data-plan-summary]').textContent(), /Saturdays, in the morning/);
    await tab.goto(base + '/plans');
    await tab.goto(base + '/');
    await tab.waitForFunction(() => document.querySelector('.planner[data-touched]'));
    assert.deepEqual(await ticked(), chosen);

    // The sample dashboard answers, and works out the last day from the notice on the plan.
    await tab.locator('.segments label', {hasText:'Approve'}).click();
    await tab.getByRole('button', {name:'Accept', exact:true}).click();
    await tab.getByText('You said yes.').waitFor();
    await tab.locator('.segments label', {hasText:'Relax'}).click();
    await tab.locator('[data-cancel-on]').fill('2027-03-01');
    await tab.getByText(/Your last day would be Mon, 8 Mar,? 2027\./).waitFor();
    await settled(tab, 'first-sample');

    // Impossible PIN codes are explained and not saved.
    await tab.locator('.home-place').click();
    for (const bad of ['000000', '1234', '4110455']) {
      await tab.locator('#locality').fill(bad);
      await tab.locator('#save-location').click();
      await tab.locator('#locality-error').getByText('Enter a 6-digit PIN code').waitFor();
      assert.equal(await tab.evaluate(() => localStorage.getItem('catalogueLocality')), null, bad);
    }
    await settled(tab, 'first-area', {full:false});
    await tab.locator('#locality').fill('411 045');
    assert.ok(await tab.locator('#locality-error').isHidden());
    await tab.locator('#save-location').click();
    assert.equal(await tab.evaluate(() => localStorage.getItem('catalogueLocality')), '411045');

    // Reading the privacy notice keeps the form, and the link and the tick box are separate things to tap.
    await tab.locator('#plan-form [type=submit]').click();
    const dialog = tab.locator('#auth-dialog');
    await dialog.locator('[name=name]').fill('Isha Rao');
    await dialog.locator('[name=email]').fill(`isha${width}@example.test`);
    await dialog.locator('[data-auth-mode=""]').click();
    assert.equal(await dialog.locator('[name=email]').inputValue(), `isha${width}@example.test`);
    await dialog.locator('[data-auth-mode="family"]').click();
    assert.equal(await dialog.locator('[name=name]').inputValue(), 'Isha Rao');
    await dialog.locator('[name=password]').fill(password);
    const link = dialog.locator('.consent-links a');
    assert.equal(await dialog.locator('label a').count(), 0);
    assert.ok((await link.boundingBox()).height >= 44);
    const [read] = await Promise.all([tab.context().waitForEvent('page'), link.click()]);
    await read.getByRole('heading', {name:'Privacy information'}).waitFor();
    await settled(read, 'first-privacy');
    await read.close();
    assert.equal(await dialog.locator('[name=consent]').isChecked(), false, 'opening the notice is not agreeing');
    assert.equal(await dialog.locator('[name=password]').inputValue(), password);
    await dialog.locator('label.consent span').click();
    await settled(tab, 'first-sign-up', {full:false});
    await dialog.locator('form [type=submit]').click();
    const wanted = tab.locator('form[data-api=requirements]');
    await wanted.waitFor();
    assert.deepEqual(await wanted.locator('[data-multi]:checked').evaluateAll(inputs => inputs.map(input => input.value)), chosen.slice(1));
    assert.equal(await wanted.locator('[name=locality]').inputValue(), '411045');

    // Someone without an account can write to the team.
    const guest = await page(width);
    await guest.goto(base + '/terms');
    await settled(guest, 'first-terms');
    await guest.goto(base + '/help');
    await settled(guest, 'first-help');
    const form = guest.locator('form[data-api="contact/send"]');
    await form.locator('[name=name]').fill(`Guest ${width}`);
    await form.locator('[name=contact]').fill('12345');
    await form.locator('[name=message]').fill('Do you cover Kothrud?');
    await form.locator('[type=submit]').click();
    await form.locator('.error').getByText('Enter a mobile number').waitFor();
    await form.locator('[name=contact]').fill('guest@example.test');
    await form.locator('[type=submit]').click();
    await guest.getByText('Thank you. We’ve got your message.').waitFor();
    assert.equal(new URL(guest.url()).pathname, '/help');
  }

  // One answer is open at a time. Sounds are on until someone turns them off, and that is remembered.
  const curious = await page(1440);
  await curious.goto(base + '/help');
  await curious.getByText('How do I cancel?').click();
  await curious.getByText('Who sees my address?').click();
  assert.equal(await curious.locator('.questions details[open]').count(), 1);
  await curious.locator('[data-sound]').click();
  await curious.reload();
  assert.equal(await curious.locator('[data-sound]').getAttribute('aria-pressed'), 'false');

  await admin.page.goto(base + '/#dashboard');
  await admin.page.getByRole('button', {name:'2 help messages to answer'}).click();
  const area = await section(admin, 'Help messages');
  await settled(admin.page, 'first-inbox');
  await area.locator('.row').filter({hasText:'Guest 360'}).getByRole('button', {name:'Mark as answered'}).click();
  await area.getByText('Guest 360').waitFor({state:'detached'});
  await area.locator('.row').filter({hasText:'Guest 1440'}).getByRole('button', {name:'Delete'}).click();
  await area.getByText('Nobody is waiting for an answer.').waitFor();
  assert.deepEqual(errors, []);
  console.log('Planner, language, area, sign-up and help messages passed');
} finally { await stop(); }
