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
