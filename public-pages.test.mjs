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
