import assert from 'node:assert/strict';
import { test } from 'node:test';
import { policyGaps, policyHtml } from './public/policy-text.js';
import { policyDrafts } from './src/business/policy-drafts.mjs';
import { paise } from './src/money.mjs';
import { call, care, join, request, signInAdmin } from './scripts/test-app.mjs';

const admin = await signInAdmin();
const family = await join('First Family', 'family');
const page = async path => (await request(path)).text;

test('only administrators can read or change business settings', async () => {
  for (const [path, body] of [['admin/settings', {}], ['admin/settings/save', {key:'booking', review:false}], ['admin/policies', {}], ['admin/policies/save', {}],
    ['admin/policies/publish', {}], ['admin/areas', {}], ['admin/areas/open', {}], ['admin/areas/close', {id:1}], ['admin/plans', {}], ['admin/plans/save', {}], ['admin/plans/status', {id:1}]]) {
    await call(path, body, family, 403);
    await call(path, body, undefined, 401);
  }
});

test('nothing public changes until the founder fills it in', async () => {
  const home = await page('/');
  assert.ok(!home.includes('<address>'));
  assert.match(home, /id="site-data">\{"plans":\[\],"areas":\[\]\}/);
  assert.ok(!(await page('/services/cooking')).includes('data-plan='), 'no price is invented');
  assert.equal((await request('/cancellation', {headers:{accept:'text/html'}})).status, 404);
  assert.match(await page('/terms'), /pending approval/);
  assert.deepEqual((await call('session')).policies, []);
  assert.ok(!(await page('/sitemap.xml')).includes('/cancellation'));
});

test('business details are checked, escaped and shown everywhere', async () => {
  await call('admin/settings/save', {key:'business', email:'not an email'}, admin, 400);
  await call('admin/settings/save', {key:'unknown'}, admin, 400);
  await call('admin/settings/save', {key:'business', legal_name:'Test <b>& Sons</b> $& Co', address:'1 Test Road, Pune', email:'help@example.test', unknown:'dropped'}, admin);
  const footer = await page('/services');
  assert.ok(footer.includes('Test &lt;b&gt;&amp; Sons&lt;/b&gt; $&amp; Co'));
  assert.ok(footer.includes('help@example.test'));
  assert.equal((await call('admin/settings', {}, admin)).business.unknown, undefined);
  assert.match(await page('/help'), /<h2>Contact us<\/h2><p><a href="mailto:help@example\.test">help@example\.test<\/a><\/p>/);
  assert.match(await page('/privacy'), /You can also reach us at <a href="mailto:help@example\.test">/);
  assert.ok(!(await page('/how-it-works')).includes('we ask them straight away'));
  await call('admin/settings/save', {key:'booking', review:false}, admin);
  assert.ok((await page('/how-it-works')).includes('we ask them straight away'));
  await call('admin/settings/save', {key:'booking', review:true}, admin);
});

test('a policy is published only when it is complete, and is then frozen', async () => {
  for (const [kind, text] of Object.entries(policyDrafts)) assert.ok(policyGaps(text, {}).length, kind + ' starts with decisions to make');
  assert.equal(policyHtml('## A <i>\n\nOne\ntwo\n\n- x\n- y'), '<h2>A &lt;i&gt;</h2><p>One two</p><ul><li>x</li><li>y</li></ul>');

  const text = '## Our terms\n\n{business} runs this site from {address}.\n\n[Decide: which courts apply]';
  await call('admin/policies/publish', {kind:'terms', revision:0, approved:true}, admin, 409);
  await call('admin/policies/save', {kind:'terms', body:text, revision:0}, admin);
  await call('admin/policies/save', {kind:'terms', body:text, revision:0}, admin, 409); // Someone saved first.
  const blocked = await call('admin/policies/publish', {kind:'terms', revision:1, approved:true}, admin, 409);
  assert.match(blocked.error, /which courts apply/);
  await call('admin/policies/save', {kind:'terms', body:text.replace(/\[Decide.*\]/, 'Pune courts apply.'), revision:1}, admin);
  await call('admin/policies/publish', {kind:'terms', revision:2, approved:false}, admin, 400);
  assert.match(await page('/terms'), /pending approval/, 'a draft is not public');
  await call('admin/policies/publish', {kind:'terms', revision:2, approved:true}, admin);
  const live = await page('/terms');
  assert.match(live, /Pune courts apply/);
  assert.ok(live.includes('$&amp; Co runs this site from 1 Test Road'));

  // Changing the details later does not rewrite what people accepted.
  await call('admin/settings/save', {key:'business', legal_name:'New Name', address:'2 Other Road'}, admin);
  assert.ok((await page('/terms')).includes('1 Test Road'));

  const [{id}] = (await call('session')).policies;
  assert.deepEqual((await call('dashboard', undefined, family)).policies.map(item => item.id), [id]);
  await call('policies/accept', {ids:String(id)}, family);
  assert.deepEqual((await call('dashboard', undefined, family)).policies, []);
  const second = await join('Second Family', 'family', {policies:String(id)});
  assert.deepEqual((await call('dashboard', undefined, second)).policies, []);
  const {policies} = await call('admin/policies', {}, admin);
  assert.equal(policies.find(item => item.kind === 'terms').versions[0].accepted, 2);

  // An extra policy adds a page, a footer link and a sitemap entry.
  await call('admin/policies/save', {kind:'complaints', body:'Write to us and we will answer you within two days.', revision:0}, admin);
  await call('admin/policies/publish', {kind:'complaints', revision:1, approved:true}, admin);
  assert.match(await page('/complaints'), /answer you within two days/);
  assert.match(await page('/'), /<a href="\/complaints">Complaints<\/a>/);
  assert.ok((await page('/sitemap.xml')).includes('/complaints'));
});

test('requests outside open areas are offered the waiting list', async () => {
  await call('requirements', care, family); // No areas are listed, so everywhere is open.
  await call('admin/areas/open', {category:'Cooking', city:'atlantis'}, admin, 400);
  await call('admin/areas/open', {category:'Cooking', city:'pune', localities:'Aundh, Kothrud'}, admin);
  const refused = await call('requirements', care, family, 409);
  assert.equal(refused.code, 'not_open');
  assert.match(refused.error, /cooking in Baner in Pune yet/);
  await call('waiting-list/join', care, family);
  await call('waiting-list/join', care, family); // Asking twice counts once.
  assert.deepEqual((await call('admin/areas', {}, admin)).waiting, [{category:'Cooking', city:'pune', locality:'Baner', families:1}]);
  await call('requirements', {...care, locality:'aundh'}, family);
  await call('requirements', {...care, category:'Babysitter', locality:'Aundh'}, family, 409);
  assert.match(await page('/services/cooking'), /Open in Aundh and Kothrud in Pune/);
  assert.match(await page('/services/babysitting'), /Not open yet/);

  // An open area is no use without a price, so families hear once both are there.
  const told = async () => (await call('notifications', undefined, family)).notifications.some(item => item.kind === 'area_opened');
  await call('admin/areas/open', {city:'pune'}, admin);
  assert.equal(await told(), false);
  await call('admin/plans/save', {category:'Cooking', name:'Weeknights', price:'9000', period:'month', visits:22}, admin);
  const {plans:[plan]} = await call('admin/plans', {}, admin);
  await call('admin/plans/status', {id:plan.id, status:'published', revision:plan.revision}, admin);
  await call('waiting-list/join', care, family, 409);
  await call('admin/plans/status', {id:plan.id, status:'retired'}, admin);
  assert.ok((await call('notifications', undefined, family)).notifications.some(item => item.kind === 'area_opened'));
  assert.deepEqual((await call('admin/areas', {}, admin)).waiting, []);
  await call('requirements', {...care, again:true}, family);

  // Closing the last area closes the service. Only the team opens it everywhere again.
  for (const {id} of (await call('admin/areas', {}, admin)).areas) await call('admin/areas/close', {id}, admin);
  const empty = await call('admin/areas', {}, admin);
  assert.deepEqual([empty.areas, empty.limited], [[], true]);
  for (const area of [{}, {city:'delhi-ncr', locality:'Sector 56'}]) assert.equal((await call('requirements', {...care, ...area}, family, 409)).code, 'not_open');
  assert.match(await page('/services/cooking'), /Not open yet/);
  await call('waiting-list/join', care, family);
  await call('admin/areas/limit', {limited:false}, family, 403);
  await call('admin/areas/limit', {limited:'maybe'}, admin, 400);
  await call('admin/areas/limit', {limited:false}, admin);
  assert.ok(!(await page('/services/cooking')).includes('Not open yet'));
  await call('requirements', {...care, again:true}, family);
});

test('money is exact', () => {
  for (const [text, value] of [['4500', 450000], ['4,500.5', 450050], ['0.07', 7], [12, 1200]]) assert.equal(paise({price:text}, 'price'), value);
  for (const text of ['', '-5', '1.234', '1e3', 'abc', '99999999']) assert.throws(() => paise({price:text}, 'price'));
});

test('a plan for a single visit has no notice period', async () => {
  const visit = {category:'Elderly care', name:'Two-hour visit', price:'599', period:'visit', visit_minutes:120, notice_days:7, includes:''};
  await call('admin/plans/save', visit, admin);
  const find = async () => (await call('admin/plans', {}, admin)).plans.find(plan => plan.name === visit.name);
  let saved = await find();
  assert.equal(saved.notice_days, null);
  await call('admin/plans/status', {id:saved.id, status:'published', revision:saved.revision}, admin);
  const shown = await page('/services/elderly-care');
  assert.ok(shown.includes('2 hr each visit') && !shown.includes('notice to stop'));
  // The same plan as a monthly one keeps its notice.
  await call('admin/plans/save', {...visit, id:saved.id, revision:saved.revision, period:'month'}, admin);
  saved = await find();
  assert.equal(saved.notice_days, 7);
  await call('admin/plans/status', {id:saved.id, status:'retired'}, admin);
});

test('plans are drafts until published and appear on their service page', async () => {
  const plan = {category:'Cooking', name:'Weekday dinners', price:'9000.50', period:'month', visits:20, visit_minutes:90, notice_days:7, includes:'- Dinner for four\nTidying the kitchen'};
  await call('admin/plans/save', {...plan, price:'free'}, admin, 400);
  await call('admin/plans/save', {...plan, period:'year'}, admin, 400);
  await call('admin/plans/save', plan, admin);
  const saved = (await call('admin/plans', {}, admin)).plans.find(item => item.name === plan.name);
  assert.equal(saved.price_paise, 900050);
  assert.ok(!(await page('/services/cooking')).includes('Weekday dinners'));
  await call('requirements', {...care, plan:saved.id, plan_revision:1}, family, 409);
  await call('admin/plans/status', {id:saved.id, status:'published', revision:9}, admin, 409);
  await call('admin/plans/status', {id:saved.id, status:'published', revision:1}, admin);
  const shown = await page('/services/cooking');
  for (const text of ['Weekday dinners', '₹9,000.50 per month', '20 visits a month', '7 days’ notice to stop', '<li>Dinner for four</li>']) assert.ok(shown.includes(text), text);
  assert.ok(!(await page('/services/babysitting')).includes('data-plan='));
  await call('requirements', {...care, category:'Babysitter', plan:saved.id, plan_revision:1}, family, 409);
  await call('requirements', {...care, plan:saved.id, plan_revision:1}, family);
  assert.equal((await call('dashboard', undefined, family)).requirements[0].plan_name, 'Weekday dinners');
  assert.equal((await call('admin/queue', {queue:'requests'}, admin)).items[0].plan_name, 'Weekday dinners');
  await call('admin/plans/save', {...plan, id:saved.id, revision:0}, admin, 409);
  // Text from the settings cannot break out of the page or its data.
  await call('admin/plans/save', {...plan, id:saved.id, revision:1, name:'</script><img src=x onerror=alert(1)>'}, admin);
  const hostile = await page('/services/cooking');
  assert.ok(!hostile.includes('</script><img') && !hostile.includes('<img src=x'));
  assert.ok(hostile.includes('\\u003c/script>'));
  await call('admin/plans/status', {id:saved.id, status:'draft'}, admin);
  assert.ok(!(await page('/services/cooking')).includes('Weekday dinners'));
});
