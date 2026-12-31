import test from 'node:test';
import assert from 'node:assert/strict';
import { policyHtml, policyKinds } from './public/policy-text.js';
import { hindiForPolicy, translations } from './src/business/policy-translations.mjs';

const publication = Date.parse('2026-12-30T19:00:00Z'); // 31 December in India.
const structure = html => html.match(/<[^>]+>/g);
const numbers = text => text.match(/\d+%?/g);

for (const kind of Object.keys(policyKinds)) {
  test(kind + ' Hindi matches the published structure and numbers, and only that edition', () => {
    const { english, hindi } = translations[kind];
    const policy = { kind, body:english, published_at:publication, body_hi:'' };
    assert.equal(hindiForPolicy(policy), hindi);
    assert.equal(hindiForPolicy({...policy, body:english.replaceAll('\n','\r\n')}), hindi);
    assert.deepEqual(structure(policyHtml(hindi)), structure(policyHtml(english)));
    assert.deepEqual(numbers(hindi), numbers(english));
    for (const block of hindi.split('\n').filter(Boolean)) {
      assert.match(block, /[अ-ह]/);
    }
    assert.equal(hindiForPolicy({...policy, body:english + ' Updated.'}), '');
    assert.equal(hindiForPolicy({...policy, published_at:publication + 86400000}), '');
    assert.equal(hindiForPolicy({...policy, body_hi:'टीम की अपनी प्रति'}), 'टीम की अपनी प्रति');
  });
}
