import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import { launch } from './browser.mjs';

const email = 'admin@example.test';
const password = 'Local-test-password-123';
Object.assign(process.env,{GHARS_TEST:'1',DB_PATH:':memory:',ADMIN_EMAIL:email,ADMIN_PASSWORD:password,COOKIE_SECURE:'0'});
const {handleRequest} = await import('../server.mjs');
const server = createServer(handleRequest);
await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
const base = 'http://127.0.0.1:' + server.address().port;
let browser;
try {
  browser = await launch();
  const admin = await browser.newPage({viewport:{width:1440,height:960}});
  admin.setDefaultTimeout(7000);
  const post = async (path,data={}) => {
    const response = await admin.request.post(base+'/api/v1/'+path,{data});
    assert.equal(response.status(),200);
    return response.json();
  };
  await post('login',{email,password});
  const {invitations} = await post('admin/founding/list');
  const invite = invitations[0];
  await admin.goto(base);
  await admin.click('#nav [data-action="founding-admin"]');
  await admin.click('[data-benefit-manager] > summary');
  const editor = admin.locator('.benefit-edit').last();
  await editor.locator('summary').click();
  await editor.locator('input').fill('Pilot event');
  await editor.locator('textarea').fill('Meet the care team');
  await editor.locator('select').selectOption('proposed');
  await editor.locator('button').click();
  await admin.getByText('Pilot event saved as proposed.').waitFor();
  const family = await browser.newPage({viewport:{width:360,height:850}});
  family.setDefaultTimeout(7000);
  await family.goto(base+'/founding-100'+new URL(invite.url).hash+'&step=3');
  await family.getByText('Pilot event',{exact:true}).waitFor();
  await family.locator('.benefit-group').filter({hasText:'Pending approval'}).getByText(/20%/).waitFor();
  assert.ok(await family.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
  await family.click('button[data-step="2"]');
  const form = family.locator('#founding-auth-form');
  for (const [key,value] of Object.entries({name:'Pilot family',email:'family@example.test',password,coupon:invite.invite_coupon,mobile:'9000011111',locality:'Gurugram'})) {
    await form.locator('[name="'+key+'"]').fill(value);
  }
  await form.locator('[type=checkbox]').check();
  await form.locator('button[type=submit]').click();
  await family.locator('.member-id-code').filter({hasText:'GS-001'}).waitFor();
  await family.click('a[href="/#dashboard"]');
  await family.getByRole('link',{name:'Founding 100 membership'}).click();
  await family.getByText('Pilot event',{exact:true}).waitFor();
  const edit = admin.locator('.benefit-edit').filter({hasText:'Pilot event'});
  await edit.locator('summary').click();
  await edit.locator('select').selectOption('hidden');
  await edit.locator('button').click();
  await admin.getByText('Pilot event saved as hidden.').waitFor();
  await family.reload();
  await family.getByText('Confirmed benefits').waitFor();
  assert.equal(await family.getByText('Pilot event').count(),0);
  // The team adds a family who hasn't registered online.
  await admin.click('[data-founding-add]');
  const add = admin.locator('[data-founding-add-form]');
  assert.equal(await add.locator('option[value="1"]').count(), 0, 'GS-001 is taken');
  await add.locator('[name=id]').selectOption('2');
  await add.locator('[name=name]').fill('Neha Kulkarni');
  await add.locator('[name=mobile]').fill('9000011111');
  await add.locator('[name=locality]').fill('Sector 49');
  await add.locator('[name=agreed]').check();
  await add.locator('[type=submit]').click();
  await add.getByText('already belongs to GS-001').waitFor();
  if (process.env.SHOTS) await admin.screenshot({path:process.env.SHOTS + '/add-family.png'});
  await add.locator('[name=mobile]').fill('98200 00001');
  await add.locator('[type=submit]').click();
  await admin.getByText('Neha Kulkarni added as GS-002.').waitFor();
  const added = admin.locator('.invitation-row').filter({hasText:'Added by our team'});
  await added.getByText('Neha Kulkarni').first().waitFor();
  if (process.env.SHOTS) await added.screenshot({path:process.env.SHOTS + '/added.png'});
  admin.once('dialog', dialog => dialog.accept());
  await added.locator('[data-founding-release]').click();
  await admin.getByText('Slot 002 released.').waitFor();
  assert.equal(await admin.getByText('Added by our team').count(), 0);
  console.log('Benefit publishing, invitation, GS-001 enrollment, returning member and hiding passed');
} finally {
  await browser?.close();
  server.closeAllConnections();
  server.close();
}
