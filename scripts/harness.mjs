// Shared by the browser checks: a server with an empty in-memory database, signed-in people, and screen checks.
// Set SHOTS to a folder to keep screenshots.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import axe from 'axe-core';
import { launch, engine } from './browser.mjs';
import { withAttempt } from './attempt.mjs';
import { passChecks } from './pass-checks.mjs';

export const password = 'Local-browser-test-123';
export async function start(settings = {}) {
  Object.assign(process.env, {GHARS_TEST:'1', DB_PATH:':memory:', ADMIN_EMAIL:'admin@example.test', ADMIN_PASSWORD:password,
    COOKIE_SECURE:'0', DELIVERY_PROVIDER:'stub', ...settings});
  const app = await import('../server.mjs');
  const server = createServer(app.handleRequest);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await launch();
  const errors = [];

  // options: anything else the browser context needs, such as serviceWorkers.
  async function page(width, options = {}) {
    const context = await browser.newContext({...options, viewport:{width, height:850}, timezoneId:'Asia/Kolkata', locale:'en-IN',
      reducedMotion:'reduce'}); // Colours are checked at rest, not halfway through a transition.
    const tab = await context.newPage();
    tab.setDefaultTimeout(6000);
    tab.on('pageerror', error => errors.push(error.message));
    tab.on('dialog', dialog => dialog.accept());
    await tab.addInitScript(() => sessionStorage.setItem('locationPromptSeen', '1'));
    return tab;
  }
  async function session(name, role, width = 1440, options = {}) {
    const tab = await page(width, options);
    const post = async (path, data = {}, status = 200) => {
      const response = await tab.request.post(base + '/api/v1/' + path, {data:withAttempt(path, data)});
      assert.equal(response.status(), status, path + ': ' + await response.text());
      return response.json();
    };
    const get = async path => (await tab.request.get(base + '/api/v1/' + path)).json();
    const email = name.toLowerCase().replaceAll(' ', '.') + '@example.test';
    await post(role === 'admin' ? 'login' : 'register', {name, role, email, password});
    return {page:tab, post, get, email};
  }
  // A reviewed, approved professional who appears in the directory.
  async function professional(admin, name, profile = {}, width = 390) {
    const person = await session(name, 'professional', width);
    await person.post('profile', {category:'Cooking', city:'pune', localities:['Baner', 'Aundh'], days:['mon', 'tue', 'wed', 'thu', 'fri'], periods:['evening'],
      experience:6, skills:'Home cooking. Hindi and Marathi.', availability:'Evenings, with a day’s notice', charges:500, charges_unit:'visit',
      consent:true, visible:true, directoryConsent:true, ...profile});
    const {items:[{user_id:id}]} = await admin.post('admin/queue', {queue:'professionals', search:name});
    await passChecks(admin.post, id);
    await admin.post('admin/review', {id, approved:true});
    return {...person, id};
  }
  // Publishes a plan, so families can subscribe.
  async function publishPlan(admin, plan = {}) {
    await admin.post('admin/plans/save', {category:'Cooking', name:'Weekday dinners', summary:'Dinner, five evenings a week', includes:'Dinner for up to four', visits:22, visit_minutes:60, price:9000, period:'month', notice_days:7, ...plan});
    const saved = (await admin.post('admin/plans')).plans.find(item => item.status === 'draft');
    await admin.post('admin/plans/status', {id:saved.id, status:'published', revision:saved.revision});
    return saved.id;
  }
  // Takes a family's request to a connected introduction.
  async function connect(admin, family, person, request = {}) {
    await family.post('requirements', {category:'Cooking', city:'pune', locality:'Baner', days:['mon', 'tue', 'wed', 'thu', 'fri'], periods:['evening'], schedule:'Weekdays, 6 pm',
      budget:9000, budget_unit:'month', details:'', ...request});
    const {id} = (await family.get('dashboard')).requirements[0];
    await admin.post('admin/introduce', {id, professional:person.id});
    const enquiry = (await person.get('dashboard')).enquiries.find(item => item.requirement_id === id).id;
    await person.post('enquiries/respond', {id:enquiry, status:'accepted'});
    await family.post('family/respond', {id:enquiry, status:'accepted'});
    await admin.post('admin/connect', {id:enquiry});
    return {request:id, enquiry};
  }
  // Every screen must fit its width, pass axe and keep controls big enough to tap.
  async function settled(tab, name, {full = true} = {}) {
    await tab.evaluate(() => document.fonts.ready);
    if (process.env.SHOTS) await tab.screenshot({path:`${process.env.SHOTS}/${name}-${tab.viewportSize().width}.png`, fullPage:full});
    assert.ok(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + ' is wider than the screen');
    await tab.evaluate(axe.source);
    assert.deepEqual(await tab.evaluate(async () => (await window.axe.run()).violations.map(v => v.id + ': ' + v.nodes.map(n => n.target).join(' | '))), [], name);
    assert.deepEqual(await tab.evaluate(() => [...document.querySelectorAll('button,a.btn,select,input:not([type=checkbox]):not([type=radio]):not([type=hidden])')]
      .filter(item => { const box = item.getBoundingClientRect(); return box.width && box.height && box.height < 40; }).map(item => item.outerHTML.slice(0, 90))), [], name + ' has small controls');
  }
  // Every field in a form can be reached without ending up behind the bars at the top and bottom of a phone screen.
  async function nothingCovered(tab, form, name) {
    assert.deepEqual(await tab.locator(form).evaluate(element => {
      const covered = [];
      for (const from of [0, document.body.scrollHeight]) for (const field of element.querySelectorAll('input:not([type=hidden]),select,textarea,button')) {
        window.scrollTo({top:from, behavior:'instant'});
        field.scrollIntoView({block:'nearest', behavior:'instant'});
        const box = field.getBoundingClientRect();
        const bar = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)?.closest('.site-header,.family-nav,.service-island');
        if (bar) covered.push(`${field.name || field.textContent.trim()} behind ${bar.className}`);
      }
      window.scrollTo({top:0, behavior:'instant'});
      return covered;
    }), [], name + ' has fields that can hide behind a bar');
  }
  // Opens one section of the operations dashboard.
  async function section(admin, name) {
    await admin.page.locator(`.operations-sidebar [data-operations-section="${name}"]`).click();
    const area = admin.page.locator(`[data-operations-panel="${name}"]`);
    await area.locator('h2').first().waitFor();
    return area;
  }
  async function stop() {
    await browser.close();
    server.closeAllConnections();
    server.close();
  }
  return {...app, base, browser, engine, errors, page, session, professional, publishPlan, connect, settled, nothingCovered, section, stop};
}
