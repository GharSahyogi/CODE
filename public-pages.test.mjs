import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {publicPage, publicPaths} from './public-pages.mjs';
const template = readFileSync(new URL('./public/index.html', import.meta.url), 'utf8');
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
  const {requestView} = await import('./public/family-view.js');
  const {professionalView} = await import('./public/operations-view.js');
  const profile = professionalView({enquiries:[]}, ['Cooking']);
  for (const html of [form('register','','Register',''),requestView('Cooking',['Cooking'],'Delhi'),profile]) {
    assert.match(html, /type="checkbox"[^>]*required/);
    assert.match(html, /href="\/privacy"/);
  }
  assert.doesNotMatch(profile, /name="directoryConsent"[^>]*(checked|required)/);
});

test('request summaries distinguish visit lengths and unqualified legacy amounts', async () => {
  const {rate,scheduleText} = await import('./public/components.js');
  assert.match(rate(450,'hour'),/450 per hour/);
  assert.match(rate(450,null),/period unspecified/);
  assert.equal(scheduleText({schedule:'Monday',duration_minutes:90}),'Monday · 1 hr 30 min per visit');
  assert.equal(scheduleText({schedule:'Morning'}),'Morning');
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

test('planned days and times arrive checked in the request form', async () => {
  const {requestView} = await import('./public/family-view.js');
  const html = requestView('Cooking',['Cooking'],{city:'',locality:''},{days:['sat'],periods:['morning']});
  assert.match(html, /value="sat" data-multi checked/);
  assert.match(html, /value="morning" data-multi checked/);
  assert.equal((html.match(/data-multi checked/g) || []).length, 2);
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
  const missing = await fetch(base + '/nope', {headers:{Accept:'text/html'}});
  assert.equal(missing.status, 404);
  assert.match(await missing.text(), /We can’t find that page/);
  const plain = await fetch(base + '/nope.js');
  assert.equal(await plain.text(), 'Page unavailable.');
});

test('babysitting and nanny services explain how they differ and link to each other', async () => {
  const {services} = await import('./public/services.js');
  const [babysitting, nanny] = ['babysitting','nanny'].map(id => services.find(item => item.id === id));
  for (const key of ['summary','chooseFor']) assert.notEqual(babysitting[key], nanny[key]);
  assert.notEqual(babysitting.includes[0], nanny.includes[0]);
  assert.notEqual(babysitting.excludes[0], nanny.excludes[0]);
  assert.match(publicPage('/services/babysitting', template), /class="service-compare">[^<]+<a href="\/services\/nanny"/);
  assert.match(publicPage('/services/nanny', template), /class="service-compare">[^<]+<a href="\/services\/babysitting"/);
});
