// Browser check: someone without an email joins with a link, and the two sides of a booked visit can find each other.
import assert from 'node:assert/strict';
import {start} from './harness.mjs';

const {base,errors,page,session,professional,connect,settled,nothingCovered,section,stop} = await start();
const dashboard = async tab => { await tab.goto(base + '/'); await tab.goto(base + '/#dashboard'); await tab.locator('#main > .workspace').waitFor(); };
try {
  const admin = await session('admin','admin');
  await admin.page.goto(base + '/#dashboard');

  // The team speaks to a cook who has no email, and makes a link in Hindi.
  let area = await section(admin,'Invite people');
  await area.locator('[name=name]').fill('Lata Devi');
  await area.locator('[name=phone]').fill('98222 22222');
  await area.getByRole('button',{name:'Create link'}).click();
  const message = await admin.page.locator('.shown-once li').innerText();
  assert.match(message,/^नमस्ते Lata Devi, यह GharSahyogi है।/);
  await settled(admin.page,'reach-link',{full:false});
  await admin.page.getByRole('button',{name:'I’ve saved this'}).click();
  await area.getByRole('heading',{name:'Links not opened yet'}).waitFor();
  await settled(admin.page,'reach-people');
  const link = new URL(message.match(/https:\S+/)[0]);

  // She opens it on her phone, agrees, and is in: no email and no password.
  const phone = await page(360);
  await phone.goto(base + link.pathname + link.search + link.hash);
  await phone.getByRole('heading',{name:'अपना प्रोफ़ेशनल अकाउंट बनाएँ'}).waitFor();
  assert.equal(await phone.evaluate(() => location.hash + location.search),'','the link does not stay in the address bar');
  assert.equal(await phone.locator('#auth-dialog [name=name]').inputValue(),'Lata Devi');
  await settled(phone,'reach-join',{full:false});
  await phone.locator('#auth-dialog .consent input').check();
  await phone.locator('#auth-dialog [type=submit]').click();
  await phone.getByRole('heading',{name:'नमस्ते, Lata Devi'}).waitFor();
  await phone.locator('#toggle-menu').click();
  await phone.locator('#nav [data-action=account]').click();
  await phone.getByRole('heading',{name:'ईमेल जोड़ें'}).waitFor();
  assert.equal(await phone.locator('form[data-api="account/phone"] [name=phone]').inputValue(),'+91 98222 22222');
  assert.equal(await phone.locator('form[data-api="account/password"]').count(),0);
  await settled(phone,'reach-link-account');
  // The same link does nothing the second time.
  const again = await page(360);
  await again.goto(base + link.pathname + link.search + link.hash);
  await again.getByText('यह लिंक पुराना हो गया या इस्तेमाल हो चुका है।').waitFor();

  // She changes phones: a new link signs the old one out.
  await admin.page.locator('.operations-sidebar [data-operations-section="Reports"]').click();
  area = await section(admin,'Invite people');
  await area.getByRole('button',{name:'Make a new sign-in link'}).click();
  const second = new URL((await admin.page.locator('.shown-once li').innerText()).match(/https:\S+/)[0]);
  await admin.page.getByRole('button',{name:'I’ve saved this'}).click();
  await again.goto(base + '/help');
  await again.goto(base + second.pathname + second.search + second.hash);
  await again.getByText('इस डिवाइस पर Lata Devi के नाम से साइन इन करें।').waitFor();
  await settled(again,'reach-sign-in',{full:false});
  await again.locator('#auth-dialog [type=submit]').click();
  await again.getByRole('heading',{name:'नमस्ते, Lata Devi'}).waitFor();
  await phone.goto(base + '/how-it-works');
  await phone.locator('#toggle-menu').click();
  await phone.locator('#nav [data-action=login]').waitFor();

  // A family gives a number with a request.
  const family = await session('Meera Shah','family',360);
  const asha = await professional(admin,'Asha Pillai',{},360);
  await family.page.goto(base + '/services/cooking');
  await family.page.locator('.hero-request').click();
  const form = family.page.locator('form[data-api=requirements]');
  await nothingCovered(family.page,'form[data-api=requirements]','The request form');
  // Taps the visible day or time, as a person does.
  const pick = value => form.locator('label.pick').filter({has:family.page.locator(`[value=${value}]`)}).click();
  await form.locator('[name=phone]').fill('12');
  await form.locator('[name=city]').selectOption('pune');
  await form.locator('[name=locality]').fill('Baner');
  for (const day of ['mon','tue','wed','thu','fri']) await pick(day);
  await pick('evening');
  assert.equal(await form.locator('input[data-multi]:checked').count(),6);
  await form.locator('[name=schedule]').fill('Weekdays, 6 pm');
  await form.locator('[name=budget]').fill('9000');
  await form.locator('[name=budget_unit]').selectOption('month');
  await form.locator('.consent input').check();
  await settled(family.page,'reach-request');
  await form.locator('[type=submit]').click();
  await form.locator('.error').getByText('Enter a mobile number, such as 98765 43210.').waitFor();
  await form.locator('[name=phone]').fill('98123 45678');
  await form.locator('[type=submit]').click();
  await family.page.getByText('Request submitted.').waitFor();
  await family.post('requirements/cancel',{id:(await family.get('dashboard')).requirements[0].id});
  area = await section(admin,'Requests');
  await area.getByRole('link',{name:'+91 98123 45678'}).first().waitFor();

  // A visit is booked. The family is asked where to come, and the professional can then see it.
  const {enquiry} = await connect(admin,family,asha);
  const day = new Date(Date.now() + 8 * 86_400_000 + 330 * 60_000);
  while (![1,2,3].includes(day.getUTCDay())) day.setUTCDate(day.getUTCDate() + 1);
  await asha.post('visits/offer',{enquiry,start:day.toISOString().slice(0,10) + 'T18:00',duration_minutes:60,weeks:2});
  const offers = (await family.get('dashboard')).visits.filter(item => item.status === 'offered');
  await family.post('visits/confirm',{id:Math.min(...offers.map(item => item.id)),weeks:2});
  await dashboard(asha.page);
  await asha.page.getByText('The family hasn’t added the address yet.').first().waitFor();
  await settled(asha.page,'reach-no-address');
  await dashboard(family.page);
  const place = family.page.locator('[data-place-panel]');
  await place.getByRole('heading',{name:'Where should they come?'}).waitFor();
  assert.equal(await place.locator('form[data-api="visits/place"]').count(),1,'asked once for a weekly visit');
  await settled(family.page,'reach-where');
  await place.locator('[name=address]').fill('Flat 12, Example Towers\nBaner Road');
  await place.locator('[name=directions]').fill('Ring the top bell');
  await place.locator('[name=sharePhone]').check();
  await place.locator('[type=submit]').click();
  await family.page.getByText('Address saved.').waitFor();
  await family.page.getByRole('heading',{name:'Address for your visits'}).waitFor();
  await settled(family.page,'reach-address-saved');
  await dashboard(asha.page);
  assert.equal(await asha.page.locator('.visit-place').count(),1,'the address is written out once for a weekly visit');
  await asha.page.getByText('Same address as your next visit.').waitFor();
  const card = asha.page.locator('.visit-place').first();
  assert.match(await card.innerText(),/Flat 12, Example Towers\nBaner Road/);
  await card.getByText('Ask for Meera Shah.').waitFor();
  assert.equal(await card.getByRole('link',{name:'+91 98123 45678'}).getAttribute('href'),'tel:+919812345678');

  // The professional adds a number, then chooses to show it.
  await asha.page.locator('.pro-side form[data-api="account/phone"] [name=phone]').fill('9876543210');
  await asha.page.locator('.pro-side form[data-api="account/phone"] [type=submit]').click();
  await asha.page.getByRole('button',{name:'Show my number for booked visits'}).click();
  await asha.page.getByText('Families with a booked visit can now see your number.').waitFor();
  await settled(asha.page,'reach-professional');
  await dashboard(family.page);
  await family.page.getByText('Call Asha Pillai:').first().waitFor();
  await settled(family.page,'reach-family');

  // The team sees both on the visit.
  await admin.page.goto(base + '/help');
  await admin.page.goto(base + '/#dashboard');
  area = await section(admin,'Visits');
  await area.getByText('Family: Meera Shah, ').first().waitFor();
  await settled(admin.page,'reach-team');
  area = await section(admin,'Business details');
  await area.locator('form').filter({hasText:'mobile number'}).locator('[name=phone]').check();
  await area.getByRole('button',{name:'Save booking rules'}).click();
  await admin.page.getByText('Booking rules saved.').waitFor();
  assert.deepEqual(errors,[]);
  console.log('Reaching people: joining and signing in with a link, numbers, the visit address, and what each side sees.');
} finally { await stop(); }
