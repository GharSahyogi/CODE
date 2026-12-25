// Browser check: Google, Apple and mobile number sign-in, with stand-ins for the companies' own pages and servers.
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { start } from './harness.mjs';

const key = generateKeyPairSync('ec', {namedCurve:'P-256'}).privateKey.export({type:'pkcs8', format:'pem'});
const people = {};
const nonces = {};
globalThis.fetch = async (url, {body}) => {
  const provider = String(url).includes('google') ? 'google' : 'apple';
  const form = Object.fromEntries(body);
  const claims = {iss:provider === 'google' ? 'https://accounts.google.com' : 'https://appleid.apple.com', aud:form.client_id, exp:Date.now() / 1000 + 600, nonce:nonces[provider], email_verified:true, ...people[provider]};
  return Response.json({id_token:`x.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.x`});
};
const site = await start({GOOGLE_CLIENT_ID:'google-id', GOOGLE_CLIENT_SECRET:'secret', APPLE_CLIENT_ID:'in.example.web', APPLE_TEAM_ID:'T', APPLE_KEY_ID:'K', APPLE_PRIVATE_KEY:key, SMS_PROVIDER:'stub'});
const {base, engine, errors, page, session, settled, nothingCovered, stop} = site;
process.env.PUBLIC_ORIGIN = base;
const {smsProvider} = await import('../src/sms.mjs');
const code = () => smsProvider().outbox.at(-1).code;

// Google redirects back. Apple posts a form from its own site.
async function stand(tab) {
  await tab.route('https://accounts.google.com/**', route => {
    const asked = new URL(route.request().url()).searchParams;
    nonces.google = asked.get('nonce');
    const back = `${asked.get('redirect_uri')}?${new URLSearchParams(people.google.cancel ? {error:'access_denied', state:asked.get('state')} : {code:'c', state:asked.get('state')})}`;
    // Safari's engine can't be given a redirect here, so the page moves on by itself.
    return route.fulfill({contentType:'text/html', body:`<script>location.replace(${JSON.stringify(back)})</script>`});
  });
  await tab.route('https://appleid.apple.com/**', route => {
    const asked = new URL(route.request().url()).searchParams;
    nonces.apple = asked.get('nonce');
    const user = JSON.stringify({name:{firstName:'Ravi', lastName:'Kumar'}}).replaceAll('"', '&quot;');
    return route.fulfill({contentType:'text/html', body:`<form method="post" action="${asked.get('redirect_uri')}"><input name="code" value="c"><input name="state" value="${asked.get('state')}"><input name="user" value="${user}"></form><script>document.forms[0].submit()</script>`});
  });
  return tab;
}
const open = async (tab, tabName) => {
  await tab.goto(base + '/#founding-signin');
  await tab.reload();
  const dialog = tab.locator('#auth-dialog');
  await dialog.getByRole('button', {name:'Continue with Google'}).waitFor();
  if (tabName) await dialog.getByRole('button', {name:tabName}).click();
  return dialog;
};
const who = async tab => (await (await tab.request.get(base + '/api/v1/session')).json()).user;
try {
  // Someone new, with Google, on a phone.
  people.google = {sub:'g1', email:'meera@gmail.com', name:'Meera Shah'};
  const meera = await stand(await page(360));
  let dialog = await open(meera);
  await settled(meera, 'sign-in-ways', {full:false});
  people.google.cancel = true;
  await dialog.getByRole('button', {name:'Continue with Google'}).click();
  await meera.getByText('Sign-in was cancelled.').waitFor();
  delete people.google.cancel;
  await meera.locator('#auth-dialog').getByRole('button', {name:'Continue with Google'}).click();
  dialog = meera.locator('#auth-dialog');
  await dialog.getByRole('heading', {name:'Create your account'}).waitFor();
  assert.equal(await dialog.locator('[name=name]').inputValue(), 'Meera Shah');
  await settled(meera, 'sign-in-finish', {full:false});
  await nothingCovered(meera, '#auth-dialog form', 'finish');
  await dialog.getByLabel('I consent').check();
  await dialog.getByRole('button', {name:'Create account'}).click();
  await dialog.waitFor({state:'detached'});
  assert.deepEqual([(await who(meera)).role, (await who(meera)).email], ['family', 'meera@gmail.com']);
  assert.equal(new URL(meera.url()).hash, '');

  // Apple, which posts back from its own site. Safari's engine refuses that from a secure page to this test's
  // plain address, so there it is covered by sign-in.test.mjs instead.
  if (engine !== 'webkit') {
    people.apple = {sub:'a1', email:'x1@privaterelay.appleid.com'};
    const ravi = await stand(await page(1440));
    dialog = await open(ravi, 'Join as professional');
    await dialog.getByRole('button', {name:'Continue with Apple'}).click();
    await ravi.getByRole('heading', {name:'Create your account'}).waitFor();
    assert.deepEqual([await ravi.locator('#auth-dialog [name=name]').inputValue(), await ravi.locator('#auth-dialog [name=role]').inputValue()], ['Ravi Kumar', 'professional']);
    await ravi.getByLabel('I consent').check();
    await ravi.getByRole('button', {name:'Create account'}).click();
    await ravi.getByRole('heading', {name:'Welcome, Ravi Kumar'}).waitFor();
  }

  // A mobile number, in Hindi.
  const sunita = await page(360);
  await sunita.goto(base + '/?lang=hi');
  await sunita.goto(base + '/#founding-signin');
  await sunita.getByRole('button', {name:'मोबाइल नंबर से जारी रखें'}).click();
  await sunita.locator('[name=phone]').fill('98200 11111');
  await sunita.getByRole('button', {name:'SMS से कोड भेजें'}).click();
  await sunita.locator('[name=code]').waitFor(); // The code has been sent by now.
  await sunita.locator('[name=code]').fill(code() === '000000' ? '111111' : '000000');
  await sunita.getByRole('button', {name:'आगे बढ़ें'}).click();
  await sunita.locator('#auth-dialog .error').waitFor();
  await settled(sunita, 'sign-in-code-hindi', {full:false});
  assert.doesNotMatch(await sunita.locator('#auth-dialog').innerText(), /[A-Za-z]{4,}/, 'all in Hindi');
  await sunita.locator('[name=code]').fill(code());
  await sunita.getByRole('button', {name:'आगे बढ़ें'}).click();
  await sunita.locator('#auth-dialog [name=name]').fill('Sunita');
  assert.doesNotMatch((await sunita.locator('#auth-dialog').innerText()).replace(/GharSahyogi/g, ''), /[A-Za-z]{4,}/, 'all in Hindi');
  await sunita.locator('#auth-dialog [name=consent]').check();
  await sunita.locator('#auth-dialog [type=submit]').click();
  await sunita.locator('#auth-dialog').waitFor({state:'detached'});
  assert.equal((await who(sunita)).phone, '+919820011111');

  // Someone with a password adds Google and their number from the account page, then removes one.
  people.google = {sub:'g2', email:'old.friend@gmail.com'};
  const old = await session('Old Friend', 'family', 1440);
  await stand(old.page);
  await old.post('account/phone', {phone:'9820022222'});
  const account = async () => { await old.page.goto(base + '/help'); await old.page.goto(base + '/'); await old.page.getByRole('button', {name:'Account', exact:true}).first().click(); await old.page.locator('.account-security-details summary').first().click(); return old.page.locator('.panel', {has:old.page.getByRole('heading', {name:'Ways to sign in'})}); };
  let ways = await account();
  await ways.locator('[data-connect=google] [name=password]').fill('Local-browser-test-123');
  await ways.getByRole('button', {name:'Add Google'}).click();
  await old.page.getByText('Added. You can sign in this way from now on.').waitFor();
  ways = await account();
  await ways.getByText('old.friend@gmail.com').waitFor();
  await ways.locator('[data-api="account/phone/send-code"] [name=password]').fill('Local-browser-test-123');
  await ways.getByRole('button', {name:'Text me a code'}).click();
  await old.page.getByText('Code sent. Check your messages.').waitFor();
  await ways.locator('[name=code]').fill(code());
  await ways.getByRole('button', {name:'Confirm number'}).click();
  await old.page.getByText('Confirmed. You can sign in with your number now.').waitFor();
  ways = await account();
  await ways.getByText('You can sign in with').waitFor();
  await settled(old.page, 'sign-in-account');
  await ways.getByRole('button', {name:'Remove Google'}).click();
  await old.page.getByText('Removed.').waitFor();
  assert.equal((await old.get('account/sign-in')).google, null);
  assert.deepEqual(errors, []);
  console.log(`Signing in: Google, ${engine === 'webkit' ? '' : 'Apple, '}a mobile number in Hindi, and adding and removing them.`);
} finally { await stop(); }
