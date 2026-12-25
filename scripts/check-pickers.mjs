// Every picker: dropdowns, dates, months, times and localities, by mouse and by keyboard. Phones keep their own.
import assert from 'node:assert/strict';
import { start } from './harness.mjs';
const {base, browser, errors, session, professional, connect, publishPlan, settled, section, stop} = await start();
try {
  const admin = await session('admin', 'admin');
  await publishPlan(admin);
  const {page} = await session('Meera Shah', 'family');
  await page.goto(base + '/#dashboard');
  await page.locator('.family-nav [data-action=directory]').click();
  const city = page.locator('[data-directory-form] [name=city]');
  const menu = page.locator('.picker');
  const active = () => menu.locator('[data-active]').innerText();
  await page.locator('[data-directory-count]').getByText('No profiles').waitFor();

  // By mouse. Choosing searches at once, as it always has.
  await city.click();
  await menu.waitFor();
  assert.equal(await active(), 'All cities');
  assert.equal(await menu.getAttribute('aria-label'), 'City');
  await settled(page, 'picker', {full:false});
  const searched = page.waitForRequest(request => request.url().endsWith('/directory/search'));
  await menu.getByRole('option', {name:'Pune'}).click();
  assert.equal((await searched).postDataJSON().city, 'pune');
  assert.equal(await menu.count(), 0);
  assert.equal(await city.inputValue(), 'pune');
  // Pressing it again, or anywhere else, closes it without a change.
  await city.click();
  assert.equal(await active(), 'Pune');
  await city.click({force:true});
  assert.equal(await menu.count(), 0);
  await city.click();
  await page.getByRole('heading', {level:1}).click();
  assert.equal(await menu.count(), 0);
  assert.equal(await city.inputValue(), 'pune');

  // By keyboard.
  await city.focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Home');
  assert.equal(await active(), 'All cities');
  await page.keyboard.press('ArrowUp');
  assert.equal(await active(), 'All cities', 'it stops at the first');
  await page.keyboard.press('ArrowDown');
  assert.equal(await active(), 'Delhi NCR');
  await page.keyboard.press('End');
  assert.equal(await active(), 'Pune');
  await page.keyboard.type('che');
  assert.equal(await active(), 'Chennai');
  await page.keyboard.press('Escape');
  assert.deepEqual([await menu.count(), await city.inputValue(), await city.evaluate(item => item === document.activeElement)], [0, 'pune', true]);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  assert.equal(await city.inputValue(), 'kolkata');
  await page.keyboard.press(' ');
  await menu.waitFor();
  await page.keyboard.press('Tab');
  assert.deepEqual([await menu.count(), await page.evaluate(() => document.activeElement.name)], [0, 'locality']);

  // Near the bottom of the window it opens upwards, and it never leaves the window.
  await page.setViewportSize({width:1440, height:520});
  await city.evaluate(item => window.scrollBy({top:item.getBoundingClientRect().bottom - innerHeight + 20, behavior:'instant'}));
  await city.click();
  const [field, box] = [await city.boundingBox(), await menu.boundingBox()];
  assert.ok(box.y >= 0 && box.y + box.height <= field.y, 'opens above when there is no room below');
  await page.keyboard.press('Escape');

  // An empty required dropdown still stops the form.
  await page.setViewportSize({width:1440, height:850});
  await page.goto(base + '/services/cooking');
  await page.getByRole('button', {name:/^Choose this plan/}).click();
  const form = page.locator('form[data-api=requirements]');
  assert.equal(await form.locator('[name=city]').evaluate(item => item.validity.valueMissing), true);
  await form.locator('[name=city]').click();
  await menu.getByRole('option', {name:'Mumbai'}).click();
  assert.equal(await form.locator('[name=city]').evaluate(item => item.validity.valid), true);

  // A date by mouse, then by keyboard. Days before the first allowed one can't be chosen.
  const india = days => new Date(Date.now() + 330 * 60_000 + days * 86_400_000).toISOString().slice(0, 10);
  const day = form.locator('[name=start_on]');
  await day.click();
  const calendar = page.locator('.date-picker');
  await calendar.waitFor();
  await settled(page, 'picker-date', {full:false});
  assert.equal(await calendar.locator('[data-turn]').count(), 2);
  await calendar.locator('[data-turn="1"]').click();
  const wanted = await calendar.locator('.date-grid button').nth(9).getAttribute('data-value');
  await calendar.locator(`[data-value="${wanted}"]`).click();
  assert.deepEqual([await day.inputValue(), await calendar.count()], [wanted, 0]);
  await day.click();
  await calendar.getByRole('button', {name:'Clear'}).click();
  assert.equal(await day.inputValue(), '');
  await page.keyboard.press('Alt+ArrowDown');
  assert.equal(await page.evaluate(() => document.activeElement.dataset.value), india(0));
  await page.keyboard.press('ArrowLeft');
  assert.equal(await page.evaluate(() => document.activeElement.dataset.value), india(0), 'yesterday is out of reach');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  assert.equal(await day.inputValue(), india(8));
  // Still a field that can be typed into, and the calendar gets out of the way.
  await day.click();
  await day.fill(india(3));
  await page.keyboard.press('Tab');
  await calendar.waitFor({state:'detached'});
  assert.equal(await day.inputValue(), india(3));

  // Localities people already use, while typing.
  const asha = await professional(admin, 'Asha Pillai', {}, 1200);
  await page.goto(base + '/services/cooking');
  await page.getByRole('button', {name:/^Choose this plan/}).click();
  await form.locator('[name=city]').selectOption('pune');
  const place = form.locator('[name=locality]');
  await place.click();
  await place.pressSequentially('au');
  await menu.getByRole('option', {name:'Aundh'}).waitFor();
  await settled(page, 'picker-place', {full:false});
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  assert.deepEqual([await place.inputValue(), await menu.count()], ['Aundh', 0]);

  // A date with a time, a time alone, a month, and a list of localities.
  const {post, get} = {post:(path, data) => page.request.post(base + '/api/v1/' + path, {data}), get:async path => (await page.request.get(base + '/api/v1/' + path)).json()};
  await connect(admin, {post, get}, asha);
  const pro = asha.page, other = pro.locator('.date-picker'), times = pro.locator('.picker:not(.date-picker)');
  await pro.goto(base + '/#dashboard');
  const from = pro.locator('[data-time-off-editor] [name=start]');
  await from.click();
  await settled(pro, 'picker-datetime', {full:false});
  await other.locator('[data-turn="1"]').click();
  const chosen = other.locator('.date-grid button').nth(4);
  const date = await chosen.getAttribute('data-value');
  await chosen.click();
  assert.equal(await from.inputValue(), '', 'a date alone is not enough');
  await other.locator('[data-time="18:30"]').click();
  assert.deepEqual([await from.inputValue(), await other.count()], [date + 'T18:30', 0]);
  await pro.getByText('Set regular days').click();
  const time = pro.locator('input[type=time]').first();
  await time.click();
  assert.equal(await times.locator('[aria-selected=true]').innerText(), '6:00 pm');
  await settled(pro, 'picker-time', {full:false});
  await times.getByRole('option', {name:'7:30 pm'}).click();
  assert.equal(await time.inputValue(), '19:30');
  await pro.getByText('Edit profile').click();
  const several = pro.locator('[name=localities]');
  await several.fill('Baner, ');
  await several.pressSequentially('au');
  await times.getByRole('option', {name:'Aundh'}).click();
  assert.equal(await several.inputValue(), 'Baner, Aundh');
  const books = await section(admin, 'Money').catch(async () => { await admin.page.goto(base + '/#dashboard'); return section(admin, 'Money'); });
  const month = books.locator('input[name=month]').first();
  await month.click();
  const months = admin.page.locator('.date-picker');
  await settled(admin.page, 'picker-month', {full:false});
  await months.locator('[data-turn="-1"]').click();
  await months.locator('[data-value$="-03"]').click();
  assert.equal(await month.inputValue(), `${Number(india(0).slice(0, 4)) - 1}-03`);

  // A birthday, by going up to the year.
  await page.goto(base + '/#dashboard');
  await page.locator('.family-nav [data-action=account]').click();
  const birthday = page.locator('[name=birthday]');
  await birthday.click();
  await calendar.locator('[data-up]').click();
  await calendar.locator('[data-up]').click();
  while (!await calendar.locator('[data-value="1988"]').count()) await calendar.locator('[data-turn="-1"]').click();
  for (const value of ['1988', '1988-02', '1988-02-29']) await calendar.locator(`[data-value="${value}"]`).click();
  assert.equal(await birthday.inputValue(), '1988-02-29');

  // Hindi names, with the same values underneath.
  await page.goto(base + '/services/cooking?lang=hi');
  await page.locator('[data-plan]').first().click();
  await form.locator('[name=city]').click();
  await menu.getByRole('option', {name:'पुणे'}).click();
  assert.equal(await form.locator('[name=city]').inputValue(), 'pune');
  await form.locator('[name=start_on]').click();
  assert.doesNotMatch(await calendar.innerText(), /[A-Za-z]/);
  assert.deepEqual(await calendar.locator('[aria-label]').evaluateAll(all => all.map(item => item.getAttribute('aria-label')).filter(text => /[A-Za-z]/.test(text))), []);

  // The team's own dropdowns use it too.
  await admin.page.goto(base + '/#dashboard');
  const plans = await section(admin, 'Plans and prices');
  await plans.locator('summary').last().click();
  await plans.locator('select').last().click();
  await admin.page.locator('.picker').waitFor();
  await settled(admin.page, 'picker-team', {full:false});
  await admin.page.keyboard.press('Escape');

  // A phone keeps its own picker.
  const phone = await browser.newContext({viewport:{width:390, height:850}, hasTouch:true, isMobile:true});
  const small = await phone.newPage();
  await small.goto(base + '/');
  assert.equal(await small.evaluate(() => {
    const select = Object.assign(document.createElement('select'), {innerHTML:'<option>One'});
    document.body.append(select);
    return select.dispatchEvent(new MouseEvent('mousedown', {bubbles:true, cancelable:true}));
  }), true, 'the press is left to the phone');
  assert.deepEqual(errors, []);
  console.log('Dropdowns, dates, months, times and localities passed by mouse and keyboard, in Hindi, and left alone on a phone');
} finally { await stop(); }
