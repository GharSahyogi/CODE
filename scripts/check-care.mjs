// Browser check: safety concerns, visit records, reports, people's data and the launch checklist.
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {start} from './harness.mjs';

const folder = mkdtempSync(join(tmpdir(),'gs-care-'));
const {base,errors,session,professional,connect,settled,section,stop} = await start({DB_PATH:join(folder,'care.sqlite')});
const db = new DatabaseSync(join(folder,'care.sqlite'));
try {
  const admin = await session('admin','admin');
  const family = await session('Meera Shah','family',390);
  const cook = await professional(admin,'Asha Pillai');
  const pair = await connect(admin,family,cook,{duration_minutes:90});
  await admin.post('admin/agreements/offer',{enquiry:pair.enquiry,title:'Weekday dinners',price:'500',period:'visit',starts_on:'2026-01-01',pay:'350',pay_unit:'visit'});
  const [{id:agreement}] = (await family.get('dashboard')).agreements;
  await family.post('agreements/answer',{id:agreement,revision:1,answer:'accept'});
  // Yesterday at 6 pm in India: booked, but nobody recorded what happened.
  const evening = Math.floor((Date.now()+330*60_000)/86_400_000)*86_400_000-86_400_000+18*3_600_000-330*60_000;
  const visit = Number(db.prepare("INSERT INTO visits(enquiry_id,starts_at,ends_at,status) VALUES (?,?,?,'confirmed')").run(pair.enquiry,evening,evening+90*60_000).lastInsertRowid);

  await admin.page.goto(base+'/#dashboard');
  await section(admin,'Launch checklist');
  await settled(admin.page,'checklist');

  // A family reports something. The team answers, and only the shared note comes back.
  await family.page.goto(base+'/#dashboard');
  const safety = family.page.locator('[data-safety-panel]');
  await safety.getByText('Report a safety concern').click();
  await safety.locator('[name=kind]').selectOption('behaviour');
  await safety.locator('[name=urgency]').selectOption('urgent');
  await safety.locator('[name=details]').fill('The professional arrived with someone I did not know.');
  await settled(family.page,'safety-form');
  await safety.getByRole('button',{name:'Send to our team'}).click();
  await safety.getByText(/^Report #1$/).waitFor();
  await admin.page.goto(base+'/');
  await admin.page.goto(base+'/#dashboard');
  await admin.page.getByRole('button',{name:'1 urgent safety concern'}).click();
  let area = admin.page.locator('[data-operations-panel="Safety"]');
  await area.getByText('arrived with someone I did not know').waitFor();
  await area.getByText('Update',{exact:true}).click();
  await area.locator('[name=note]').fill('Thank you for telling us. We are speaking to them today.');
  await area.locator('[name=shared]').check();
  await area.locator('[name=owner]').selectOption({index:1});
  await settled(admin.page,'safety');
  await area.getByRole('button',{name:'Save'}).click();
  await area.getByText('Being looked into').first().waitFor();
  await family.page.reload();
  await safety.getByText('Messages and updates').click();
  await safety.getByText('We are speaking to them today').waitFor();
  await settled(family.page,'safety-reply');

  // The team corrects the record, which changes what is owed.
  area = await section(admin,'Visit records');
  await area.locator('[name=visit]').fill(String(visit));
  await area.getByRole('button',{name:'Find visit'}).click();
  await area.getByText('Booked, not marked complete').waitFor();
  await area.locator('[name=reason]').fill('Both sides confirmed the visit by phone.');
  await settled(admin.page,'visit-record');
  await area.getByRole('button',{name:'Save correction'}).click();
  await area.getByText('Earlier corrections').waitFor();
  assert.equal((await family.get('dashboard')).agreements[0].totals.due,50000);

  area = await section(admin,'Reports');
  await area.getByText('Owed by families today').waitFor();
  const [file] = await Promise.all([admin.page.waitForEvent('download'),area.getByRole('button',{name:'Download'}).click()]);
  assert.match(file.suggestedFilename(),/^gharsahyogi-payments-.*\.csv$/);
  assert.match(readFileSync(await file.path(),'utf8'),/^\ufeffReceipt,Date paid/);
  const month = new Date(evening+330*60_000).toISOString().slice(0,7);
  await area.locator('form[data-api="admin/statements"] [name=month]').fill(month);
  await area.getByRole('button',{name:'Show statement'}).click();
  await area.getByText('₹350').first().waitFor();
  await settled(admin.page,'reports');
  await cook.page.goto(base+'/#dashboard');
  await cook.page.getByText('Monthly statement').click();
  await cook.page.locator('form[data-api="statements/mine"] [name=month]').fill(month);
  await cook.page.getByRole('button',{name:'Show statement'}).click();
  await cook.page.getByRole('heading',{name:/^Asha Pillai, /}).waitFor();
  await settled(cook.page,'my-statement');

  area = await section(admin,'People’s data');
  await area.locator('[name=requests]').fill('24');
  await area.getByRole('button',{name:'Save periods'}).click();
  await area.getByText('Nothing is old enough to clear.').waitFor();
  await settled(admin.page,'people-data');
  await family.page.locator('.family-nav [data-action=account]').click();
  await family.page.getByText('Sign-in and security').click();
  const [mine] = await Promise.all([family.page.waitForEvent('download'),family.page.getByRole('button',{name:'Download my data'}).click()]);
  assert.equal(JSON.parse(readFileSync(await mine.path(),'utf8')).account.name,'Meera Shah');
  await settled(family.page,'your-data');

  // After a finished visit, the family says how it is going, and the team calls.
  await family.page.goto(base+'/help');
  await family.page.goto(base+'/#dashboard');
  const asked = family.page.locator('[data-feedback]').first();
  await asked.locator('label.pick').filter({hasText:'Could be better'}).click();
  await asked.locator('[name=comment]').fill('Often ten minutes late');
  await settled(family.page,'feedback');
  await asked.getByRole('button',{name:'Send'}).click();
  await family.page.getByText('Thank you for telling us.',{exact:true}).waitFor();
  assert.equal(await family.page.locator('[data-feedback]').count(),0);
  await admin.page.goto(base+'/help');
  await admin.page.goto(base+'/#dashboard');
  await admin.page.getByRole('button',{name:'1 family needs a call'}).click();
  area = await section(admin,'Feedback');
  await area.getByText('Often ten minutes late').waitFor();
  await settled(admin.page,'feedback-team');
  await area.getByText('Mark as dealt with').click();
  await area.locator('[name=outcome]').fill('Agreed a later start');
  await area.getByRole('button',{name:'Save'}).click();
  await area.getByText('Nobody is waiting for a call.').waitFor();

  // Every section of the dashboard on a phone, with some records in it.
  await admin.page.setViewportSize({width:360,height:800});
  await admin.page.goto(base+'/');
  await admin.page.goto(base+'/#dashboard');
  await admin.page.locator('.operations-sidebar').waitFor();
  const names = await admin.page.locator('.operations-sidebar [data-operations-section]').evaluateAll(buttons => buttons.map(button => button.dataset.operationsSection));
  assert.ok(names.length > 18);
  for (const name of names) {
    await section(admin,name);
    await settled(admin.page,'phone-'+name.toLowerCase().replace(/[^a-z0-9]+/g,'-'));
  }

  assert.deepEqual(errors,[]);
  console.log('Safety, visit records, reports, personal data and the checklist passed');
} finally {
  db.close();
  await stop();
  rmSync(folder,{recursive:true,force:true});
}
