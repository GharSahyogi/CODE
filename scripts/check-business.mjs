// Browser check: the administrator screens for running the business, on a phone and a desktop.
import assert from 'node:assert/strict';
import {password, start} from './harness.mjs';

const {base,errors,delivery,page,session,settled,section,stop} = await start();
try {
  const admin = await session('admin','admin');
  await admin.page.goto(base+'/#dashboard');

  // Team: invite a colleague, who joins from the link and then uses a sign-in code.
  let area = await section(admin,'Team');
  await area.locator('[name=email]').fill('colleague@example.test');
  await area.getByRole('button',{name:'Create invitation link'}).click();
  const link = await admin.page.locator('.shown-once li').innerText();
  await settled(admin.page,'team-invited',{full:false});
  await admin.page.getByRole('button',{name:'I’ve saved this'}).click();
  await area.getByText('colleague@example.test').waitFor();
  const phone = await page(390);
  await phone.goto(base+new URL(link).pathname+new URL(link).hash);
  await phone.locator('[name=name]').fill('Second Person');
  await phone.locator('[name=password]').fill(password);
  await settled(phone,'team-join',{full:false});
  await phone.getByRole('button',{name:'Create account'}).click();
  const signIn = async () => {
    await phone.locator('#auth-dialog [name=email]').fill('colleague@example.test');
    await phone.locator('#auth-dialog [name=password]').fill(password);
    await phone.locator('#auth-dialog form[data-api=login] [type=submit]').click();
  };
  await signIn();
  await phone.getByRole('heading',{name:'Operations dashboard'}).waitFor();
  const menu = async action => { await phone.click('#toggle-menu'); await phone.click(`#nav [data-action=${action}]`); };
  await menu('account');
  await phone.getByRole('button',{name:'Send code'}).click();
  await phone.getByText('Code sent. Check your email.').waitFor();
  await phone.locator('form[data-api="account/email/verify"] [name=code]').fill(delivery.outbox.at(-1).code);
  await phone.getByRole('button',{name:'Verify email'}).click();
  const codes = phone.locator('form[data-api="account/sign-in-code"]');
  await codes.locator('[name=password]').fill(password);
  await codes.getByRole('button',{name:'Turn on sign-in code'}).click();
  await phone.locator('.shown-once li').first().waitFor();
  assert.equal(await phone.locator('.shown-once li').count(),8);
  await settled(phone,'recovery-codes',{full:false});
  await phone.getByRole('button',{name:'I’ve saved this'}).click();
  await menu('logout');
  await phone.waitForURL(base+'/');
  await phone.click('#toggle-menu');
  await phone.locator('#nav [data-action=login]').first().click();
  await signIn();
  await phone.getByRole('heading',{name:'Enter your code'}).waitFor();
  await settled(phone,'sign-in-code',{full:false});
  await phone.locator('#auth-dialog [name=code]').fill(delivery.outbox.at(-1).code);
  await phone.locator('#auth-dialog form[data-api="login/code"] [type=submit]').click();
  await phone.getByRole('heading',{name:'Operations dashboard'}).waitFor();
  area = await section(admin,'Team');
  await area.getByText('Second Person').waitFor();
  await settled(admin.page,'team');

  assert.deepEqual(errors,[]);
  console.log('Team invitations and sign-in codes passed');
} finally { await stop(); }
