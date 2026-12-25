// Browser check: a month's money. A family pays from their UPI app, the team chases what is late, and the professional is paid.
import assert from 'node:assert/strict';
import {start} from './harness.mjs';

const {base,errors,session,professional,connect,settled,nothingCovered,section,stop} = await start();
const dashboard = async tab => { await tab.goto(base + '/help'); await tab.goto(base + '/#dashboard'); await tab.locator('#main > .workspace').waitFor(); };
const india = offset => new Date(Date.now() + offset * 86_400_000 + 330 * 60_000).toISOString().slice(0,10);
try {
  const admin = await session('admin','admin');
  const family = await session('Meera Shah','family',360);
  await family.post('account/phone',{phone:'98123 45678'});
  const asha = await professional(admin,'Asha Pillai',{phone:'98765 43210'},360);
  const {enquiry} = await connect(admin,family,asha);
  await admin.post('admin/settings/save',{key:'payments',upi_id:'example@bank',instructions:''});
  await admin.post('admin/agreements/offer',{enquiry,title:'Weekday dinners',price:'9000',period:'month',visits:20,visit_minutes:90,notice_days:7,starts_on:india(-9),includes:'',pay:'7000',pay_unit:'month'});
  const {id:agreement,revision} = (await family.get('dashboard')).agreements[0];
  await family.post('agreements/answer',{id:agreement,revision,answer:'accept'});

  // The team sees who is late, and switches on reminders.
  await admin.page.goto(base + '/#dashboard');
  await admin.page.getByRole('button',{name:'1 payment over a week late'}).click();
  const area = await section(admin,'Money');
  await area.getByText('Due for 9 days').waitFor();
  await area.getByRole('link',{name:'+91 98123 45678'}).waitFor();
  await area.getByLabel('On the day a payment is due').check();
  await area.getByRole('button',{name:'Save reminders'}).click();
  await admin.page.getByText('Reminders saved.').waitFor();
  assert.ok(await area.getByLabel('On the day a payment is due').isChecked());
  await area.getByRole('button',{name:'Remind them now'}).click();
  await admin.page.getByText('Reminder sent.').waitFor();
  await area.getByRole('button',{name:'Remind them now'}).click();
  await area.getByText('You already reminded this family today.').waitFor();
  await settled(admin.page,'money-team');

  // The family pays from their own app, then says so.
  await dashboard(family.page);
  await family.page.getByText('Due since').waitFor();
  await settled(family.page,'money-owed');
  await family.page.getByRole('button',{name:'Pay ₹9,000 by UPI'}).click();
  const pay = family.page.locator('#pay-dialog');
  await pay.getByRole('heading',{name:'Pay ₹9,000'}).waitFor();
  assert.match(await pay.locator('.pay-open').getAttribute('href'),/^upi:\/\/pay\?pa=example@bank&pn=GharSahyogi&am=9000\.00&cu=INR&tn=GharSahyogi%20\d+$/);
  assert.ok(await pay.locator('img').evaluate(image => image.decode().then(() => image.naturalWidth > 100)),'the code can be scanned');
  await settled(family.page,'money-pay',{full:false});
  await pay.locator('[name=reference]').fill('512345678901');
  await pay.getByRole('button',{name:'I’ve paid'}).click();
  await family.page.getByText('Thank you. We’ll check and confirm it here.').waitFor();
  await family.page.locator('#pay-dialog').waitFor({state:'detached'});
  assert.equal(await family.page.getByRole('button',{name:/by UPI/}).count(),0,'nobody is asked to pay twice');

  // The team checks its account and confirms. Nothing is owed.
  await admin.page.goto(base + '/help');
  await admin.page.goto(base + '/#dashboard');
  const owed = await section(admin,'Money');
  await owed.getByText('₹9,000, to check').waitFor();
  await admin.post('admin/payments/confirm',{id:(await family.get('dashboard')).agreements[0].payments[0].id});
  await dashboard(family.page);
  await family.page.getByText('Next payment').waitFor();
  assert.equal(await family.page.getByRole('button',{name:/by UPI/}).count(),0);

  // The professional is paid, a mistake is cancelled, and they see it on their statement.
  await admin.page.goto(base + '/help');
  await admin.page.goto(base + '/#dashboard');
  const books = await section(admin,'Money');
  await books.getByText('Nobody owes anything today.').waitFor();
  const person = books.locator('.row').filter({hasText:'Asha Pillai'});
  await person.getByText('Record a payment').click();
  const form = person.locator('form[data-api="admin/payouts/record"]');
  assert.equal(await form.locator('[name=amount]').inputValue(),'7000');
  await form.locator('[name=amount]').fill('5000');
  await form.locator('[name=reference]').fill('BANK-77');
  await form.getByRole('button',{name:'Record payment'}).click();
  await admin.page.getByText('Payment recorded.').waitFor();
  await person.getByText('₹2,000 left to pay').waitFor();
  await person.getByText('See their statement').click();
  await person.getByRole('button',{name:'Show statement'}).click();
  await person.getByText('Total for the month').waitFor();
  await settled(admin.page,'money-professionals');
  await dashboard(asha.page);
  await asha.page.getByText('Monthly statement').click();
  await asha.page.getByRole('button',{name:'Show statement'}).click();
  await asha.page.getByText('₹5,000, UPI,').waitFor();
  assert.equal(await asha.page.getByText('₹9,000').count(),1,'only the budget on the request, never the agreed price');
  await settled(asha.page,'money-statement');
  await nothingCovered(asha.page,'form[data-api="statements/mine"]','The statement form');
  await person.getByText('Cancel this entry').click();
  await person.locator('[name=reason]').fill('Sent twice');
  await person.getByRole('button',{name:'Cancel entry'}).click();
  await admin.page.getByText('Entry cancelled.').waitFor();
  await person.getByText('Cancelled: Sent twice').waitFor();
  assert.deepEqual(errors,[]);
  console.log('Money: what is late, reminders, paying by UPI, confirming, paying a professional and correcting a mistake.');
} finally { await stop(); }
