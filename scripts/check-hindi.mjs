// Browser check: families and professionals can do everything in Hindi, no English is left on their screens,
// and what people typed stays exactly as they wrote it.
import assert from 'node:assert/strict';
import {password, start} from './harness.mjs';

const {base,errors,delivery,page,session,professional,connect,settled,stop} = await start();

// Words that stay in English on a Hindi screen: names of things, codes, and places as people typed them.
const stays = /GharSahyogi|Founding 100|UPI(?: PIN| ID)?|UPI-0001|IST|GST|PIN|PDF|DELETE|iPhone|iPad|Chrome|Safari|Mac|Linux|Windows|Share|Add to Home Screen|English|GS\/[\d-]+\/\d+|[\w.]+@[\w.]+|#\d+|Baner|Aundh|Kothrud|Sector 56/g;
async function noEnglish(tab, name, extra = []) {
  const found = await tab.evaluate(() => {
    const left = [];
    const own = element => element.closest('[data-own],[translate="no"],script,style');
    const walk = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) if (!own(walk.currentNode.parentElement) && walk.currentNode.parentElement.localName !== 'textarea') left.push(walk.currentNode.data);
    for (const element of document.querySelectorAll('[placeholder],[aria-label],[title],[alt]')) {
      if (!own(element)) for (const name of ['placeholder','aria-label','title','alt']) left.push(element.getAttribute(name) ?? '');
    }
    return left;
  });
  const english = [...new Set(found.map(text => extra.reduce((rest,word) => rest.replaceAll(word,''),text.replace(stays,'')).replace(/\s+/g,' ').trim()))].filter(text => /[A-Za-z]{2}/.test(text));
  assert.deepEqual(english,[],name + ' still has English');
}
const dashboard = async tab => { await tab.goto(base + '/'); await tab.goto(base + '/#dashboard'); await tab.locator('#main > .workspace').waitFor(); };
const check = async (tab, name, extra) => { await noEnglish(tab,name,extra); await settled(tab,'hindi-' + name); };

try {
  const admin = await session('admin','admin');

  // Someone who reads Hindi finds the switch on the homepage, and it is remembered.
  const phone = await page(360);
  await phone.goto(base + '/');
  assert.equal(await phone.locator('html').getAttribute('lang'),'en');
  await phone.locator('.header-language').click();
  await phone.getByRole('heading',{name:'घर पर मदद, जिन दिनों ज़रूरत हो।'}).waitFor();
  await check(phone,'home');
  await phone.locator('.planner [value=mon]').uncheck({force:true});
  await phone.getByText('खाना बनाना: मंगलवार, बुधवार, गुरुवार और शुक्रवार, शाम।').waitFor();
  for (const [path,name] of [['/services','services'],['/services/elderly-care','service'],['/how-it-works','how'],['/join','join'],['/help','help'],['/terms','terms'],['/nothing-here','missing']]) {
    await phone.goto(base + path);
    await check(phone,name);
  }
  // Search understands Hindi, with or without the dots below letters.
  await phone.goto(base + '/services');
  await phone.locator('[data-catalogue-search] input').fill('बुजुर्ग');
  assert.equal(await phone.locator('[data-service-grid] > :visible').count(),1);

  // The area is stored under its real name, not the Hindi label.
  await phone.goto(base + '/');
  await phone.locator('#choose-location').click();
  await phone.getByRole('button',{name:'पुणे'}).click();
  await phone.locator('#locality').fill('Baner');
  await check(phone,'area');
  await phone.locator('#save-location').click();
  assert.deepEqual(await phone.evaluate(() => Object.values(localStorage).sort()),['Baner','Pune']);

  // Mistakes are explained in Hindi, and signing up brings the language to the account.
  await phone.locator('.planner [type=submit]').click();
  await check(phone,'sign-up');
  const dialog = phone.locator('#auth-dialog');
  await dialog.locator('[name=name]').fill('May Shah');
  await dialog.locator('[name=email]').fill('admin@example.test');
  await dialog.locator('[name=password]').fill(password);
  await dialog.locator('.consent input').first().check();
  await dialog.locator('form[data-api=register] [type=submit]').click();
  await dialog.getByText('इस ईमेल से पहले से अकाउंट है।').waitFor();
  await dialog.locator('[name=email]').fill('may.shah@example.test');
  await dialog.locator('form[data-api=register] [type=submit]').click();
  await phone.locator('form[data-api=requirements]').waitFor();
  await check(phone,'request-form');
  const get = async path => (await phone.request.get(base + '/api/v1/' + path)).json();
  const post = async (path,data = {}) => { const response = await phone.request.post(base + '/api/v1/' + path,{data}); assert.equal(response.status(),200,path + ': ' + await response.text()); return response.json(); };
  assert.equal((await get('session')).user.language,'hi');
  const family = {page:phone,get,post};

  // The form still sends the values the site understands.
  await phone.getByRole('button',{name:'सोम से शुक्र, शाम 4–8'}).click();
  assert.equal(await phone.locator('[name=schedule]').inputValue(),'सोम से शुक्र, शाम 4–8');
  await phone.locator('[name=budget]').fill('9000');
  await phone.locator('[name=budget_unit]').selectOption('month');
  await phone.locator('[name=details]').fill('Dinner for up to four. Request care');
  await phone.locator('form[data-api=requirements] .consent input').check();
  await phone.locator('form[data-api=requirements] [type=submit]').click();
  await phone.getByText('रिक्वेस्ट भेज दी गई।').waitFor();
  const [sent] = (await get('dashboard')).requirements;
  assert.deepEqual([sent.category,sent.city,sent.locality,sent.days,sent.periods,sent.budget_unit],['Cooking','pune','Baner',['mon','tue','wed','thu','fri'],['evening'],'month']);
  await phone.getByText('Dinner for up to four. Request care').waitFor();
  await check(phone,'activity');
  await post('requirements/cancel',{id:sent.id});

  // Directory, open times and an introduction.
  const asha = await professional(admin,'Asha Pillai',{},360);
  await asha.post('account/language',{language:'hi'});
  await asha.post('profile/openings',{enabled:true});
  await dashboard(phone);
  await phone.getByRole('heading',{name:'नमस्ते, May Shah'}).waitFor();
  await check(phone,'family-dashboard',['May Shah']);
  await phone.locator('.family-nav [data-action=directory]').click();
  await phone.getByText('Asha Pillai',{exact:true}).waitFor();
  await phone.locator('.directory-days summary').click();
  await check(phone,'directory',['Asha Pillai']);
  await phone.locator('[data-action="request-professional"]').click();
  await phone.locator('.open-time').nth(1).waitFor();
  await check(phone,'request-person',['Asha Pillai']);
  await phone.locator('[name=locality]').last().fill('Kothrud');
  await phone.locator('[name=days][value=mon]').check({force:true});
  await phone.locator('[name=periods][value=evening]').check({force:true});
  await phone.locator('[name=schedule]').fill('Evenings');
  await phone.locator('[name=budget]').fill('500');
  await phone.locator('[name=budget_unit]').selectOption('visit');
  await phone.locator('form[data-api=requirements] .consent input').check();
  await phone.locator('form[data-api=requirements] [type=submit]').click();
  await phone.locator('form[data-api=requirements] .error').getByText('Asha Pillai के काम के इलाके: Baner और Aundh, पुणे।').waitFor();
  await phone.locator('[name=locality]').last().fill('Baner');
  await phone.locator('.open-time').nth(1).click();
  await phone.locator('[name=details]').fill('No peanuts please');
  await phone.locator('form[data-api=requirements] [type=submit]').click();
  await phone.getByText('रिक्वेस्ट भेज दी गई।').waitFor();
  const request = (await get('dashboard')).requirements.find(item => item.status === 'submitted');
  await admin.post('admin/introduce',{id:request.id,professional:asha.id});

  // The professional signs in on a phone that has never been set to Hindi: the account remembers.
  const pro = asha.page;
  await dashboard(pro);
  await pro.getByRole('heading',{name:'नमस्ते, Asha Pillai'}).waitFor();
  await pro.getByRole('button',{name:'मंज़ूर है'}).waitFor();
  await pro.getByText('No peanuts please',{exact:true}).waitFor(); // Read before accepting.
  await check(pro,'professional-dashboard',['Asha Pillai','Evenings']);
  const [asked] = (await asha.get('dashboard')).enquiries;
  await asha.post('enquiries/respond',{id:asked.id,status:'accepted'});
  await dashboard(phone);
  await check(phone,'decision',['May Shah','Asha Pillai','Evenings']);
  await post('family/respond',{id:asked.id,status:'accepted'});
  await admin.post('admin/connect',{id:asked.id});

  // Visits: questions are asked in Hindi too.
  await dashboard(phone);
  await phone.getByText('पक्की',{exact:true}).waitFor();
  await check(phone,'visits',['May Shah','Asha Pillai','Evenings']);
  const question = phone.waitForEvent('dialog');
  await phone.getByRole('button',{name:'नया समय माँगें'}).click();
  assert.match((await question).message(),/^प्रोफ़ेशनल से दूसरा समय माँगें\?/);
  await phone.getByText('नया समय माँगा गया। अभी की विज़िट पक्की रहेगी।').waitFor();
  const day = new Date(Date.now() + 8 * 86_400_000 + 330 * 60_000);
  while (![1,2,3,4,5].includes(day.getUTCDay())) day.setUTCDate(day.getUTCDate() + 1);
  await asha.post('visits/offer',{enquiry:asked.id,start:day.toISOString().slice(0,10) + 'T18:00',duration_minutes:60,weeks:3});
  await dashboard(phone);
  await check(phone,'visit-offers',['May Shah','Asha Pillai','Evenings']);
  await dashboard(pro);
  await pro.locator('[data-time-off-panel]').waitFor();
  await check(pro,'professional-visits',['Asha Pillai','Evenings']);

  // The address and numbers for a booked visit.
  await phone.getByRole('heading',{name:'कहाँ आना है?'}).waitFor();
  await asha.post('account/phone',{phone:'9876543210'});
  await asha.post('profile/phone',{enabled:true});
  await post('account/phone',{phone:'9812345678'});
  await post('visits/place',{request:request.id,address:'Flat 12, Example Towers',directions:'Request care',sharePhone:true});
  await dashboard(phone);
  await phone.getByRole('heading',{name:'आपकी विज़िट का पता'}).waitFor();
  await phone.locator('[data-place-panel]').getByText('Request care',{exact:true}).waitFor();
  await phone.getByText('Asha Pillai को कॉल करें:').first().waitFor();
  assert.equal(await phone.locator('[data-place-panel] [name=address]').inputValue(),'Flat 12, Example Towers');
  await check(phone,'address',['May Shah','Asha Pillai','Evenings']);
  await dashboard(pro);
  await pro.getByText('इनसे मिलें: May Shah।').waitFor();
  await check(pro,'where-to-go',['Asha Pillai','May Shah','Evenings']);

  // Regular visits, suggested, accepted and folded away.
  await asha.post('routines/offer',{enquiry:asked.id,days:['mon'],time:'19:30',duration_minutes:60,starts_on:day.toISOString().slice(0,10)});
  await dashboard(pro);
  await pro.getByRole('heading',{name:'परिवार के जवाब का इंतज़ार'}).waitFor();
  await check(pro,'regular-suggested',['Asha Pillai','May Shah','Evenings']);
  await dashboard(phone);
  await phone.getByRole('heading',{name:'नियमित विज़िट का सुझाव'}).waitFor();
  await check(phone,'regular-offer',['May Shah','Asha Pillai','Evenings']);
  await phone.getByRole('button',{name:'ये विज़िट मंज़ूर हैं'}).click();
  await phone.getByText('आपकी नियमित विज़िट पक्की हो गईं।').waitFor();
  await check(phone,'regular-booked',['May Shah','Asha Pillai','Evenings']);

  // An agreement, a payment and its receipt.
  await admin.post('admin/settings/save',{key:'payments',upi_id:'example@bank',instructions:'Write your name with the payment.'});
  const today = new Date(Date.now() + 330 * 60_000).toISOString().slice(0,10);
  await admin.post('admin/agreements/offer',{enquiry:asked.id,title:'Weekday dinners',price:'9000',period:'month',visits:20,visit_minutes:90,notice_days:7,starts_on:today,includes:'Dinner for four\nTidying the kitchen',pay:'350',pay_unit:'visit'});
  await dashboard(phone);
  await phone.getByRole('heading',{name:'आपके पढ़ने के लिए एक समझौता'}).waitFor();
  await check(phone,'agreement',['May Shah','Asha Pillai','Evenings']);
  await phone.locator('[data-your-turn] form').first().locator('[type=submit]').click();
  await phone.getByText('समझौता मंज़ूर हो गया।').waitFor();
  const [agreement] = (await get('dashboard')).agreements;
  await phone.getByRole('button',{name:'UPI से ₹9,000 दें'}).click();
  await phone.locator('#pay-dialog').getByText('मैंने पैसे दे दिए').waitFor();
  await check(phone,'pay',['May Shah','Asha Pillai','Evenings']);
  await phone.locator('#pay-dialog .modal-close').click();
  await post('payments/tell',{agreement:agreement.id,amount:'9000',method:'upi',paid_on:today,reference:'UPI-0001'});
  await dashboard(phone);
  await phone.getByText('हम यह पेमेंट देख रहे हैं।').waitFor();
  await check(phone,'payments',['May Shah','Asha Pillai','Evenings']);
  const [payment] = (await get('dashboard')).agreements[0].payments;
  await admin.post('admin/payments/confirm',{id:payment.id});
  await dashboard(phone);
  await phone.locator('[data-action=receipt]').click();
  await phone.getByRole('heading',{name:'पेमेंट की रसीद'}).waitFor();
  await check(phone,'receipt');

  // Support and safety: people's own words are never changed.
  await post('support/create',{kind:'general',message:'Request care'});
  await post('safety/report',{kind:'behaviour',urgency:'standard',details:'Sign out'});
  await dashboard(phone);
  await phone.locator('[data-support-panel] .support-case summary').click();
  await phone.locator('[data-support-panel]').getByText('Request care',{exact:true}).waitFor();
  assert.equal(await phone.locator('[data-safety-panel] .note-text').first().textContent(),'Sign out');
  await check(phone,'support',['May Shah','Asha Pillai','Evenings']);
  await phone.locator('#toggle-menu').click();
  await check(phone,'menu',['May Shah','Asha Pillai','Evenings']);
  await phone.locator('#nav [data-action=notifications]').click();
  await phone.locator('.notification-list').waitFor();
  await check(phone,'updates');
  await phone.locator('.family-nav [data-action=account], #nav [data-action=account]').first().evaluate(button => button.click());
  await phone.locator('.account-security-details summary').click();
  await check(phone,'account',['May Shah']);

  // Codes and updates arrive by email in Hindi.
  await phone.getByRole('button',{name:'कोड भेजें'}).click();
  await phone.getByText('कोड भेज दिया। अपना ईमेल देखें।').waitFor();
  assert.match(delivery.outbox.at(-1).text,/^GharSahyogi ईमेल की पुष्टि का आपका कोड \d{6} है।/);

  // A statement and time off for the professional.
  await dashboard(pro);
  await admin.post('admin/payouts/record',{professional:asha.id,month:today.slice(0,7),amount:'500',method:'bank',paid_on:today,reference:'UPI-0001'});
  await pro.getByText('महीने का हिसाब').click();
  await pro.getByRole('button',{name:'हिसाब दिखाएँ'}).click();
  await pro.locator('.statement').waitFor();
  await pro.locator('[data-time-off-panel] [name=start]').fill(day.toISOString().slice(0,10) + 'T08:00');
  await pro.locator('[data-time-off-panel] [name=end]').fill(day.toISOString().slice(0,10) + 'T22:00');
  await pro.getByRole('button',{name:'असर वाली विज़िट देखें'}).click();
  await pro.getByText('छुट्टी देख लें').waitFor();
  await check(pro,'statement-and-time-off',['Asha Pillai','May Shah','Evenings']);
  // Editing a profile keeps the service and city it had.
  await pro.locator('.profile-editor summary').click();
  await pro.locator('form[data-api=profile] [name=consent]').check();
  await pro.locator('form[data-api=profile] [type=submit]').click();
  await pro.getByText('प्रोफ़ाइल सेव हो गई। अब हमारी टीम देखेगी।').waitFor();
  const {profile} = await asha.get('dashboard');
  assert.deepEqual([profile.category,profile.city],['Cooking','pune']);

  // Back to English from the menu, on the dashboard they were on.
  await pro.locator('#toggle-menu').click();
  await pro.locator('#nav [data-language=en]').click();
  await pro.getByRole('heading',{name:'Welcome, Asha Pillai'}).waitFor();
  assert.equal((await asha.get('session')).user.language,'en');

  // Administrators always work in English, whatever the device was set to.
  await admin.page.goto(base + '/?lang=hi');
  await admin.page.waitForFunction(() => document.documentElement.lang === 'en');
  await admin.page.goto(base + '/#dashboard');
  await admin.page.getByRole('heading',{name:'Operations dashboard'}).waitFor();
  assert.equal(await admin.page.locator('[data-language]:visible').count(),0);
  assert.deepEqual(errors,[]);
  console.log('Hindi: homepage, services, sign-up, request, directory, introduction, visits, agreement, receipt, support, safety, account, emails and switching back.');
} finally { await stop(); }
