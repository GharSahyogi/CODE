// Browser check: a Monday-to-Friday cook is set up once, stays booked, changes days, and stops.
import assert from 'node:assert/strict';
import {start} from './harness.mjs';

const {base,errors,session,professional,connect,settled,nothingCovered,section,stop} = await start();
const dashboard = async tab => { await tab.goto(base + '/'); await tab.goto(base + '/#dashboard'); await tab.locator('#main > .workspace').waitFor(); };
const india = offset => new Date(Date.now() + offset * 86_400_000 + 330 * 60_000).toISOString().slice(0,10);
try {
  const admin = await session('admin','admin');
  const family = await session('Meera Shah','family',360);
  const asha = await professional(admin,'Asha Pillai',{},360);
  const {enquiry} = await connect(admin,family,asha);

  // The professional picks the days once. The family's own days are already chosen.
  await dashboard(asha.page);
  const form = asha.page.locator('form[data-api="routines/offer"]');
  await asha.page.getByText('Set regular days',{exact:true}).click();
  assert.equal(await form.locator('[name=days]:checked').count(),5);
  assert.equal(await form.locator('[name=time]').inputValue(),'18:00');
  await nothingCovered(asha.page,'form[data-api="routines/offer"]','Regular days');
  await form.locator('[name=duration_minutes]').fill('90');
  await settled(asha.page,'regular-form');
  await form.locator('[name=time]').fill('09:00');
  await form.locator('[type=submit]').click();
  await form.locator('.error').getByText('Choose days and a time that suit both weeks.').waitFor();
  await form.locator('[name=time]').fill('18:00');
  await form.locator('[type=submit]').click();
  await asha.page.getByText('Sent to the family.').waitFor();
  await asha.page.getByRole('heading',{name:'Waiting for the family'}).waitFor();
  await settled(asha.page,'regular-waiting');

  // The family accepts once, and four weeks are booked.
  await dashboard(family.page);
  await family.page.getByRole('heading',{name:'Regular visits for you to check'}).waitFor();
  await settled(family.page,'regular-offer');
  await family.page.getByRole('button',{name:'Accept these visits'}).click();
  await family.page.getByText('Your regular visits are booked.').waitFor();
  const booked = (await family.get('dashboard')).visits.filter(item => item.status === 'confirmed');
  assert.ok(booked.length >= 19 && booked.length <= 21,`${booked.length} visits`);
  await family.page.getByText(`${booked.length - 2} more booked visits until`).waitFor();
  assert.equal(await family.page.locator('.visit-card:visible').count(),2,'the month is folded away');
  await settled(family.page,'regular-family');

  // The team can see that nobody could step in for her.
  await admin.page.goto(base + '/#dashboard');
  const cover = await section(admin,'Cover');
  await cover.getByText('Nobody can step in on Mon evening, Tue evening, Wed evening, Thu evening, Fri evening, when families have regular visits.').waitFor();
  await cover.getByText('When they are free').click();
  assert.equal(await cover.locator('[data-alone]').count(),5);
  await settled(admin.page,'cover');

  // One day is cancelled. The rest stay, and the gap is shown.
  await family.page.locator('.visit-card').first().getByRole('button',{name:'Cancel visit'}).click();
  await family.page.getByText('Visit schedule updated.').waitFor();
  await family.page.getByText('No visit on these days:').waitFor();
  assert.equal((await family.get('dashboard')).visits.filter(item => item.status === 'confirmed').length,booked.length - 1);

  // An extra visit on top of the regular ones.
  let extra = 1; while (![1,2,3,4,5].includes(new Date(india(extra) + 'T00:00:00Z').getUTCDay())) extra++;
  await asha.post('visits/offer',{enquiry,start:india(extra + 7) + 'T19:30',duration_minutes:60});
  await dashboard(family.page);
  await family.page.getByRole('button',{name:'Add as an extra visit'}).click();
  await family.page.getByText('Visit schedule updated.').waitFor();
  assert.equal((await family.get('dashboard')).visits.filter(item => item.status === 'confirmed').length,booked.length);

  // The professional changes to three days, in place of the first five.
  await dashboard(asha.page);
  await asha.page.getByText('Set regular days',{exact:true}).click();
  for (const day of ['tue','thu']) await form.locator('label.pick').filter({has:asha.page.locator(`[value=${day}]`)}).click();
  await form.locator('[name=duration_minutes]').fill('90');
  await form.locator('[name=starts_on]').fill(india(14));
  await form.locator('[name=replaces]').selectOption({index:1});
  await form.locator('[type=submit]').click();
  await asha.page.getByText('Sent to the family.').waitFor();
  await dashboard(family.page);
  await family.page.getByText('This takes over from your visits on Mon, Tue, Wed, Thu, Fri, 6:00 pm – 7:30 pm.').waitFor();
  await family.page.getByRole('button',{name:'Accept these visits'}).click();
  await family.page.getByText('Your regular visits are booked.').waitFor();
  const {routines} = await family.get('dashboard');
  assert.deepEqual(routines.map(item => item.days.length),[5,3]);
  assert.equal(routines[0].ends_on,india(13));

  // The family sets a last day.
  const second = family.page.locator('[data-routines] .row').nth(1);
  await second.getByText('Stop these visits').click();
  await second.locator('[name=ends_on]').fill(india(20));
  await settled(family.page,'regular-stop');
  await second.getByRole('button',{name:'Save last day'}).click();
  await family.page.getByText('Last day saved.').waitFor();
  assert.ok((await family.get('dashboard')).visits.filter(item => item.status === 'confirmed').every(item => item.starts_at < Date.parse(india(21) + 'T00:00:00+05:30')));

  // For someone who prefers the phone, the team sends the suggestion.
  await admin.page.goto(base + '/help');
  await admin.page.goto(base + '/#dashboard');
  const area = await section(admin,'Introductions');
  await area.locator('[data-queue-filter]').filter({hasText:'Connected'}).last().click();
  await area.getByText('Stop these visits').or(area.getByText('Change the last day')).first().waitFor();
  await area.getByText('Set regular days',{exact:true}).click();
  const team = area.locator('form[data-api="routines/offer"]');
  for (const day of ['mon','tue','wed','thu']) await team.locator('label.pick').filter({has:admin.page.locator(`[value=${day}]`)}).click();
  await team.locator('[name=time]').fill('19:30');
  await team.locator('[name=duration_minutes]').fill('60');
  await team.locator('[name=agreed]').check();
  await settled(admin.page,'regular-team');
  await team.locator('[type=submit]').click();
  await admin.page.getByText('Sent to the family.').waitFor();
  assert.equal((await asha.get('notifications')).notifications[0].kind,'routine_offered_for_you');
  assert.deepEqual(errors,[]);
  console.log('Regular visits: suggested, accepted once, folded, one cancelled, one extra, changed, stopped, and sent by the team.');
} finally { await stop(); }
