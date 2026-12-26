// Answers the household survey on a phone, in both languages, then reads it as the team. Run with npm run check:journeys.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import axe from 'axe-core';
import { launch } from './browser.mjs';
import { call, handleRequest, password, signInAdmin } from './test-app.mjs';

const server = createServer(handleRequest);
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = 'http://127.0.0.1:' + server.address().port;
const shots = process.env.SURVEY_SHOTS;
const browser = await launch();
const errors = [];
const limit = setTimeout(() => { console.error('The survey check took over a minute.'); process.exit(1); }, 60_000);
try {
  const open = async (viewport = { width:360, height:760 }) => {
    const page = await (await browser.newContext({ viewport, reducedMotion:'reduce' })).newPage();
    page.setDefaultTimeout(8000);
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => sessionStorage.setItem('locationPromptSeen', '1'));
    await page.addInitScript({ content:axe.source });
    return page;
  };
  const check = async (page, name) => {
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + ' is too wide');
    assert.deepEqual(await page.evaluate(async () => (await window.axe.run()).violations.map(item => item.id + ' ' + item.nodes[0].target)), [], name);
    if (shots) await page.screenshot({ path:`${shots}/${name}.png`, fullPage:true });
  };
  const next = page => page.locator('[data-next]').click();
  const at = (page, number) => page.locator(`[data-question="${number}"]`).waitFor();
  const pick = (page, name, value) => page.locator(`[name="${name}"][value="${value}"]`).check({ force:true });

  const page = await open();
  await page.goto(base + '/survey');
  // Nothing starts until they say where they live.
  await page.locator('[type=submit]').click();
  assert.equal(await page.locator('[data-question]').count(), 0);
  await pick(page, 'city', 'gurugram');
  await page.locator('[name=place]').fill('Sector 49');
  await page.locator('[name=visit]').fill('G-014');
  await check(page, 'opening');
  await page.locator('[type=submit]').click();
  const seen = [];
  for (;;) {
    const number = await page.locator('[data-question]').getAttribute('data-question');
    seen.push(number);
    if (number === '1') await pick(page, 'age_group', 'a36');
    if (number === '3') { await pick(page, 'family_includes', 'children'); await pick(page, 'family_includes', 'none'); assert.equal(await page.locator('[name=family_includes]:checked').count(), 1); }
    if (number === '4') { await pick(page, 'managed_by', 'family'); await pick(page, 'managed_by', 'cook'); await page.locator('[name=note]').fill('My mother helps on Sundays'); }
    if (number === '7') {
      // Skipping takes back the answer, and with it the question that depended on it.
      await pick(page, 'ever_hired', 'yes');
      await page.locator('[data-skip]').click();
      await at(page, '9');
      await page.locator('[data-back]').click();
      await at(page, '7');
      assert.equal(await page.locator('[name=ever_hired]:checked').count(), 0);
      await pick(page, 'ever_hired', 'yes');
    }
    if (number === '10') { await pick(page, 'matters_most', 'safety'); await pick(page, 'matters_most', 'skills'); assert.equal(await page.locator('[name=matters_most]:disabled').count(), 3); }
    if (number === '11') { await pick(page, 'useful_support', 'nanny'); await pick(page, 'useful_support', 'cooking'); }
    await check(page, 'question-' + number);
    if (number === '6') {
      // A refresh and going back keep what was chosen.
      await page.reload();
      await at(page, '6');
      for (const before of ['5', '4', '3']) {
        await page.locator('[data-back]').click();
        await at(page, before);
        if (before === '4') assert.deepEqual([await page.locator('[name=note]').inputValue(), await page.locator('[name=managed_by]:checked').count()], ['My mother helps on Sundays', 2]);
      }
      assert.equal(await page.locator('[name=family_includes]:checked').inputValue(), 'none');
      for (const after of ['4', '5', '6']) { await next(page); await at(page, after); }
    }
    await next(page);
    if (number === '15') break;
    await page.waitForFunction(before => document.querySelector('[data-question]')?.dataset.question !== before, number);
  }
  assert.deepEqual(seen, Array.from({ length:15 }, (_, index) => String(index + 1)));

  // The details come last. Nothing is sent until they are complete, and a dropped connection loses nothing.
  await page.locator('[data-details]').waitFor();
  assert.equal(await page.locator('[name=home]').inputValue(), 'Sector 49, Gurugram');
  await page.locator('[name=name]').fill('Neha Kulkarni');
  await page.locator('[name=phone]').fill('12345');
  await page.locator('[name=email]').fill('neha@example.test');
  await page.locator('[data-send=""]').click();
  assert.ok(await page.locator('[data-details]').isVisible(), 'the box has to be ticked first');
  await page.locator('[name=agreed]').check();
  await check(page, 'details');
  await page.locator('[data-send=""]').click();
  await page.locator('.error', { hasText:'mobile number' }).waitFor();
  await page.locator('[name=phone]').fill('98200 00001');
  assert.doesNotMatch(await page.evaluate(() => JSON.stringify(sessionStorage)), /Neha|98200/);
  await page.route('**/survey/send', route => route.abort(), { times:1 });
  await page.locator('[data-send=""]').click();
  await page.locator('.error', { hasText:'reach GharSahyogi' }).waitFor();
  await page.locator('[data-send=""]').click();
  await page.locator('[data-again]').waitFor();
  await check(page, 'thanks');
  await page.locator('[data-again]').click();
  assert.equal(await page.locator('[name=place]').inputValue(), '', 'the next household starts empty');

  // In Hindi, someone who has never hired anyone, and keeps their details to themselves.
  const hindi = await open();
  await hindi.goto(base + '/survey');
  await hindi.locator('[data-language=hi]').click();
  await hindi.locator('html[lang=hi]').waitFor();
  await check(hindi, 'opening-hindi');
  assert.doesNotMatch((await hindi.locator('main').innerText()).replaceAll(/GharSahyogi|ID/g, ''), /[A-Za-z]{2}/);
  // Someone who lives in another city answers the same questions.
  await pick(hindi, 'city', 'delhi');
  await hindi.locator('[type=submit]').click();
  const englishFree = async () => assert.doesNotMatch((await hindi.locator('main').innerText()).replaceAll(/GharSahyogi|Founding|Gmail|ID|OTP/g, ''), /[A-Za-z]{2}/);
  await at(hindi, '1');
  for (const number of ['1', '2', '3', '4', '5', '6', '7', '9', '10', '11', '12', '13', '14', '15']) {
    await at(hindi, number);
    await englishFree();
    if (number === '1') await pick(hindi, 'age_group', 'a25');
    if (number === '7') await pick(hindi, 'ever_hired', 'no');
    if (number === '15') await check(hindi, 'hindi');
    if (number === '15') await hindi.locator('[data-skip]').click(); else await next(hindi);
  }
  await hindi.locator('[data-details]').waitFor();
  await englishFree();
  await check(hindi, 'details-hindi');
  await hindi.locator('[data-send=without]').click();
  await hindi.locator('[data-again]').waitFor();

  const admin = await signInAdmin();
  const { items } = await call('admin/survey', {}, admin);
  assert.deepEqual(items.map(item => item.answers.city), ['delhi', 'gurugram']);
  assert.deepEqual(items.map(item => [item.language, item.name, item.phone, item.answers.age_group]), [['hi', '', '', 'a25'], ['en', 'Neha Kulkarni', '+919820000001', 'a36']]);
  assert.deepEqual(items[1].answers.useful_support, ['cooking', 'nanny']);
  assert.deepEqual([items[1].answers.managed_by, items[1].answers.notes], [['family', 'cook'], { managed_by:'My mother helps on Sundays' }]);

  const team = await open({ width:1280, height:900 });
  await team.goto(base + '/');
  await team.locator('.survey-invite img').scrollIntoViewIfNeeded();
  if (shots) { await team.screenshot({ path:shots + '/home.png' }); await team.setViewportSize({ width:360, height:760 }); await team.locator('.survey-invite').scrollIntoViewIfNeeded(); await team.screenshot({ path:shots + '/home-phone.png' }); await team.setViewportSize({ width:1280, height:900 }); }
  await team.locator('#nav [data-action=login]').click();
  await team.locator('#auth-dialog [name=email]').fill('admin@example.test');
  await team.locator('#auth-dialog [name=password]').fill(password);
  await team.locator('#auth-dialog form [type=submit]').first().click();
  await team.locator('[data-operations-section="Survey"]').click();
  await team.locator('.survey-code img').waitFor();
  await team.locator('summary', { hasText:'Read the answers' }).last().click();
  await check(team, 'team');
  const [file] = await Promise.all([team.waitForEvent('download'), team.locator('[data-api="admin/survey/download"] button').click()]);
  assert.match(file.suggestedFilename(), /^gharsahyogi-survey-.*\.csv$/);
  assert.deepEqual(errors, []);
  console.log('Survey: answered on a phone in both languages, read and downloaded by the team.');
} finally { clearTimeout(limit); await browser.close(); server.closeAllConnections(); server.close(); }
