// Choosing an area by position. The name lookup is answered here, so nothing leaves this computer.
import assert from 'node:assert/strict';
import { start } from './harness.mjs';
const {base, errors, page, settled, stop} = await start();
try {
  await Promise.all([360, 1440].map(async width => {
    const tab = await page(width);
    const context = tab.context();
    const status = tab.locator('#location-status'), input = tab.locator('#locality');
    const pressed = () => tab.locator('#city-list [aria-pressed=true]').allTextContents();
    let reply = {city:'Pune', locality:'Baner', label:'Baner, Pune, 411001'}, asked = 0;
    await tab.route('**/api/v1/area/find', async route => { asked++; await (reply ? route.fulfill({json:reply}) : route.fulfill({status:503, json:{error:'Down'}})); });
    await context.grantPermissions(['geolocation'], {origin:base});
    await context.setGeolocation({latitude:18.559, longitude:73.787, accuracy:40});
    await tab.goto(base + '/');
    await tab.locator('#choose-location').click();
    await status.getByText('We found Baner, Pune, 411001.').waitFor();
    assert.equal(await input.inputValue(), 'Baner', 'filled without pressing anything');
    assert.deepEqual(await pressed(), ['Pune']);
    await settled(tab, 'location-found', {full:false});
    await tab.locator('#save-location').click();
    assert.match(await tab.locator('#choose-location').textContent(), /Baner/);

    // A saved locality is kept until asked. A rough position names only the city, even when the lookup is down.
    await tab.locator('#choose-location').click();
    assert.equal(asked, 1);
    reply = null;
    await context.setGeolocation({latitude:12.97, longitude:77.59, accuracy:9000});
    await tab.locator('#detect-location').click();
    await status.getByText('Bengaluru detected.').waitFor();
    assert.deepEqual([await input.inputValue(), await pressed()], ['', ['Bengaluru']]);
    await tab.locator('#clear-location').click();

    // What someone types while it is looking wins.
    await tab.unroute('**/api/v1/area/find');
    let release;
    const held = new Promise(resolve => { release = resolve; });
    await tab.route('**/api/v1/area/find', async route => { await held; await route.fulfill({json:{city:'Pune', locality:'Baner', label:'Baner'}}); });
    const sent = tab.waitForRequest('**/api/v1/area/find');
    await tab.locator('#choose-location').click();
    await sent;
    await input.fill('Aundh');
    const done = tab.waitForResponse('**/api/v1/area/find');
    release();
    await done;
    await tab.waitForFunction(() => !document.querySelector('#detect-location').disabled);
    assert.equal(await input.inputValue(), 'Aundh');
    await context.close();
  }));
  assert.deepEqual(errors, []);
  console.log('Location checks passed');
} finally { await stop(); }
