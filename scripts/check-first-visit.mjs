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
    const box = (name, value) => tab.locator(`.planner [name=${name}][value="${value}"]`);
    const notice = tab.locator('#notice');
    const ticked = () => tab.locator('.planner input:checked').evaluateAll(inputs => inputs.map(input => input.value));
    await tab.waitForFunction(() => document.querySelector('#nav .care-menu, #nav details')); // The script is ready.

    // A message about something missing goes once it is chosen, and only then.
    await box('periods', 'evening').uncheck({force:true});
    await tab.locator('.planner [type=submit]').click();
    await notice.getByText('Choose at least one time of day.').waitFor();
    await box('days', 'mon').uncheck({force:true});
    assert.ok(await notice.isVisible(), 'still missing a time');
    await box('periods', 'morning').check({force:true});
    assert.ok(await notice.isHidden(), 'the message goes');

    // The schedule survives a change of language, there and back, and a visit to another page.
    await box('days', 'sat').check({force:true});
    const chosen = ['Cooking', 'tue', 'wed', 'thu', 'fri', 'sat', 'morning'];
    assert.deepEqual(await ticked(), chosen);
    for (const language of ['hi', 'en']) {
      if (width < 760 && !await tab.locator('[data-language]:visible').count()) await tab.locator('#toggle-menu').click();
      await tab.locator('[data-language]:visible').first().click();
      await tab.waitForFunction(value => document.documentElement.lang === value && document.querySelector('.planner[data-touched]'), language);
      assert.deepEqual(await ticked(), chosen, language);
    }
    assert.match(await tab.locator('[data-plan-summary]').textContent(), /Saturdays, in the morning/);
    await tab.goto(base + '/plans');
    await tab.goto(base + '/');
    await tab.waitForFunction(() => document.querySelector('.planner[data-touched]'));
    assert.deepEqual(await ticked(), chosen);

    // Impossible PIN codes are explained and not saved.
    await tab.locator('.hero-place').click();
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
    await tab.locator('.planner [type=submit]').click();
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

  // With movement on too: every answer opens under its question, one at a time, and choosing a service keeps its light on.
  const curious = await page(1440);
  await curious.emulateMedia({reducedMotion:'no-preference'});
  await curious.goto(base + '/');
  await curious.waitForFunction(() => document.querySelector('#nav .care-menu')); // The script is ready.
  for (const item of await curious.locator('.asks details').all()) {
    if (await item.getAttribute('open') === null) await item.locator('summary').click();
    // Read together, because the page may still be gliding.
    const {question, answer} = await item.evaluate(element => ({question:element.querySelector('summary').getBoundingClientRect().toJSON(), answer:element.querySelector('p').getBoundingClientRect().toJSON()}));
    assert.ok(answer.y >= question.y + question.height - 1 && Math.abs(answer.x - question.x) < 2, `an answer opens away from its question: ${JSON.stringify({question, answer})}`);
    assert.equal(await curious.locator('.asks details[open]').count(), 1);
  }
  await curious.locator('[data-home-search] select').selectOption('Cooking');
  assert.deepEqual(await curious.locator('[data-window][data-on]').evaluateAll(all => all.map(item => item.dataset.window)), ['cooking']);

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
