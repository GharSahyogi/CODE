import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, writeFile } from 'node:fs/promises';
import { launch } from './browser.mjs';
import axe from 'axe-core';
import { badge, panel, row, action, empty, statuses } from '../public/components.js';
import { subscribeView } from '../public/family-view.js';
import { professionalView } from '../public/operations-view.js';
import { services } from '../public/services.js';
import { publicPaths } from '../public-pages.mjs';

Object.assign(process.env, { GHARS_TEST:'1', DB_PATH:':memory:', ADMIN_EMAIL:'updates@example.test', ADMIN_PASSWORD:'local-updates-test', COOKIE_SECURE:'0', DELIVERY_PROVIDER:'stub' });
const {handleRequest} = await import('../server.mjs');
const server = createServer(handleRequest);
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = 'http://127.0.0.1:' + server.address().port;
const out = 'output/m1/current';
await mkdir(out, {recursive:true});
const results = [];
const errors = [];
let browser;
try {
  if (process.argv.includes('--performance')) {
    const {default:lighthouse} = await import('lighthouse');
    const {launch} = await import('chrome-launcher');
    const chrome = await launch({chromeFlags:['--headless','--disable-gpu']});
    try {
      for (const path of ['/', '/services/cooking']) {
        const {lhr} = await lighthouse(base + path, {port:chrome.port, onlyCategories:['performance']});
        assert.ok(!lhr.runtimeError, lhr.runtimeError?.message);
        results.push({path, performance:lhr.categories.performance.score, lcpMs:lhr.audits['largest-contentful-paint'].numericValue});
      }
      console.log(results);
      await writeFile(out + '/performance.json', JSON.stringify(results,null,2));
    } finally { await chrome.kill(); }
  } else {
    browser = await launch();
    for (const width of [360,1440]) {
      const page = await browser.newPage({viewport:{width,height:960}});
      page.setDefaultTimeout(6000);
      page.on('pageerror', e => errors.push(e.message));
      page.on('response', r => { if (r.status() >= 400) errors.push(r.url()); });
      await page.addInitScript(() => sessionStorage.setItem('locationPromptSeen','1'));
      await page.addInitScript({content:axe.source});
      for (const path of [...publicPaths,'/founding-100','/survey','/survey-2']) {
        assert.equal((await page.goto(base + path)).status(),200);
        await page.locator('main h1').first().waitFor();
        await page.evaluate(() => document.fonts.ready);
        assert.equal(await page.locator('main h1').count(),1,path);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),path);
        const violations = await page.evaluate(async () => (await window.axe.run()).violations.map(v => ({
          id:v.id, targets:v.nodes.map(n => n.target)
        })));
        results.push({width,path,violations});
        if (violations.length) console.log(width,path,JSON.stringify(violations).slice(0,450));
        if (path === '/' || path === '/services/cooking') {
          await page.screenshot({path:out + '/' + (path === '/' ? 'home' : 'cooking') + '-' + width + '.png', fullPage:true});
        }
      }
      await page.goto(base + '/services?q=cook');
      assert.equal(await page.locator('.catalogue-grid article:visible').count(),1);
      await page.locator('[data-catalogue-search] input').fill('not-a-service');
      await page.getByText('No services match your search.').waitFor();
      await page.evaluate(() => window.sameDocument = true);
      const tabs = page.locator('.service-island');
      assert.equal(await tabs.isVisible(), width < 1000);
      // The tab bar is for small screens; its links still navigate in place.
      await tabs.locator('a[href="/services/cooking"]').evaluate(link => link.click());
      await page.waitForSelector('#care-guidelines');
      assert.equal(await page.evaluate(() => document.querySelector('link[rel=canonical]').href),'https://gharsahyogi.in/services/cooking');
      await page.goBack();
      await page.waitForSelector('.catalogue-grid');
      assert.ok(await page.evaluate(() => window.sameDocument));
      await page.click('#choose-location');
      await page.click('#city-list button:first-child');
      await page.fill('#locality','Sector 56');
      await page.click('#save-location');
      assert.equal(await page.textContent('#choose-location span'),'Sector 56');
      if (await page.isVisible('#toggle-menu')) await page.click('#toggle-menu');
      await page.click('#nav [data-action="login"]');
      await page.click('[data-auth-mode="family"]');
      assert.ok(await page.locator('#auth-dialog input[type=checkbox]').evaluate(el => el.validity.valueMissing));
      await page.keyboard.press('Escape');
      await page.waitForSelector('#auth-dialog',{state:'hidden'});
      // Render shared controls in isolation, without a production demo route.
      const categories = services.map(s => s.name);
      const plan = {id:1,category:'Cooking',name:'Weekday dinners',visits:22,visit_minutes:90,price_paise:850000,period:'month',notice_days:7};
      const gallery = [
        panel('Subscription states', Object.keys(statuses).map(s => row(badge(s))).join('')),
        panel('Introductions', empty('No pending introductions.') + action('Review','review',1)),
        panel('Subscribe',subscribeView('Cooking',{plans:[plan],place:{city:'delhi-ncr',locality:'Sector 56'}})),
        professionalView({enquiries:[]},categories)
      ].join('');
      await page.evaluate(html => {
        document.querySelector('main').innerHTML = '<section class="workspace"><header class="work-head"><div class="shell"><h1>Shared controls</h1></div></header><div class="shell work-body">' + html + '</div></section>';
      },gallery);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      assert.equal(await page.locator('main input[type=checkbox]:required').count(),2);
      for (const name of ['charges_unit']) {
        const unit = page.locator('select[name="' + name + '"]');
        assert.ok(await unit.evaluate(el => el.validity.valueMissing));
        await unit.selectOption('visit');
      }
      await page.screenshot({path:out + '/controls-' + width + '.png',fullPage:true});
      // Seed more than one page of admin updates in the in-memory server, then follow an email link.
      const post = async (path, data) => {
        const response = await page.request.post(base + '/api/v1/' + path, {data});
        assert.equal(response.status(), 200, await response.text());
      };
      await post('register', {name:'Family', email:`family${width}@example.test`, password:'local-family-test', role:'family'});
      for (let i = 0; i < 31; i++) {
        const category = i % 2 ? 'Cooking' : 'Babysitter';
        await post('requirements', {category, locality:'Sector 56', schedule:'Weekdays', budget:1, budget_unit:'month', details:'', again:true});
      }
      await page.context().clearCookies();
      await page.goto(base + '/#updates');
      await page.fill('#auth-dialog [name=email]', process.env.ADMIN_EMAIL);
      await page.fill('#auth-dialog [name=password]', process.env.ADMIN_PASSWORD);
      await page.click('#auth-dialog button[type=submit]');
      const unread = page.locator('.notification-list [data-unread]');
      await unread.first().waitFor();
      assert.equal(await unread.count(), 30);
      await page.getByText('Show older updates').click();
      await unread.nth(30).waitFor();
      assert.equal(await unread.count(), 31);
      await unread.first().getByText('Mark as read').click();
      await page.waitForSelector('.notification-list li:first-child:not([data-unread])');
      assert.equal(await unread.count(), 30);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.goto(base + '/services');
      await page.goto(base + '/#updates');
      await unread.first().waitFor();
      assert.equal(await unread.count(), 29);
      await page.getByText('Mark all as read').click();
      await unread.first().waitFor({state:'detached'});
      await page.close();
      const firstVisit = await browser.newPage({viewport:{width,height:960}});
      await firstVisit.goto(base);
      // First visit: no dialog in the way, and a planned week survives registration.
      await firstVisit.waitForSelector('#nav a.btn-primary[href="/plans"]',{state:'attached'});
      assert.equal(await firstVisit.locator('#location-dialog[open]').count(),0);
      await firstVisit.locator('.planner-services label').filter({hasText:'Babysitter'}).click();
      await firstVisit.locator('[data-day=mon]').click();
      await firstVisit.locator('[data-day=sun]').click();
      await firstVisit.locator('.planner-times label').filter({hasText:'Morning'}).click();
      assert.equal(await firstVisit.textContent('[data-plan-summary]'),
        'Babysitter on Tuesdays, Wednesdays, Thursdays, Fridays and Sundays, in the morning and in the evening.');
      await firstVisit.locator('[data-planner] [type=submit]').click();
      await firstVisit.fill('#auth-dialog [name=name]','Planner');
      await firstVisit.fill('#auth-dialog [name=email]',`planner${width}@example.test`);
      await firstVisit.fill('#auth-dialog [name=password]','local-planner-test');
      await firstVisit.check('#auth-dialog [type=checkbox]');
      await firstVisit.click('#auth-dialog button[type=submit]');
      // No plan is published here, so the family is offered an update instead of a form it can't finish.
      const request = firstVisit.locator('#customer-request');
      await request.waitFor();
      assert.equal(await request.locator('[name=category]').inputValue(),'Babysitter');
      assert.equal(await request.locator('form').getAttribute('data-api'),'waiting-list/join');
      await firstVisit.close();
    }
    // The whole menu fits inside the header on small laptops, where it has the least room.
    const laptop = await browser.newPage({viewport:{width:1280,height:800}});
    await laptop.addInitScript(() => sessionStorage.setItem('locationPromptSeen','1'));
    for (const path of ['/','/services/cooking','/?lang=hi','/services/cooking?lang=hi']) {
      await laptop.goto(base + path);
      await laptop.evaluate(() => document.fonts.ready);
      await laptop.evaluate(() => { document.querySelector('.location-pill span').textContent = 'Sector 49, Gurugram, Delhi NCR'; });
      for (const width of [1110,1180,1240,1250,1280,1366,1400,1410,1440]) {
        await laptop.setViewportSize({width,height:800});
        const spare = await laptop.evaluate(() => {
          const row = document.querySelector('.header-row').getBoundingClientRect().right;
          return row - Math.max(...[...document.querySelectorAll('.header-row :is(a, button)')].map(item => item.getBoundingClientRect().right));
        });
        assert.ok(spare >= 0,`the menu runs ${Math.round(-spare)}px past the header on ${path} at ${width}px`);
      }
    }
    await laptop.setViewportSize({width:1280,height:800});
    await laptop.goto(base + '/services/cooking?lang=en');
    await laptop.locator('#toggle-search').click();
    await laptop.locator('#header-search').fill('nanny');
    await laptop.locator('#service-suggestions').getByText('Babysitter').waitFor();
    await laptop.close();
    await writeFile(out + '/results.json',JSON.stringify(results,null,2));
    assert.deepEqual(errors,[]);
    assert.ok(results.every(r => !r.violations.length),'Review axe findings in '+out);
    console.log(results.length + ' route/viewport checks passed');
  }
} finally {
  await browser?.close();
  server.closeAllConnections();
  server.close();
}
