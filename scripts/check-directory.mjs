// Browser check: a family finds someone in the staff directory, asks for them, and the team and the professional see it.
import assert from 'node:assert/strict';
import {start} from './harness.mjs';

const {base,errors,session,professional,settled,section,stop} = await start();
try {
  const admin = await session('admin','admin');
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
  await section(admin,'Requests');
  const asked = admin.page.locator('[data-operations-panel=Requests] .row').filter({hasText:'Asked for'});
  assert.match(await asked.locator('select option:checked').innerText(),/^Asha Pillai \(asked for\)/);
  await settled(admin.page,'admin');
  await asked.getByRole('button',{name:'Request introduction'}).click();
  await asked.getByText('Introduction requested',{exact:true}).waitFor();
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
  await phone.getByRole('button',{name:'Request Asha Pillai'}).click();
  const wanted = phone.locator('form[data-api=requirements]');
  const slot = wanted.locator('.open-time').nth(1);
  const chosen = await slot.locator('input').getAttribute('value');
  await slot.click();
  await wanted.locator('[name=duration_minutes]').fill('90');
  await wanted.locator('[name=duration_minutes]').blur();
  await wanted.locator('.open-times').getByText('Open times for the next two weeks').waitFor();
  await phone.waitForLoadState('networkidle');
  assert.equal(await wanted.locator('.open-time input:checked').getAttribute('value'),chosen,'the choice survives a change of length');
  await wanted.locator('[name=locality]').fill('Baner');
  await wanted.locator('[name=schedule]').fill('One evening');
  await wanted.locator('[name=budget]').fill('500');
  await wanted.locator('[name=budget_unit]').selectOption('visit');
  await wanted.locator('[type=checkbox][required]').check();
  await settled(phone,'open-times');
  await wanted.locator('[type=submit]').click();
  await phone.getByText('First visit wanted').waitFor();
  await settled(phone,'visit-wanted');
  assert.deepEqual(errors,[]);
  console.log('Finding, requesting and introducing a chosen professional passed');
} finally { await stop(); }
