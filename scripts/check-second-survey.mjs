// Answers the second survey on a phone along both of its paths, then reads it as the team. Run with npm run check:journeys.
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
const limit = setTimeout(() => { console.error('The second survey check took over a minute.'); process.exit(1); }, 60_000);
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
    if (shots) await page.screenshot({ path:`${shots}/second-${name}.png`, fullPage:true });
  };
  const pick = (page, name, value) => page.locator(`[name="${name}"][value="${value}"]`).check({ force:true });
  // Goes through every question, answering some, and returns the ones that were asked.
  const answer = async (page, answers, name) => {
    const seen = [];
    while (!await page.locator('[data-details]').count()) {
      const number = await page.locator('[data-question]').getAttribute('data-question');
      seen.push(number);
      await answers[number]?.();
      await check(page, `${name}-${number}`);
      await page.locator('[data-next]').click();
      await page.waitForFunction(before => document.querySelector('[data-question]')?.dataset.question !== before, number);
    }
    return seen;
  };
  const everyone = ['11', '12', '13', '14', '15', 'interest', '16', '17', '18'];

  const page = await open();
  await page.goto(base + '/survey-2');
  await page.locator('[name=place]').fill('Sector 57, Gurugram');
  await check(page, 'opening');
  await page.locator('[type=submit]').click();
  const asked = await answer(page, {
    5:() => pick(page, 'ever_hired', 'yes'),
    '6A':() => pick(page, 'hired_services', 'cook'),
    16:async () => {
      assert.equal(await page.locator('fieldset').count(), 0, 'nothing to choose');
      await page.locator('[name=note]').fill('Knowing who to trust');
      await page.reload();
      assert.equal(await page.locator('[name=note]').inputValue(), 'Knowing who to trust', 'a refresh keeps it');
    }
  }, 'hired');
  assert.deepEqual(asked, ['2', '3', '4', '5', '6A', '7A', '8A', '9A', '10A', ...everyone]);
  assert.equal(await page.locator('[name=home]').inputValue(), 'Sector 57, Gurugram');
  await page.locator('[name=name]').fill('Ila Rao');
  await page.locator('[name=phone]').fill('98200 00002');
  await page.locator('[name=agreed]').check();
  await page.locator('[data-send=""]').click();
  await page.locator('[data-again]').click();
  assert.equal(await page.locator('[name=place]').inputValue(), '', 'the next household starts empty');

  const hindi = await open();
  await hindi.goto(base + '/survey-2?lang=hi');
  await hindi.locator('[name=place]').waitFor();
  const englishFree = async () => assert.doesNotMatch((await hindi.locator('main').innerText()).replaceAll('GharSahyogi', ''), /[A-Za-z]{2}/);
  await englishFree();
  await check(hindi, 'opening-hindi');
  await hindi.locator('[type=submit]').click();
  const answers = Object.fromEntries(['2', '3', '4', '6B', '7B', '8B', '9B', ...everyone].map(number => [number, englishFree]));
  assert.deepEqual(await answer(hindi, { ...answers, 5:() => pick(hindi, 'ever_hired', 'no') }, 'never-hindi'), ['2', '3', '4', '5', '6B', '7B', '8B', '9B', ...everyone]);
  await hindi.locator('[data-send=without]').click();
  await hindi.locator('[data-again]').waitFor();

  const admin = await signInAdmin();
  assert.equal((await call('admin/survey', {}, admin)).total, 0, 'the first survey is separate');
  const { items } = await call('admin/survey', { filter:2 }, admin);
  assert.deepEqual(items.map(item => [item.language, item.name, item.place, item.answers]), [['hi', '', '', { ever_hired:'no' }],
    ['en', 'Ila Rao', 'Sector 57, Gurugram', { ever_hired:'yes', hired_services:['cook'], notes:{ biggest_problem:'Knowing who to trust' } }]]);

  const team = await open({ width:1280, height:900 });
  await team.goto(base + '/');
  await team.locator('#nav [data-action=login]').click();
  await team.locator('#auth-dialog [name=email]').fill('admin@example.test');
  await team.locator('#auth-dialog [name=password]').fill(password);
  await team.locator('#auth-dialog form [type=submit]').first().click();
  await team.locator('[data-operations-section="Survey"]').click();
  await team.locator('[data-business-filter="2"]').click();
  await team.locator('.survey-code img[src="/survey-2-qr.svg"]').waitFor();
  await team.locator('summary', { hasText:'Read the answers' }).last().click();
  await team.getByText('Knowing who to trust').waitFor();
  await check(team, 'team');
  const [file] = await Promise.all([team.waitForEvent('download'), team.locator('[data-api="admin/survey/download"] button').click()]);
  assert.match(file.suggestedFilename(), /^gharsahyogi-survey-2-.*\.csv$/);
  assert.deepEqual(errors, []);
  console.log('Second survey: both paths answered on a phone, read and downloaded by the team.');
} finally { clearTimeout(limit); await browser.close(); server.closeAllConnections(); server.close(); }
