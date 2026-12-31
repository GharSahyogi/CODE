import assert from 'node:assert/strict';
import { start } from './harness.mjs';

const { base, page, errors, settled, stop } = await start();
try {
  const tab = await page(1280);
  await tab.goto(base + '/');
  const click = selector => tab.locator(selector).first().click();
  const text = selector => tab.locator(selector).innerText();
  for (const [width,count] of [[1280,4],[1024,4],[768,2],[390,1]]) {
    await tab.setViewportSize({width,height:850});
    for (const selector of ['.service-cards','.review-list','.planner-services','.bento']) {
      const columns = await tab.locator(selector).evaluate(el => {
        const positions = [...el.children].filter(item=>item.tagName!=='LEGEND').map(item=>item.getBoundingClientRect().top);
        return positions.filter(top=>top===positions[0]).length;
      });
      assert.equal(columns,count,selector + ' at ' + width);
    }
    await settled(tab,'illustrated-home-' + width);
  }
  assert.equal(await tab.locator('[data-playing]').count(),0);
  await click('[data-show="cooking"]');
  assert.match(await text('[data-starting]'),/Prices coming soon/);
  const pick = (key,index) => click(`[data-pick="${key}"][data-index="${index}"]`);
  await pick('term',1);
  await pick('length',1);
  assert.match(await text('.quote'),/₹1,249/);
  await click('[data-preview]');
  assert.match(await text('#preview'),/₹1,499/);
  await settled(tab,'illustrated-terms');
  await tab.keyboard.press('Escape');
  await pick('service',1);
  await pick('kind',1);
  await pick('term',1);
  assert.match(await text('.quote'),/₹90,000/);
  await pick('service',3);
  await pick('kind',1);
  await pick('length',1);
  assert.match(await text('.quote'),/₹31,319/);
  await click('.big-steps [data-step="2"]');
  await click('[data-time="10"]');
  assert.match(await text('[data-simulator]'),/Saturday · 10 am/);
  await click('[data-role="pro"]');
  await click('[data-reset]');
  await click('[data-time="9"]');
  assert.match(await text('[data-simulator]'),/Saturday · 9 am/);
  await click('[data-role="family"]');
  await tab.getByText('Cancel with notice',{exact:true}).click();
  await tab.locator('[data-notice]').fill('2026-12-30');
  assert.match(await text('[data-simulator] output'),/2027/);
  await click('.review-list summary');
  await settled(tab,'illustrated-checks');
  await tab.goto(base + '/services/cooking');
  await click('[data-preview]');
  await click('#preview [data-action]');
  await tab.locator('.auth-main').waitFor();
  // At the bottom of the page the sticky menu must leave the invitation readable.
  for (const lang of ['en','hi']) {
    await tab.goto(base + '/?lang=' + lang);
    for (const [width,height] of [[1425,731],[1280,720],[900,700],[390,844],[320,680]]) {
      await tab.setViewportSize({width,height});
      const layout = await tab.evaluate(async () => {
        await document.fonts.ready;
        window.scrollTo({top:document.documentElement.scrollHeight,behavior:'instant'});
        const bounds = selector => document.querySelector(selector).getBoundingClientRect();
        const footer = bounds('.site-footer');
        return {
          readable:bounds('.closing h2').top >= bounds('.header-row').bottom,
          flush:footer.left === 0 && footer.right === document.documentElement.clientWidth &&
            Math.abs(footer.top - bounds('.closing').bottom) < 1,
          fits:document.documentElement.scrollWidth <= innerWidth
        };
      });
      assert.deepEqual(layout,{readable:true,flush:true,fits:true},lang + ' footer at ' + width);
    }
  }
  assert.deepEqual(errors,[]);
  console.log('Illustrations, responsive grids, prices, dashboard preview and waiting list handoff passed');
} finally { await stop(); }
