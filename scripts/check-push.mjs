// Browser check: turning notifications on and off, what a push shows, and the page seen without a connection.
// The browser's push service is replaced, so nothing leaves this machine.
import assert from 'node:assert/strict';
import {createECDH,randomBytes} from 'node:crypto';
import {start} from './harness.mjs';

const {base,engine,errors,session,professional,settled,stop} = await start();
try {
  const admin = await session('admin','admin');
  const cook = await professional(admin,'Asha Pillai');
  const family = await session('Meera Shah','family',390);
  const manifest = await (await family.page.request.get(base+'/manifest.webmanifest')).json();
  for (const icon of manifest.icons) assert.equal((await family.page.request.get(base+icon.src)).status(),200,icon.src);

  if (engine === 'webkit') {
    await family.page.goto(base+'/#dashboard');
    await family.page.locator('.family-nav [data-action=account]').click();
    await family.page.getByText('Sign-in and security').click();
    // What it says depends on the build of this engine. It must say something, and signing out must still work.
    const section = family.page.locator('.panel').filter({has:family.page.getByRole('heading',{name:'Notifications on this device'})});
    assert.ok((await section.locator('p').innerText()).length > 20);
    await settled(family.page,'push-settings');
    await family.page.click('#toggle-menu');
    await family.page.click('#nav [data-action=logout]');
    await family.page.waitForFunction(() => !document.querySelector('#nav [data-action=logout]'));
  } else {
    const pair = createECDH('prime256v1');
    const keys = {p256dh:pair.generateKeys('base64url'),auth:randomBytes(16).toString('base64url')};
    const {page} = cook;
    await page.context().grantPermissions(['notifications'],{origin:base});
    await page.addInitScript(({p256dh,auth}) => {
      const bytes = text => Uint8Array.from(atob(text.replace(/-/g,'+').replace(/_/g,'/')),letter => letter.charCodeAt(0)).buffer;
      let current = sessionStorage.getItem('fake-push') ? make(null) : null;
      function make(key) {
        return {endpoint:'https://fcm.googleapis.com/fcm/send/browser-check',options:{applicationServerKey:key},getKey:name => bytes({p256dh,auth}[name]),
          unsubscribe:async () => { current = null; sessionStorage.removeItem('fake-push'); return true; }};
      }
      PushManager.prototype.getSubscription = async () => current;
      PushManager.prototype.subscribe = async options => { if (sessionStorage.getItem('stall')) await new Promise(() => {}); sessionStorage.setItem('fake-push','1'); return current = make(options.applicationServerKey.buffer); };
    },keys);
    await page.goto(base+'/#dashboard');
    await page.getByRole('heading',{name:'Don’t miss a message'}).waitFor();
    await settled(page,'push-invitation');
    // The browser's own sign-up can stall. The person is told, and can try again.
    await page.evaluate(() => { sessionStorage.setItem('stall','1'); sessionStorage.setItem('push-patience','400'); });
    await page.getByRole('button',{name:'Turn on notifications'}).click();
    await page.getByText('This is taking longer than usual.').waitFor();
    await page.evaluate(() => { sessionStorage.removeItem('stall'); sessionStorage.removeItem('push-patience'); });
    await page.getByRole('button',{name:'Turn on notifications'}).click();
    await page.getByText('Notifications are on for this device.').waitFor();
    assert.equal(await page.locator('.push-invitation').count(),0);

    // A push arrives while the site is open, then the person presses it.
    const cdp = await page.context().newCDPSession(page);
    let registration;
    cdp.on('ServiceWorker.workerRegistrationUpdated',event => { registration = event.registrations.find(item => item.scopeURL === base+'/') ?? registration; });
    await cdp.send('ServiceWorker.enable');
    for (let i = 0; i < 120 && !registration; i++) await page.waitForTimeout(50);
    assert.ok(registration,'the background worker is registered');
    // Records what the worker shows. The system's own list of visible notifications is not dependable under load.
    let worker;
    for (let i = 0; i < 120 && !worker; i++) { worker = page.context().serviceWorkers().find(item => item.url() === base+'/sw.js'); if (!worker) await page.waitForTimeout(50); }
    await worker.evaluate(() => {
      self.seen = [];
      const show = ServiceWorkerRegistration.prototype.showNotification;
      ServiceWorkerRegistration.prototype.showNotification = function (title,options) { self.seen.push({title,body:options.body,url:options.data.url}); return show.call(this,title,options); };
    });
    const deliver = async data => {
      const before = await worker.evaluate(() => self.seen.length);
      await cdp.send('ServiceWorker.deliverPushMessage',{origin:base,registrationId:registration.registrationId,data});
      for (let i = 0; i < 120; i++) { const seen = await worker.evaluate(() => self.seen); if (seen.length > before) return seen.at(-1); await page.waitForTimeout(50); }
      assert.fail('the push showed nothing');
    };
    assert.deepEqual(await deliver(JSON.stringify({title:'GharSahyogi',body:'A family chose you from the directory.',url:'/#updates',tag:'direct_request'})),
      {title:'GharSahyogi',body:'A family chose you from the directory.',url:'/#updates'});
    assert.equal((await deliver('not json')).body,'You have a new update.','something is always shown, and nothing breaks');
    // Pressing it closes it and opens Updates in the window that is already there.
    const press = url => worker.evaluate(async target => {
      let closed = false;
      let work = Promise.resolve();
      const event = new Event('notificationclick');
      Object.defineProperties(event,{notification:{value:{close() { closed = true; },data:{url:target}}},waitUntil:{value:promise => { work = promise; }}});
      self.dispatchEvent(event);
      await work.catch(() => {}); // Only a real press may bring a window to the front.
      return closed;
    },url);
    assert.equal(await press('/#updates'),true);
    await page.getByRole('heading',{level:1,name:'Updates'}).waitFor();
    const windows = page.context().pages().length;
    await press('https://elsewhere.test/#updates');
    assert.equal(page.context().pages().length,windows,'a notification only ever opens this site');

    // Account shows the state, and turning it off or signing out stops it.
    await page.click('#toggle-menu');
    await page.click('#nav [data-action=account]');
    await page.getByRole('button',{name:'Turn off on this device'}).waitFor();
    await settled(page,'push-settings');
    await page.getByRole('button',{name:'Turn off on this device'}).click();
    await page.getByRole('button',{name:'Turn on notifications'}).click();
    await page.getByText('This device gets a notification for each update.').waitFor();
    await cook.post('push/test',{endpoint:'https://fcm.googleapis.com/fcm/send/someone-else'},404);
    await page.click('#toggle-menu');
    // Even if the browser's notification service hangs, signing out goes ahead.
    await page.evaluate(() => { PushManager.prototype.getSubscription = () => new Promise(() => {}); });
    await page.click('#nav [data-action=logout]');
    await page.waitForFunction(() => !document.querySelector('#nav [data-action=logout]'));
    assert.equal((await page.request.get(base+'/api/v1/push/key')).status(),401);
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('notifications') || '{}').user),undefined,'the next person on this device gets nothing');

    // Without a connection, people see why instead of a browser error.
    await family.page.goto(base+'/#dashboard');
    await family.page.getByRole('button',{name:'Not now'}).click();
    await family.page.evaluate(() => navigator.serviceWorker.ready);
    await family.page.waitForFunction(() => navigator.serviceWorker.controller);
    await family.page.context().setOffline(true);
    await family.page.goto(base+'/services');
    await family.page.getByRole('heading',{name:'You’re offline'}).waitFor();
    await settled(family.page,'offline');
    await family.page.context().setOffline(false);
    await family.page.getByRole('link',{name:'Try again'}).click();
    await family.page.getByRole('heading',{name:/^Welcome, /}).waitFor();
    assert.equal(await family.page.locator('.push-invitation').count(),0,'“Not now” is remembered');
  }
  assert.deepEqual(errors,[]);
  console.log('Notifications, the installable app and the offline page passed');
} finally { await stop(); }
