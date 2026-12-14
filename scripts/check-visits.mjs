import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {chromium} from 'playwright';

const password = 'Local-visits-test-123';
Object.assign(process.env,{GHARS_TEST:'1',DB_PATH:':memory:',ADMIN_EMAIL:'admin@example.test',
  ADMIN_PASSWORD:password,COOKIE_SECURE:'0',DELIVERY_PROVIDER:'stub'});
const {handleRequest} = await import('../server.mjs');
const server = createServer(handleRequest);
await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
const base = 'http://127.0.0.1:' + server.address().port;
let browser;
try {
  browser = await chromium.launch({channel:'chrome'});
  const errors = [];
  async function session(name,role,width) {
    const page = await browser.newPage({viewport:{width,height:850}});
    page.setDefaultTimeout(6000);
    page.on('pageerror', e=>errors.push(e.message));
    page.on('dialog', dialog=>dialog.accept());
    const post = async (path,data) => {
      const res = await page.request.post(base+'/api/v1/'+path,{data});
      assert.equal(res.status(),200,await res.text());
      return res.json();
    };
    await post(role==='admin'?'login':'register',{name,role,email:name+'@example.test',password});
    return {page,post};
  }
  const admin = await session('admin','admin',1440);
  const pro = await session('helper','professional',390);
  const family = await session('home','family',360);
  const service = {category:'Cooking',locality:'Sector 56'};
  await pro.post('profile',{...service,experience:3,skills:'Meals',availability:'Daily',charges:100,
    charges_unit:'visit',consent:true,visible:true});
  await family.post('requirements',{...service,schedule:'Daily',budget:100,budget_unit:'visit',duration_minutes:60,details:''});
  const professional = (await admin.post('admin/queue',{queue:'professionals'})).items[0].user_id;
  const id = (await admin.post('admin/queue',{queue:'requests'})).items[0].id;
  await admin.post('admin/review',{id:professional,approved:true});
  await admin.post('admin/introduce',{id,professional});
  const enquiry = (await (await pro.page.request.get(base+'/api/v1/dashboard')).json()).enquiries[0].id;
  await pro.post('enquiries/respond',{id:enquiry,status:'accepted'});
  await family.post('family/respond',{id:enquiry,status:'accepted'});
  await admin.post('admin/connect',{id:enquiry});
  await pro.page.goto(base+'/#dashboard');
  const date = new Date(Date.now()+3*86400000).toISOString().slice(0,10);
  for (const time of ['09:00','11:00']) {
    await pro.page.click('.visit-offer summary');
    await pro.page.fill('.visit-offer [name=start]',date+'T'+time);
    await pro.page.click('.visit-offer [type=submit]');
    await pro.page.locator('.visit-card').nth(time==='09:00'?0:1).waitFor();
  }
  await family.page.goto(base+'/#dashboard');
  await family.page.getByText('Confirm visit',{exact:true}).first().click();
  await family.page.getByText('Move visit here').click();
  await family.page.locator('.visit-card').filter({hasText:'11:00'}).getByText('Confirmed',{exact:true}).waitFor();
  await admin.page.goto(base+'/#dashboard');
  await admin.page.click('[data-operations-section="Visits"]');
  await admin.page.locator('[data-operations-panel="Visits"]').getByText('Confirmed',{exact:true}).waitFor();
  for (const {page} of [admin,pro,family]) {
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),page.url());
  }
  await family.page.getByText('Cancel visit',{exact:true}).click();
  await family.page.locator('.visit-card').waitFor({state:'detached'});
  await pro.page.reload();
  await pro.page.click('.visit-history summary');
  await pro.page.locator('.visit-history').getByText('Cancelled',{exact:true}).waitFor();
  await pro.page.click('.visit-offer summary');
  await pro.page.fill('.visit-offer [name=start]',date+'T09:00');
  await pro.page.selectOption('.visit-offer [name=weeks]','4');
  await pro.page.click('.visit-offer [type=submit]');
  await pro.page.locator('.visit-dates').waitFor();
  await family.page.reload();
  await family.page.click('.visit-dates summary');
  assert.equal(await family.page.locator('.visit-dates li').count(),4);
  await family.page.getByText('Confirm 4 visits').click();
  const cards = family.page.locator('.visit-card');
  await cards.nth(3).waitFor();
  assert.ok(await family.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await cards.nth(1).getByText('Cancel this visit',{exact:true}).click();
  await cards.nth(3).waitFor({state:'detached'});
  assert.equal(await cards.count(),3);
  await cards.nth(1).getByText('Cancel this and later visits').click();
  await cards.nth(1).waitFor({state:'detached'});
  assert.equal(await cards.count(),1);
  await admin.page.reload();
  await admin.page.click('[data-operations-section="Visits"]');
  const schedule = admin.page.locator('[data-operations-panel="Visits"]');
  await schedule.getByText('Confirmed',{exact:true}).waitFor();
  assert.equal(await schedule.getByText('Confirmed',{exact:true}).count(),1);
  await pro.page.reload();
  await pro.page.fill('[data-time-off-editor] [name=start]',date+'T08:00');
  await pro.page.fill('[data-time-off-editor] [name=end]',date+'T10:00');
  await pro.page.getByText('Review affected visits',{exact:true}).click();
  await pro.page.getByText('Confirmed visits needing attention',{exact:true}).waitFor();
  await pro.page.getByText('Save time off',{exact:true}).click();
  await pro.page.getByText('Withdraw time off',{exact:true}).waitFor();
  await family.page.reload();
  await family.page.getByText('Needs attention',{exact:true}).waitFor();
  await family.page.getByText('Request a new time',{exact:true}).click();
  await family.page.getByText('New time requested.',{exact:false}).first().waitFor();
  assert.equal(await family.page.getByText('Request a new time',{exact:true}).count(),0);
  await pro.page.reload();
  await pro.page.getByText('The family is waiting for another time.',{exact:false}).waitFor();
  await admin.page.reload();
  await admin.page.click('[data-operations-section="Time off"]');
  await admin.page.getByText('Professional time off',{exact:true}).waitFor();
  await pro.page.getByText('Withdraw time off',{exact:true}).click();
  await pro.page.getByText('No current or upcoming time off.',{exact:true}).waitFor();
  await family.page.reload();
  assert.equal(await family.page.getByText('Needs attention',{exact:true}).count(),0);
  const backup=await session('backup','professional',390);
  await backup.post('profile',{...service,experience:4,skills:'Home meals',availability:'Daily',charges:100,charges_unit:'visit',consent:true,visible:true});
  const backupId=(await admin.post('admin/queue',{queue:'professionals'})).items.find(p=>p.name==='backup').user_id;
  await admin.post('admin/review',{id:backupId,approved:true});
  await family.page.getByText('Request replacement',{exact:true}).click();
  await family.page.getByText('Waiting for the team to find a professional',{exact:true}).waitFor();
  await admin.page.reload();
  await admin.page.click('[data-operations-section="Replacements"]');
  await admin.page.getByText('Find available professionals',{exact:true}).click();
  await admin.page.selectOption('[name=professional]',String(backupId));
  await admin.page.getByText('Propose replacement',{exact:true}).click();
  await backup.page.goto(base+'/#dashboard');
  await backup.page.getByText('Accept replacement visit',{exact:true}).click();
  await family.page.reload();
  await family.page.getByText('Confirm replacement',{exact:true}).click();
  await family.page.getByText('Confirm replacement',{exact:true}).waitFor({state:'detached'});
  await family.page.locator('.visit-card').filter({hasText:'backup'}).getByText('Confirmed',{exact:true}).waitFor();
  await backup.page.reload();
  await backup.page.getByText('Confirmed',{exact:true}).waitFor();
  for(const {page} of [family,backup]) assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.deepEqual(errors,[]);
  console.log('Professional offers, family confirmation, reschedule, admin schedule, weekly confirmation and partial cancellation passed.');
} finally {
  await browser?.close();
  server.closeAllConnections();
  server.close();
}
