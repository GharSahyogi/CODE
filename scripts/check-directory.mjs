// Browser check: a family finds someone in the staff directory, asks for them, and the team and the professional see it.
// Set SHOTS to a folder to keep screenshots.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {chromium} from 'playwright';
import axe from 'axe-core';
import {passChecks} from './pass-checks.mjs';

const password = 'Local-directory-test-123';
Object.assign(process.env,{GHARS_TEST:'1',DB_PATH:':memory:',ADMIN_EMAIL:'admin@example.test',
  ADMIN_PASSWORD:password,COOKIE_SECURE:'0',DELIVERY_PROVIDER:'stub'});
const {handleRequest} = await import('../server.mjs');
const server = createServer(handleRequest);
await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
const base = 'http://127.0.0.1:' + server.address().port;
let browser;
try {
  browser = await chromium.launch({channel:'chrome'});
  const errors = [];
  async function session(name,role,width) {
    const page = await (await browser.newContext({viewport:{width,height:850}})).newPage();
    page.setDefaultTimeout(6000);
    page.on('pageerror',error => errors.push(error.message));
    await page.addInitScript(() => sessionStorage.setItem('locationPromptSeen','1'));
    const post = async (path,data) => {
      const response = await page.request.post(base+'/api/v1/'+path,{data});
      assert.equal(response.status(),200,await response.text());
      return response.json();
    };
    await post(role === 'admin' ? 'login' : 'register',{name,role,email:name.toLowerCase().replaceAll(' ','.')+'@example.test',password});
    return {page,post};
  }
  // Every screen must fit its width and pass axe.
  async function settled(page,name) {
    await page.evaluate(() => document.fonts.ready);
    if (process.env.SHOTS) await page.screenshot({path:`${process.env.SHOTS}/${name}-${page.viewportSize().width}.png`,fullPage:true});
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),name + ' is wider than the screen');
    await page.evaluate(axe.source);
    assert.deepEqual(await page.evaluate(async () => (await window.axe.run()).violations.map(v => v.id + ': ' + v.nodes.map(n => n.target).join(' | '))),[],name);
  }
  const admin = await session('admin','admin',1440);
  const people = {};
  for (const [name,days] of [['Asha Pillai',['mon','tue','wed','thu','fri']],['Rakesh Kumar',['sat','sun']],['Meena Joshi',[]]]) {
    people[name] = await session(name,'professional',390);
    await people[name].post('profile',{category:'Cooking',city:'pune',localities:['Baner','Aundh'],days,periods:days.length ? ['evening'] : [],experience:6,
      skills:'Home cooking. Hindi and Marathi.',availability:'Evenings, with a day’s notice',charges:500,charges_unit:'visit',consent:true,visible:true,directoryConsent:true});
    const {items:[{user_id:id}]} = await admin.post('admin/queue',{queue:'professionals',search:name});
    await passChecks(admin.post,id);
    await admin.post('admin/review',{id,approved:true});
  }
  for (const width of [360,1440]) {
    const {page} = await session('Family '+width,'family',width);
    await page.goto(base+'/#dashboard');
    await page.locator('.family-nav [data-action=directory]').click();
    const card = page.locator('.directory-card').filter({hasText:'Asha Pillai'});
    await card.getByText('Usually free on weekdays, in the evening.').waitFor();
    assert.equal(await card.locator('[data-free]').count(),5);
    assert.equal(await page.locator('.directory-card').filter({hasText:'Meena Joshi'}).locator('.usual-week').count(),0,'nothing is claimed for someone who has not said');
    await settled(page,'directory');
    await card.getByRole('button',{name:'Request Asha Pillai'}).click();
    await page.getByRole('heading',{level:1,name:'Request Asha Pillai'}).waitFor();
    const form = page.locator('form[data-api=requirements]');
    assert.equal(await form.locator('[name=category]').inputValue(),'Cooking');
    assert.equal(await form.locator('[name=city]').inputValue(),'pune');
    assert.equal(await form.locator('[name=locality]').inputValue(),'','the family says where they live');
    await settled(page,'request');

    // A mismatch explains what to change and keeps what was typed.
    await form.locator('[name=locality]').fill('Kothrud');
    await form.locator('label.pick',{hasText:'Mon'}).click();
    await form.locator('label.pick',{hasText:'Evening'}).click();
    await form.locator('[name=schedule]').fill('Mondays, 6 pm');
    await form.locator('[name=budget]').fill('500');
    await form.locator('[name=budget_unit]').selectOption('visit');
    await form.locator('.consent input, [type=checkbox][required]').check();
    await form.locator('[type=submit]').click();
    await form.getByText('Asha Pillai serves Baner and Aundh in Pune. Enter one of those areas').waitFor();
    await settled(page,'mismatch');
    await form.locator('[name=locality]').fill('Baner');
    if (width === 360) await form.locator('[type=submit]').click();
    else {
      // The choice can be handed back to the team without losing the form.
      await page.getByRole('button',{name:'Let our team choose instead'}).click();
      await page.getByRole('heading',{level:1,name:'Request care'}).waitFor();
      assert.equal(await form.locator('[name=professional]').count(),0);
      assert.equal(await form.locator('.error').isVisible(),false);
      assert.equal(await form.locator('[name=schedule]').inputValue(),'Mondays, 6 pm');
      await settled(page,'team-chooses');
      await form.locator('[type=submit]').click();
    }
    const request = page.locator('.request-entry');
    await request.getByText(width === 360 ? 'Our team is reviewing your request for Asha Pillai.' : 'Our team is reviewing your care needs.').waitFor();
    assert.equal(await request.getByText('You asked for').count(),width === 360 ? 1 : 0);
    await settled(page,'activity');
  }
  await admin.page.goto(base+'/#dashboard');
  await admin.page.locator('[data-operations-section=Requests]').first().click();
  const asked = admin.page.locator('[data-operations-panel=Requests] .row').filter({hasText:'Asked for'});
  assert.match(await asked.locator('select option:checked').innerText(),/^Asha Pillai \(asked for\)/);
  await settled(admin.page,'admin');
  await asked.getByRole('button',{name:'Request introduction'}).click();
  await asked.getByText('Introduction requested',{exact:true}).waitFor();
  const {page} = people['Asha Pillai'];
  await page.goto(base+'/#dashboard');
  await page.getByText('This family asked for you.').waitFor();
  await settled(page,'professional');
  assert.deepEqual(errors,[]);
  console.log('Finding, requesting and introducing a chosen professional passed');
} finally {
  await browser?.close();
  server.closeAllConnections();
  server.close();
}
