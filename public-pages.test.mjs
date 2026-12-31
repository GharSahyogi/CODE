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

test('the homepage asks for days and times with the ids a subscription uses, and says them in plain words', async () => {
  const {describePlan} = await import('./public/planner.js');
  const {weekdays, dayParts} = await import('./public/areas.js');
  const home = publicPage('/', template);
  for (const [id] of [...weekdays, ...dayParts]) assert.match(home, new RegExp(`form="plan-form" name="(days|periods)" value="${id}"`));
  const plan = (days, periods) => ({category:'Cooking', days, periods});
  assert.equal(describePlan(plan(['mon','tue','wed','thu','fri'],['evening'])), 'Cooking on weekdays, in the evening.');
  assert.equal(describePlan(plan(['sun','mon'],['morning','night'])), 'Cooking on Mondays and Sundays, in the morning and at night.');
  assert.equal(describePlan(plan([],['evening'])), 'Choose your days and times, or add them later.');
  assert.equal(describePlan(plan(['mon'],[])), 'Choose at least one time of day.');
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

test('plans of more than one kind are listed under the name of each kind', async () => {
  const {planChoice} = await import('./public/site-data.js');
  const make = (id, kind, price) => ({...plan, id, kind, price_paise:price, name:'Plan ' + id, summary:'About ' + kind});
  const plans = [make(1, 'Everyday help', 100000), make(2, 'Everyday help', 300000), make(3, 'More help', 200000), make(4, 'More help', 400000)];
  const page = publicPage('/services/cooking', template, {plans});
  assert.match(page, /kind-heading"><span[^>]*>Everyday help[\s\S]*₹1,000 per month[\s\S]*₹3,000 per month[\s\S]*kind-heading"><span[^>]*>More help[\s\S]*₹2,000 per month[\s\S]*₹4,000 per month/);
  assert.equal(page.match(/<ul class="plan-list">/g).length, 2);
  assert.ok(!publicPage('/services/cooking', template, {plans:plans.slice(0, 2)}).includes('kind-heading'), 'one kind needs no heading');
  const form = planChoice(plans, 4);
  assert.deepEqual([...form.matchAll(/value="(\d)"[^>]*checked/g)].map(match => match[1]), ['4'], 'the plan they pressed stays chosen');
  assert.deepEqual([...form.matchAll(/value="(\d)"/g)].map(match => match[1]), ['1', '2', '3', '4']);
  assert.match(planChoice(plans), /value="1"[^>]*checked/);
});

test('the price builder only ends on a published plan', async () => {
  const {choosePlan, planner} = await import('./public/planner.js');
  const offer = (id, name, period, hours, rupees, more = {}) => ({...plan, id, name, period, visit_minutes:hours * 60, visits:period === 'visit' ? null : 26, price_paise:rupees * 100, ...more});
  const plans = [offer(1, 'One visit, 4 hours', 'visit', 4, 1000), offer(2, 'One visit, 6 hours', 'visit', 6, 1500), offer(3, 'Monthly, 4 hours', 'month', 4, 15000), offer(4, 'Monthly, 8 hours', 'month', 8, 25000)];
  const pick = choice => choosePlan(plans, {category:'Cooking', ...choice}).plan.id;
  assert.equal(pick({}), 3, 'it starts on the smallest monthly plan');
  assert.equal(pick({often:'One visit', hours:'360'}), 2);
  assert.equal(pick({often:'Every month', hours:'360'}), 3, 'no monthly plan is 6 hours, so it falls back');
  const hours = choosePlan(plans, {category:'Cooking', often:'One visit'}).groups.find(group => group.name === 'hours').options;
  assert.deepEqual(hours.map(option => [option.value, option.open]), [['240', true], ['360', true], ['480', false]]);
  assert.equal(choosePlan(plans, {category:'Babysitter'}).plan, null);

  // Two plans of the same length are told apart by the kind of help, or by their names when the founder gave no kind.
  const same = [offer(5, 'Baby care, 8 hours', 'month', 8, 25000), offer(6, 'Mother and baby care, monthly', 'month', 8, 40000), offer(7, 'Mother and baby care, 3 months', 'month', 8, 90000, {months:3})];
  const kinds = choosePlan(same, {category:'Cooking', kind:'Mother and baby care', often:'3 months'});
  assert.deepEqual(kinds.groups[0].options.map(option => option.value), ['Baby care', 'Mother and baby care']);
  assert.equal(kinds.plan.id, 7);
  assert.equal(choosePlan(same, {category:'Cooking', kept:'7'}).plan.id, 7, 'a plan chosen earlier is found by its id');

  const html = planner({plans:same.slice(2)});
  assert.match(html, /name="plan" value="7"/);
  assert.match(html, /₹90,000 for 3 months[\s\S]*₹1,154 a visit, ₹144 an hour/);
  assert.match(planner(), /Prices coming soon[\s\S]*Tell me when it opens/);
  assert.match(publicPage('/plans', template, {plans:same}), /₹90,000 for 3 months[\s\S]*About ₹1,154 a visit/);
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
  assert.match((await fetch(base + '/fonts/fraunces.woff2')).headers.get('cache-control'), /max-age=604800/);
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
