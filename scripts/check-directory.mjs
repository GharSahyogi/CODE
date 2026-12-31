// Browser check: a family finds someone in the staff directory, asks for them, and the team and the professional see it.
import assert from 'node:assert/strict';
import {start} from './harness.mjs';

const {base,errors,session,professional,publishPlan,settled,section,stop} = await start();
try {
  const admin = await session('admin','admin');
  await publishPlan(admin);
  await publishPlan(admin,{name:'Long dinners', visit_minutes:90, price:12000});
  const people = {};
  for (const [name,days] of [['Asha Pillai',['mon','tue','wed','thu','fri']],['Rakesh Kumar',['sat','sun']],['Meena Joshi',[]]]) {
    people[name] = await professional(admin,name,{days,periods:days.length ? ['evening'] : []});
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
    await card.getByRole('button',{name:'Choose Asha Pillai'}).click();
    await page.getByRole('heading',{level:1,name:'Subscribe with Asha Pillai'}).waitFor();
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
    await form.locator('.consent input, [type=checkbox][required]').check();
    await form.locator('[type=submit]').click();
    await form.getByText('Asha Pillai serves Baner and Aundh in Pune. Enter one of those areas').waitFor();
    await settled(page,'mismatch');
    await form.locator('[name=locality]').fill('Baner');
    if (width === 360) await form.locator('[type=submit]').click();
    else {
      // The choice can be handed back to the team without losing the form.
      await page.getByRole('button',{name:'Let our team choose instead'}).click();
      await page.getByRole('heading',{level:1,name:'Subscribe'}).waitFor();
      assert.equal(await form.locator('[name=professional]').count(),0);
      assert.equal(await form.locator('.error').isVisible(),false);
      assert.equal(await form.locator('[name=schedule]').inputValue(),'Mondays, 6 pm');
      await settled(page,'team-chooses');
      await form.locator('[type=submit]').click();
    }
    const request = page.locator('.request-entry');
    await request.getByText(width === 360 ? 'We’re checking whether Asha Pillai is free for you.' : 'We’re finding a professional for your days and area.').waitFor();
    assert.equal(await request.getByText('Professional you chose').count(),width === 360 ? 1 : 0);
    await settled(page,'activity');
  }
  await admin.page.goto(base+'/#dashboard');
  await section(admin,'Requests');
  const asked = admin.page.locator('[data-operations-panel=Requests] .row').filter({hasText:'Asked for'});
  assert.match(await asked.locator('select option:checked').innerText(),/^Asha Pillai \(asked for\)/);
  await settled(admin.page,'admin');
  await asked.getByRole('button',{name:'Ask this professional'}).click();
  await asked.getByText('Asking a professional',{exact:true}).waitFor();
  const {page} = people['Asha Pillai'];
  await page.goto(base+'/#dashboard');
  await page.getByText('This family asked for you.').waitFor();
  await settled(page,'professional');
  // The professional shares open times; a family picks one and the team connects them.
  await page.getByRole('button',{name:'Share my open times'}).click();
  await page.getByRole('button',{name:'Stop sharing open times'}).waitFor();
  await settled(page,'sharing-times');
  const {page:phone} = await session('Booking Family','family',360);
  await phone.goto(base+'/#dashboard');
  await phone.locator('.family-nav [data-action=directory]').click();
  await phone.getByText('Only people free on certain days').click();
  await phone.locator('.directory-days label.pick',{hasText:'Sat'}).click();
  await phone.locator('.directory-card').filter({hasText:'Asha Pillai'}).waitFor({state:'detached'});
  await settled(phone,'directory-by-day');
  await phone.locator('.directory-days label.pick',{hasText:'Sat'}).click();
  await phone.getByRole('button',{name:'Choose Asha Pillai'}).click();
  const wanted = phone.locator('form[data-api=requirements]');
  // The first time on the last day: near the end of someone's hours, a longer plan wouldn't fit.
  const slot = wanted.locator('.open-times [role=group]').last().locator('.open-time').first();
  const chosen = await slot.locator('input').getAttribute('value');
  await slot.click();
  await wanted.locator('.plan-choice label').nth(1).click();
  await wanted.locator('.open-times').getByText('Open times for the next two weeks').waitFor();
  await phone.waitForLoadState('networkidle');
  assert.equal(await wanted.locator('.open-time input:checked').getAttribute('value'),chosen,'the choice survives a change of plan');
  await wanted.locator('[name=locality]').fill('Baner');
  await wanted.locator('[name=schedule]').fill('One evening');
  await wanted.locator('[type=checkbox][required]').check();
  await settled(phone,'open-times');
  await wanted.locator('[type=submit]').click();
  await phone.getByText('First visit wanted').waitFor();
  await settled(phone,'visit-wanted');
  assert.deepEqual(errors,[]);
  console.log('Finding, requesting and introducing a chosen professional passed');
} finally { await stop(); }
