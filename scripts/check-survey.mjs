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
  await page.locator('[data-welcomed]').waitFor();
  assert.equal(await page.locator('.survey-privileges li').count(), 7);
  await check(page, 'privileges');
  await page.locator('[data-welcomed]').click();
  await page.locator('[name=place]').fill('Sector 49');
  await page.locator('[name=visit]').fill('G-014');
  await check(page, 'opening');
  await page.locator('[type=submit]').click();
  const seen = [];
  for (;;) {
    const number = await page.locator('[data-question]').getAttribute('data-question');
    seen.push(number);
    if (number === '2') await pick(page, 'need', 'cook');
    if (number === '3') await pick(page, 'missed_days', 'd4');
    if (number === '4') { await pick(page, 'looked_where', 'app'); await pick(page, 'looked_where', 'never'); assert.equal(await page.locator('[name=looked_where]:checked').count(), 1); }
    if (number === '5') await pick(page, 'paid_month', 'r7000');
    if (number === '8b') { await pick(page, 'times', 't19'); await pick(page, 'times', 't6'); }
    if (number === '12') { await pick(page, 'next_step', 'nothing'); assert.equal(await page.locator('[data-next]').innerText(), 'Send answers'); await pick(page, 'next_step', 'quote'); assert.equal(await page.locator('[data-next]').innerText(), 'Next'); }
    if (number === '13') await pick(page, 'contact_how', 'whatsapp');
    assert.ok([8, 9].includes(await page.locator('.survey-choices input').count()), number);
    assert.equal(await page.locator('main textarea, main input:not([type=radio], [type=checkbox])').count(), 0, number + ' has nothing to type');
    await check(page, 'question-' + number.replace(/\W+/g, '-'));
    if (number === '6') {
      // A refresh and going back keep what was typed.
      await page.reload();
      await at(page, '6');
      await page.locator('[data-back]').click();
      await at(page, '5a');
      await page.locator('[data-back]').click();
      await at(page, '5');
      assert.equal(await page.locator('[name=paid_month]:checked').inputValue(), 'r7000');
      await next(page);
      await at(page, '5a');
      await next(page);
      await at(page, '6');
    }
    const last = await page.locator('[data-next]').innerText() === 'Send answers';
    // The connection drops on the first try, and nothing is lost.
    if (last) { await page.route('**/survey/send', route => route.abort(), { times:1 }); await next(page); await page.locator('.error:visible').waitFor(); }
    await next(page);
    if (last) break;
    await page.waitForFunction(before => document.querySelector('[data-question]')?.dataset.question !== before, number);
  }
  assert.deepEqual(seen, ['1', '2', '3', '3b', '3c', '3d', '4', '5', '5a', '6', '7 (cook)', '8', '8a', '8b', '8c', '9', '9a', '10', '10a', '11', '11a', 'B1', 'B2', 'B2a', '12', '13']);
  await page.locator('a[href="/help"]').waitFor();
  await check(page, 'thanks');
  await page.locator('[data-again]').click();
  await page.locator('[data-welcomed]').click();
  assert.equal(await page.locator('[name=place]').inputValue(), '', 'the next household starts empty');

  // In Hindi, someone who needs no help skips the questions about it.
  const hindi = await open();
  await hindi.goto(base + '/survey');
  await hindi.locator('[data-language=hi]').click();
  await hindi.locator('html[lang=hi]').waitFor();
  await hindi.locator('[data-welcomed]').waitFor();
  await check(hindi, 'privileges-hindi');
  assert.doesNotMatch((await hindi.locator('main').innerText()).replaceAll(/GharSahyogi|Founding|GS/g, ''), /[A-Za-z]{2}/);
  await hindi.locator('[data-welcomed]').click();
  await hindi.locator('[type=submit]').click();
  await next(hindi);
  await at(hindi, '2');
  await pick(hindi, 'need', 'none');
  await check(hindi, 'hindi');
  assert.doesNotMatch(await hindi.locator('main').innerText(), /[A-Za-z]{2}/);
  for (const number of ['2a', '3', '4', '4a', '4b', '5', '5a', '6', '12']) { await next(hindi); await at(hindi, number); }
  await next(hindi);
  await hindi.locator('[data-again]').waitFor();

  const admin = await signInAdmin();
  const { items } = await call('admin/survey', {}, admin);
  assert.deepEqual(items.map(item => [item.language, item.answers.need]), [['hi', 'none'], ['en', 'cook']]);
  assert.deepEqual([items[1].answers.missed_days, items[1].answers.times], ['d4', ['t6', 't19']]);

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
