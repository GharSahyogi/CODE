// Browser check: the administrator screens for running the business, on a phone and a desktop.
import assert from 'node:assert/strict';
import {password, start} from './harness.mjs';

const {base,errors,delivery,page,session,professional,connect,settled,section,stop} = await start();
try {
  const admin = await session('admin','admin');
  await admin.page.goto(base+'/#dashboard');

  // Team: invite a colleague, who joins from the link and then uses a sign-in code.
  let area = await section(admin,'Team');
  await area.locator('[name=email]').fill('colleague@example.test');
  await area.getByRole('button',{name:'Create invitation link'}).click();
  const link = await admin.page.locator('.shown-once li').innerText();
  await settled(admin.page,'team-invited',{full:false});
  await admin.page.getByRole('button',{name:'I’ve saved this'}).click();
  await area.getByText('colleague@example.test').waitFor();
  const phone = await page(390);
  await phone.goto(base+new URL(link).pathname+new URL(link).hash);
  await phone.locator('[name=name]').fill('Second Person');
  await phone.locator('[name=password]').fill(password);
  await settled(phone,'team-join',{full:false});
  await phone.getByRole('button',{name:'Create account'}).click();
  const signIn = async () => {
    await phone.locator('#auth-dialog [name=email]').fill('colleague@example.test');
    await phone.locator('#auth-dialog [name=password]').fill(password);
    await phone.locator('#auth-dialog form[data-api=login] [type=submit]').click();
  };
  await signIn();
  await phone.getByRole('heading',{name:'Operations dashboard'}).waitFor();
  const menu = async action => { await phone.click('#toggle-menu'); await phone.click(`#nav [data-action=${action}]`); };
  await menu('account');
  await phone.getByRole('button',{name:'Send code'}).click();
  await phone.getByText('Code sent. Check your email.').waitFor();
  await phone.locator('form[data-api="account/email/verify"] [name=code]').fill(delivery.outbox.at(-1).code);
  await phone.getByRole('button',{name:'Verify email'}).click();
  const codes = phone.locator('form[data-api="account/sign-in-code"]');
  await codes.locator('[name=password]').fill(password);
  await codes.getByRole('button',{name:'Turn on sign-in code'}).click();
  await phone.locator('.shown-once li').first().waitFor();
  assert.equal(await phone.locator('.shown-once li').count(),8);
  await settled(phone,'recovery-codes',{full:false});
  await phone.getByRole('button',{name:'I’ve saved this'}).click();
  await menu('logout');
  // The dashboard is at the same address, so wait for the signed-out menu rather than the address.
  // The sound switch is drawn by the script, so the menu button works once it is there.
  await phone.locator('#nav:has([data-action=login]) [data-sound]').waitFor({state:'attached'});
  await phone.click('#toggle-menu');
  await phone.locator('#nav [data-action=login]').first().click();
  await signIn();
  await phone.getByRole('heading',{name:'Enter your code'}).waitFor();
  await settled(phone,'sign-in-code',{full:false});
  await phone.locator('#auth-dialog [name=code]').fill(delivery.outbox.at(-1).code);
  await phone.locator('#auth-dialog form[data-api="login/code"] [type=submit]').click();
  await phone.getByRole('heading',{name:'Operations dashboard'}).waitFor();
  area = await section(admin,'Team');
  await area.getByText('Second Person').waitFor();
  await settled(admin.page,'team');

  // Business details, then a policy that uses them.
  area = await section(admin,'Business details');
  await area.locator('[name=legal_name]').fill('Example Home Services');
  await area.locator('[name=address]').fill('1 Example Road, Pune');
  await area.locator('[name=email]').fill('help@example.test');
  await area.getByRole('button',{name:'Save business details'}).click();
  await admin.page.getByText('Business details saved.').waitFor();
  await area.locator('[name=upi_id]').fill('example@bank');
  await area.getByRole('button',{name:'Save payment details'}).click();
  await admin.page.getByText('Payment details saved.').waitFor();
  await settled(admin.page,'business-details');
  area = await section(admin,'Policies');
  await settled(admin.page,'policies');
  const terms = area.locator('.panel').filter({has:admin.page.getByRole('heading',{name:'Terms of service',exact:true})});
  await terms.getByText('Before you can publish').waitFor();
  await terms.getByText('Open the starting draft').click();
  await terms.locator('textarea').fill('## About these terms\n\n{business} runs this site from {address}.\n\n- Be kind\n- Be on time');
  await terms.getByRole('button',{name:'Save draft'}).click();
  await terms.getByText('Read it as it will appear').click();
  await terms.getByText('Example Home Services runs this site').waitFor();
  await terms.locator('[name=approved]').check();
  await settled(admin.page,'policy-ready');
  await terms.getByRole('button',{name:'Publish',exact:true}).click();
  await terms.locator('.status[data-status=active]').waitFor();

  // Areas and a plan.
  area = await section(admin,'Open areas');
  await area.locator('[name=city]').selectOption('pune');
  await area.locator('[name=localities]').fill('Baner, Aundh');
  await area.getByRole('button',{name:'Open area'}).click();
  await area.getByText('Baner, Pune').waitFor();
  area = await section(admin,'Plans and prices');
  const fillPlan = async form => {
    await form.locator('[name=name]').fill('Weekday dinners');
    await form.locator('[name=category]').selectOption('Cooking');
    await form.locator('[name=price]').fill('9000');
    await form.locator('[name=visits]').fill('20');
    await form.locator('[name=visit_minutes]').fill('90');
    await form.locator('[name=notice_days]').fill('7');
    await form.locator('[name=includes]').fill('Dinner for up to four\nTidying the kitchen');
  };
  await fillPlan(area.locator('.panel').last());
  await area.getByRole('button',{name:'Save as draft'}).click();
  await area.getByRole('button',{name:'Publish'}).click();
  const question = admin.page.locator('#ask-dialog');
  await question.getByText('Publish “Weekday dinners” at ₹9,000 per month?').waitFor();
  await settled(admin.page,'publish-question');
  await question.getByRole('button',{name:'Not now'}).click();
  assert.equal((await admin.post('admin/plans')).plans[0].status,'draft','saying no leaves it as a draft');
  await area.getByRole('button',{name:'Publish'}).click();
  await question.getByRole('button',{name:'Publish'}).click();
  await area.getByText('On the site').waitFor();
  await settled(admin.page,'plans');

  // The public page, sign-up and a request, on a phone.
  const cook = await professional(admin,'Asha Pillai');
  const phoneFamily = await page(390);
  await phoneFamily.goto(base+'/services/cooking');
  await phoneFamily.getByText('₹9,000 per month',{exact:true}).waitFor();
  await phoneFamily.getByText('Open in Aundh and Baner in Pune.').waitFor();
  await settled(phoneFamily,'service-with-plan');
  await phoneFamily.getByRole('button',{name:/Choose this plan/}).click();
  const signUp = phoneFamily.locator('#auth-dialog form');
  await signUp.locator('[name=name]').fill('Meera Shah');
  await signUp.locator('[name=email]').fill('meera@example.test');
  await signUp.locator('[name=password]').fill(password);
  for (const box of await signUp.locator('[type=checkbox]').all()) await box.check();
  await settled(phoneFamily,'sign-up-with-terms',{full:false});
  await signUp.locator('[type=submit]').click();
  const request = phoneFamily.locator('form[data-api=requirements]');
  await request.waitFor();
  assert.equal((await request.locator('[name=plan]:checked + span').innerText()).split('\n').slice(0,2).join(', '),'Weekday dinners, ₹9,000 per month');
  await request.locator('[name=city]').selectOption('pune');
  await request.locator('[name=locality]').fill('Kothrud');
  for (const pick of ['Mon','Evening']) await request.locator('label.pick',{hasText:pick}).click();
  await request.locator('[name=schedule]').fill('Weekdays, 6 pm');
  await request.locator('[type=checkbox][required]').check();
  await request.locator('[type=submit]').click();
  await settled(phoneFamily,'area-not-open');
  await request.getByRole('button',{name:'Join the waiting list'}).click();
  await phoneFamily.getByText('You’re on the waiting list.').waitFor();
  area = await section(admin,'Open areas');
  await area.getByText('1 family').waitFor();
  await settled(admin.page,'areas');

  // An agreement, from offer to receipt.
  const post = async (path,data) => { const response = await phoneFamily.request.post(base+'/api/v1/'+path,{data}); assert.equal(response.status(),200,await response.text()); };
  const get = async path => (await phoneFamily.request.get(base+'/api/v1/'+path)).json();
  await connect(admin,{post,get},cook);
  area = await section(admin,'Agreements');
  await area.getByText('Prepare an agreement').click();
  await area.getByRole('button',{name:/^Weekday dinners/}).click();
  assert.equal(await area.locator('[name=price]').inputValue(),'9000');
  await area.locator('[name=pay]').fill('350');
  await settled(admin.page,'agreement-new');
  await area.getByRole('button',{name:'Send to the family'}).click();
  await area.getByText('Waiting for an answer').waitFor();
  await phoneFamily.goto(base+'/#dashboard');
  const offer = phoneFamily.locator('.panel').filter({hasText:'Your subscription is ready to start'});
  await offer.waitFor();
  await settled(phoneFamily,'agreement-offer');
  await offer.getByRole('button',{name:'Start subscription'}).click();
  const owed = phoneFamily.locator('.panel').filter({hasText:'Tell us you’ve paid'});
  await owed.getByText('UPI: example@bank').waitFor();
  await owed.getByText('Tell us you’ve paid').click();
  await owed.locator('[name=reference]').fill('UPI-0001');
  await owed.getByRole('button',{name:'Send to our team'}).click();
  await owed.getByText('We’re checking this payment.').waitFor();
  await settled(phoneFamily,'payment-reported');
  area = await section(admin,'Agreements');
  await area.getByRole('button',{name:'Confirm'}).click();
  await area.getByRole('button',{name:/^Receipt/}).waitFor();
  await settled(admin.page,'agreements');
  await phoneFamily.goto(base+'/#updates');
  await phoneFamily.getByText('Your receipt is ready.').waitFor();
  await phoneFamily.goto(base+'/');
  await phoneFamily.goto(base+'/#dashboard');
  await phoneFamily.getByRole('button',{name:/^Receipt/}).click();
  await phoneFamily.getByText(/^GS\//).waitFor();
  await settled(phoneFamily,'receipt');
  await cook.page.goto(base+'/#dashboard');
  await cook.page.getByText('₹350 per visit').waitFor();
  assert.equal(await cook.page.getByText('₹9,000 per month').count(),1,'only the family’s own stated budget');
  await settled(cook.page,'agreed-work');

  // The family stops by itself, and sees the last day before confirming.
  await phoneFamily.goto(base+'/');
  await phoneFamily.goto(base+'/#dashboard');
  await phoneFamily.locator('summary',{hasText:'Cancel subscription'}).click();
  await phoneFamily.getByText(/If you cancel today, your last day is/).waitFor();
  await settled(phoneFamily,'cancel');
  await phoneFamily.getByRole('button',{name:'Cancel subscription'}).click();
  await phoneFamily.getByText('Your subscription is cancelled.').waitFor();
  await phoneFamily.getByText('Ending',{exact:true}).waitFor();

  assert.deepEqual(errors,[]);
  console.log('Team, settings, policies, areas, plans, agreements and receipts passed');
} finally { await stop(); }
