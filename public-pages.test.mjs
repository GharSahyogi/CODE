import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {publicPage, publicPaths} from './public-pages.mjs';
const template = readFileSync(new URL('./public/index.html', import.meta.url), 'utf8');
const plan = {id:7,category:'Cooking',name:'Weekday dinners',summary:'',includes:'',visits:22,visit_minutes:90,price_paise:850000,period:'month',notice_days:7};
test('public routes have canonical metadata and unknown routes are rejected', () => {
  for (const path of publicPaths) {
    const html = publicPage(path, template);
    assert.ok(html.includes(`href="https://gharsahyogi.in${path}"`));
    assert.match(html, /<title>[^<]+GharSahyogi<\/title>/);
    assert.doesNotMatch(html, /Prices:|To be declared/);
  }
  assert.equal(publicPage('/missing', template), null);
});
test('information routes contain their own content and professional entry point', () => {
  assert.match(publicPage('/privacy', template), /Retention periods/);
  assert.match(publicPage('/join', template), /data-action="professional"/);
});

test('service deep links and catalogue search have distinct initial documents', () => {
  const cooking = publicPage('/services/cooking', template);
  assert.match(cooking, /<h1>Cooking<\/h1>/);
  assert.match(cooking, /Meal preparation for your household/);
  const catalogue = publicPage('/services', template);
  assert.match(catalogue, /<h1>Our services<\/h1>/);
  assert.match(catalogue, /class="catalogue-grid" data-service-grid/);
  assert.equal((catalogue.match(/class="catalogue-card"/g) || []).length, 4);
  assert.match(catalogue, /data-catalogue-search/);
  assert.doesNotMatch(catalogue, /class="home-hero"/);
});

test('structured data follows each public route without speculative pricing', () => {
  for (const path of publicPaths) {
    const html = publicPage(path, template);
    const data = JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/)[1]);
    assert.equal(data.url, 'https://gharsahyogi.in' + path);
    assert.ok(data.description);
    if (path === '/') assert.equal(data.publisher.name, 'GharSahyogi');
    if (path === '/services') assert.equal(data.itemListElement.length, 4);
    if (path.startsWith('/services/')) {
      assert.equal(data['@type'], 'Service');
      assert.equal(data.provider.name, 'GharSahyogi');
      assert.equal(data.offers, undefined);
    }
  }
});

test('registration, care requests and professional profiles show required consent and privacy links', async () => {
  const {form} = await import('./public/components.js');
  const {subscribeView} = await import('./public/family-view.js');
  const {professionalView} = await import('./public/operations-view.js');
  const profile = professionalView({enquiries:[]}, ['Cooking']);
  for (const html of [form('register','','Register',''),subscribeView('Cooking',{plans:[plan],place:{}}),profile]) {
    assert.match(html, /type="checkbox"[^>]*required/);
    assert.match(html, /href="\/privacy"/);
  }
  assert.doesNotMatch(profile, /name="directoryConsent"[^>]*(checked|required)/);
});

test('request summaries distinguish visit lengths and unqualified legacy amounts', async () => {
  const {rate,visitLength} = await import('./public/components.js');
  assert.match(rate(450,'hour'),/450 per hour/);
  assert.match(rate(450,null),/period unspecified/);
  assert.equal(visitLength(90),'1 hr 30 min');
  assert.equal(visitLength(undefined),'');
});

test('the week planner uses request ids and describes a plan in plain words', async () => {
  const {planner, describePlan, planComplete} = await import('./public/planner.js');
  const {weekdays, dayParts} = await import('./public/areas.js');
  const html = planner();
  for (const [id] of [...weekdays, ...dayParts]) assert.match(html, new RegExp(`value="${id}"`));
  const plan = (days, periods) => ({category:'Cooking', days, periods});
  assert.equal(describePlan(plan(['mon','tue','wed','thu','fri'],['evening'])), 'Cooking on weekdays, in the evening.');
  assert.equal(describePlan(plan(['sun','mon'],['morning','night'])), 'Cooking on Mondays and Sundays, in the morning and at night.');
  assert.equal(describePlan(plan([],['evening'])), 'Choose at least one day.');
  assert.equal(planComplete(plan(['mon'],[])), false);
});

test('planned days and times arrive checked in the subscription form', async () => {
  const {subscribeView} = await import('./public/family-view.js');
  const html = subscribeView('Cooking',{plans:[plan],place:{city:'',locality:''},times:{days:['sat'],periods:['morning']}});
  assert.match(html, /value="sat" data-multi checked/);
  assert.match(html, /value="morning" data-multi checked/);
  assert.equal((html.match(/data-multi checked/g) || []).length, 2);
});

test('no page offers a request, and a service without a price says so', () => {
  for (const site of [{}, {plans:[plan]}]) for (const path of publicPaths.filter(path => !['/privacy','/terms'].includes(path))) {
    assert.doesNotMatch(publicPage(path, template, site).replace(/<script[\s\S]*?<\/script>/g, ''), /Request |Send a request|your request/i, path);
  }
  assert.match(publicPage('/plans', template, {plans:[plan]}), /₹8,500 per month[\s\S]*About ₹386 a visit/);
  assert.equal((publicPage('/plans', template, {plans:[plan]}).match(/aren’t published yet/g)).length, 3);
});

test('families choose the kind of help first when a service has more than one', async () => {
  const {planChoice} = await import('./public/site-data.js');
  const make = (id, kind, price) => ({...plan, id, kind, price_paise:price, name:'Plan ' + id, summary:'About ' + kind});
  const plans = [make(1, 'Everyday help', 100000), make(2, 'Everyday help', 300000), make(3, 'More help', 200000), make(4, 'More help', 400000)];
  const page = publicPage('/services/cooking', template, {plans});
  assert.equal(page.match(/type="radio" name="kind-cooking"/g).length, 2);
  assert.match(page, /value="0" checked>\s*<span><strong[^>]*>(<span[^>]*>)?Everyday help[\s\S]*From ₹1,000 per month[\s\S]*More help[\s\S]*From ₹2,000 per month/);
  assert.equal(page.match(/<div class="plan-list">/g).length, 2);
  assert.ok(!publicPage('/services/cooking', template, {plans:plans.slice(0, 2)}).includes('kind-choice'), 'one kind needs no choice');
  const form = planChoice(plans, 4);
  assert.deepEqual([...form.matchAll(/value="(\d)"[^>]*checked/g)].map(match => match[1]), ['4'], 'the plan they pressed stays chosen');
  assert.deepEqual([...form.matchAll(/value="(\d)"/g)].map(match => match[1]), ['1', '2', '3', '4']);
  assert.match(planChoice(plans), /value="1"[^>]*checked/);
});

test('the planner counts a month of visits and suggests the closest plan', async () => {
  const {closestPlan, planner, visitsIn} = await import('./public/planner.js');
  const weekdays = ['mon','tue','wed','thu','fri'];
  assert.equal(visitsIn({days:weekdays, periods:['evening']}), 22);
  assert.equal(visitsIn({days:weekdays, periods:['morning','evening']}), 43);
  assert.equal(visitsIn({days:[], periods:['evening']}), 0);
  const twice = {...plan, id:8, visits:44};
  assert.equal(closestPlan([plan, twice], 'Cooking', 43).id, 8);
  assert.equal(closestPlan([plan, twice], 'Babysitter', 4), null);
  // One price for three months is compared by what it costs a month.
  const pack = {...plan, id:9, price_paise:plan.price_paise * 3 - 100, months:3};
  assert.equal(closestPlan([plan, pack], 'Cooking', 22).id, 9);
  assert.match(publicPage('/plans', template, {plans:[pack]}), /₹25,499 for 3 months[\s\S]*About ₹386 a visit/);
  assert.match(planner({plans:[plan]}), /name="plan" value="7"/);
  assert.match(planner(), /aren’t published yet/);
});

test('assets revalidate with ETags, media is cached and broken links get a page', async t => {
  Object.assign(process.env, {GHARS_TEST:'1', DB_PATH:':memory:', DELIVERY_PROVIDER:'stub'});
  const {createServer} = await import('node:http');
  const {servePublic} = await import('./src/static.mjs');
  const server = createServer((req, res) => {
    try { servePublic(req, res, new URL(req.url, 'http://localhost').pathname); }
    catch (error) { res.statusCode = error.status; res.end(error.message); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const base = 'http://127.0.0.1:' + server.address().port;
  for (const path of ['/', '/style.css', '/app.js']) {
    const first = await fetch(base + path);
    assert.equal(first.status, 200);
    assert.equal(first.headers.get('cache-control'), 'no-cache');
    const again = await fetch(base + path, {headers:{'If-None-Match':first.headers.get('etag')}});
    assert.equal(again.status, 304, path);
  }
  assert.match((await fetch(base + '/care/anek-latin.woff2')).headers.get('cache-control'), /max-age=604800/);
  const moved = await fetch(base + '/services/nanny?lang=hi', {redirect:'manual'});
  assert.deepEqual([moved.status, moved.headers.get('location')], [301, '/services/babysitting?lang=hi']);
  const missing = await fetch(base + '/nope', {headers:{Accept:'text/html'}});
  assert.equal(missing.status, 404);
  assert.match(await missing.text(), /We can’t find that page/);
  const plain = await fetch(base + '/nope.js');
  assert.equal(await plain.text(), 'Page unavailable.');
});

test('babysitter and japa maid explain how they differ and link to each other', async () => {
  const {services} = await import('./public/services.js');
  const [sitter, japa] = ['babysitting','japa-maid'].map(id => services.find(item => item.id === id));
  for (const key of ['summary','chooseFor']) assert.notEqual(sitter[key], japa[key]);
  assert.match(publicPage('/services/babysitting', template), /class="service-compare">[^<]+<a href="\/services\/japa-maid"/);
  assert.match(publicPage('/services/japa-maid', template), /class="service-compare">[^<]+<a href="\/services\/babysitting"/);
  const {findServices} = await import('./public/catalogue-view.js');
  for (const word of ['nanny', 'babysitting', 'baby sitter', 'नैनी']) assert.equal(findServices(word)[0].id, 'babysitting', word);
});

test('weekly, monthly and per-visit plans are compared over the same month', async () => {
  const {closestPlan, planner, visitsIn} = await import('./public/planner.js');
  const offer = (id, period, visits, rupees) => ({...plan, id, period, visits, price_paise:rupees * 100});
  const [few, weekly, single] = [offer(1, 'month', 15, 5000), offer(2, 'week', 5, 1500), offer(3, 'visit', null, 400)];
  assert.equal(closestPlan([few, weekly], 'Cooking', 20).id, 2, 'five a week is about twenty a month');
  assert.equal(closestPlan([offer(4, 'month', 8, 1000), offer(5, 'week', 1, 400)], 'Cooking', visitsIn({days:['fri'], periods:['evening']})).id, 5);
  // Plans that fit equally well are ordered by what the month costs, not by the price of one week or visit.
  const full = offer(6, 'month', 21, 6000);
  assert.equal(closestPlan([single, weekly, full], 'Cooking', 22).id, 6);
  assert.equal(closestPlan([single, weekly], 'Cooking', 22).id, 2);
  assert.equal(closestPlan([offer(8, 'visit', null, 10), full], 'Cooking', 22).id, 6, 'a single visit is not suggested in place of a monthly plan');
  assert.equal(closestPlan([single], 'Cooking', 22).id, 3);
  assert.equal(closestPlan([offer(7, 'month', null, 10), full], 'Cooking', 22).id, 6, 'a plan that names no visits comes last');
  assert.match(planner({plans:[weekly]}), /₹1,500 per week<\/p>\s*<p>About ₹6,500 a month/);
  assert.doesNotMatch(planner({plans:[full]}), /<p>About/);
});
