// Browser check: a visit every day is shared by two people, a Founding 100 member gets the discount, and the printed
// invitation works in Hindi. The family and the second professional use the site in Hindi.
import assert from 'node:assert/strict';
import {start} from './harness.mjs';
import {noEnglish} from './no-english.mjs';

const {base,errors,session,professional,publishPlan,connect,settled,nothingCovered,section,stop} = await start();
const everyDay = ['mon','tue','wed','thu','fri','sat','sun'];
const dashboard = async tab => { await tab.goto(base + '/'); await tab.goto(base + '/#dashboard'); await tab.locator('#main > .workspace').waitFor(); };
const hindi = tab => tab.context().addCookies([{name:'lang',value:'hi',url:base}]);
const check = async (tab,name,extra) => { await noEnglish(tab,name,extra); await settled(tab,'relief-' + name); };
try {
  const admin = await session('admin','admin');
  await publishPlan(admin,{name:'Dinner every day',visits:30});
  const family = await session('Meera Shah','family',360);
  const asha = await professional(admin,'Asha Pillai',{days:everyDay});
  const sunita = await professional(admin,'Sunita More',{days:['sat','sun']},360);
  await connect(admin,family,asha,{days:everyDay,schedule:'Every day, 6 pm'});
  const people = ['Meera Shah','Asha Pillai','Sunita More','Every day, 6 pm'];

  // The printed invitation opens in English, changes to Hindi without losing the invitation, and gives a place.
  const {invitations:[card]} = await admin.post('admin/founding/list');
  const phone = family.page;
  await phone.goto(base + '/founding-100' + new URL(card.url).hash);
  await phone.getByRole('heading',{name:'You’re invited to the Founding 100'}).waitFor();
  await settled(phone,'invitation-english');
  await phone.locator('[data-language=hi]').click();
  await phone.getByRole('heading',{name:'आपको Founding 100 में शामिल होने का निमंत्रण है'}).waitFor();
  assert.ok(phone.url().endsWith(new URL(card.url).hash),'the invitation is still in the address');
  const codes = ['GS-','GS'];
  for (const step of [1,3,4,2]) {
    if (step !== 1) { await phone.goto(base + '/founding-100' + new URL(card.url).hash + '&step=' + step); await phone.reload(); }
    await phone.locator('.campaign-top h1').waitFor();
    await check(phone,'invitation-' + step,[...people,...codes]);
  }
  await phone.locator('[name=coupon]').fill('GS001-ZZZZZZZZ');
  await phone.locator('[name=mobile]').fill('9820000001');
  await phone.locator('[name=locality]').fill('Baner');
  await phone.locator('#claim-family [type=checkbox]').check();
  await phone.locator('#claim-family [type=submit]').click();
  await phone.getByText('यह कोड इस Founding 100 निमंत्रण का नहीं है। अपना छपा हुआ कार्ड देखें।').waitFor();
  await phone.locator('[name=coupon]').fill(card.invite_coupon);
  await phone.locator('#claim-family [type=submit]').click();
  await phone.getByRole('heading',{name:'Founding 100 में स्वागत है, Meera Shah'}).waitFor();
  await check(phone,'member',[...people,'GS-001',card.invite_coupon]);

  // The team asks a second professional. She reads it in Hindi, and sees her pay.
  await admin.page.goto(base + '/#dashboard');
  let area = await section(admin,'Introductions');
  const connected = async () => { await area.locator('[data-queue-filter]').filter({hasText:'Connected'}).last().click(); await area.getByText('Share these visits with another professional').waitFor(); };
  await connected();
  await area.getByText('Share these visits with another professional').click();
  const ask = area.locator('form[data-api="admin/relief/ask"]');
  await ask.locator('[name=professional]').selectOption({label:'Sunita More (Sat, Sun)'});
  await ask.locator('[name=pay]').fill('450');
  await settled(admin.page,'relief-ask');
  await ask.locator('[type=submit]').click();
  await admin.page.getByText('We’ve asked them.').waitFor();

  const second = sunita.page;
  await hindi(second);
  await dashboard(second);
  await second.getByText('आप इस परिवार की नियमित विज़िट एक और प्रोफ़ेशनल के साथ बाँटेंगे, और दिन आपस में तय करेंगे। आपको ₹450 प्रति विज़िट मिलेंगे।').waitFor();
  await settled(second,'relief-asked');
  await second.locator('[data-api="enquiries/respond"][data-status=accepted]').click();
  await second.locator('[data-api="enquiries/respond"]').first().waitFor({state:'detached'});

  // The family decides. Their running subscription has come back to the top, and the price doesn't change.
  await dashboard(phone);
  await phone.getByText('एक और प्रोफ़ेशनल आपकी विज़िट बाँट सकते हैं। उनकी जाँच देखें और तय करें।').waitFor();
  await check(phone,'family-home',people);
  await phone.locator('.family-current [data-action="family-activity"]').click();
  await phone.getByText('Sunita More आपकी विज़िट बाँटने को तैयार हैं।').waitFor();
  await check(phone,'family-decision',people);
  await phone.locator('[data-api="family/respond"][data-status=accepted]').click();
  await phone.locator('[data-api="family/respond"]').first().waitFor({state:'detached'});

  await admin.page.goto(base + '/help');
  await admin.page.goto(base + '/#dashboard');
  area = await section(admin,'Introductions');
  await connected();
  await area.locator('.relief-cover').getByRole('button',{name:'Mark as connected'}).click();
  await area.getByText('Sharing',{exact:true}).waitFor();
  await settled(admin.page,'relief-connected');

  // Asha has Monday to Friday, so only the weekend is left to choose.
  const {id:enquiry} = (await asha.get('dashboard')).enquiries[0];
  const tomorrow = new Date(Date.now() + 86_400_000 + 330 * 60_000).toISOString().slice(0,10);
  await asha.post('routines/offer',{enquiry,days:everyDay.slice(0,5),time:'18:00',duration_minutes:60,starts_on:tomorrow});
  await family.post('routines/answer',{id:(await family.get('dashboard')).routines[0].id,answer:'accept'});
  await dashboard(second);
  await second.locator('.regular-offer > summary').click();
  const days = second.locator('form[data-api="routines/offer"]');
  assert.deepEqual(await days.locator('[name=days]:checked').evaluateAll(boxes => boxes.map(box => box.value)),['sat','sun']);
  await days.getByText('इन दिनों में किसी और प्रोफ़ेशनल की विज़िट पहले से हैं:').waitFor();
  await nothingCovered(second,'form[data-api="routines/offer"]','Shared days');
  await days.locator('[name=duration_minutes]').fill('60');
  await settled(second,'relief-days');
  await days.locator('[type=submit]').click();
  await dashboard(phone);
  await phone.locator('[data-routine-offers] form').first().locator('button').click();
  await phone.locator('[data-routine-offers]').waitFor({state:'detached'});
  const visits = (await family.get('dashboard')).visits.filter(item => item.status === 'confirmed');
  assert.deepEqual([visits.length,new Set(visits.map(item => item.professional_name)).size],[28,2]);
  await dashboard(phone);
  await check(phone,'family-shared',people);

  // The founder switches the discount on. The member sees it while choosing, and in the terms.
  const settings = await section(admin,'Business details');
  await settings.getByText('Off. No price changes until you set a percentage.').waitFor();
  const discount = settings.locator('form').filter({has:admin.page.locator('[name=discount]')});
  await discount.locator('[name=discount]').fill('20');
  await discount.locator('[type=submit]').click();
  await settings.getByText('Members save 20%.').waitFor();
  await settled(admin.page,'discount-setting');
  await dashboard(phone);
  await phone.locator('.family-service [data-action=subscribe][data-category=Cooking]').click();
  await phone.getByText('Founding 100 सदस्य होने के नाते आपको 20% की छूट मिलेगी।').waitFor();
  await check(phone,'saving',people);

  const agreements = await section(admin,'Agreements');
  await agreements.getByText('Prepare an agreement').click();
  await agreements.locator('[data-fill-plan]').first().click();
  assert.ok(await agreements.locator('[name=discount]').isChecked());
  await settled(admin.page,'discount-offer');
  await agreements.getByRole('button',{name:'Send to the family'}).click();
  await agreements.getByText('₹9,000 less 20% for Founding 100 members').waitFor();
  await dashboard(phone);
  await phone.getByText('₹9,000 में से Founding 100 सदस्यों के लिए 20% कम').waitFor();
  await phone.getByText('₹7,200 प्रति महीना').first().waitFor();
  await check(phone,'discounted-terms',people);

  // Hindi for plans and policies, as the team writes it.
  const plans = await section(admin,'Plans and prices');
  await plans.locator('details > summary').filter({hasText:'Edit'}).first().click();
  await plans.getByText('In Hindi (optional)').first().click();
  await plans.locator('[name=name_hi]').first().fill('रोज़ का खाना');
  await settled(admin.page,'plan-hindi');
  await plans.getByRole('button',{name:'Save changes'}).first().click();
  await admin.page.getByText('Plan saved.').waitFor();
  await phone.goto(base + '/plans');
  await phone.getByText('रोज़ का खाना',{exact:true}).first().waitFor();
  const policies = await section(admin,'Policies');
  const first = policies.locator('.panel').first();
  await first.getByText('Open the starting draft').click();
  await first.getByRole('button',{name:'Save draft'}).click();
  await first.getByText('Add Hindi (optional)').click();
  await settled(admin.page,'policy-hindi');
  assert.deepEqual(errors,[]);
  console.log('Relief: asked, approved, days shared and booked. Discount shown and applied. Invitation, plans and policies in Hindi.');
} finally { await stop(); }
