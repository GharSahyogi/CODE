import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { call, connect, join, professional, request, signInAdmin } from './scripts/test-app.mjs';

const { paths } = JSON.parse(readFileSync(new URL('./docs/openapi.json', import.meta.url)));
const routes = Object.entries(paths).flatMap(([path, methods]) => Object.keys(methods).map(method => ({path, method:method.toUpperCase(), role:methods[method]['x-role']})));
const admin = await signInAdmin();
const family = await join('Robust Family', 'family');
const cook = await professional(admin, 'Robust Cook');
const pair = await connect(admin, family, cook);
await call('admin/agreements/offer', {enquiry:pair.enquiry, title:'Test', price:'10', period:'month', starts_on:'2026-01-01'}, admin);

// Values that are missing, the wrong type, out of range or hostile.
const strange = [undefined, null, '', ' ', 'x', '-1', '1e9', '0', 0, -1, 1.5, 1, 9e15, 1e400, true, false, [], [1], {}, {id:1}, "'; DROP TABLE users;--", '<script>', '2027-02-30', '\u0000', 'a'.repeat(5000)];
const names = [...new Set(Object.values(paths).flatMap(methods => Object.values(methods)).flatMap(operation => {
  let schema = operation.requestBody?.content['application/json']?.schema ?? {};
  if (schema.$ref) schema = JSON.parse(readFileSync(new URL('./docs/openapi.json', import.meta.url))).components.schemas[schema.$ref.split('/').at(-1)];
  return Object.keys(schema.properties ?? {});
}))];

test('every administrator route refuses everyone else', async () => {
  const guarded = routes.filter(route => route.path.startsWith('/admin/'));
  assert.ok(guarded.length > 40);
  for (const {path, method} of guarded) {
    for (const [cookie, expected] of [[undefined, 401], [family, 403], [cook.cookie, 403]]) {
      const {status} = await request('/api/v1' + path, {method, body:{}, cookie});
      assert.equal(status, expected, path);
    }
  }
  for (const {path, method, role} of routes.filter(route => ['family', 'professional', 'admin'].includes(route.role))) {
    const {status} = await request('/api/v1' + path, {method, body:method === 'GET' ? undefined : {}});
    assert.equal(status, 401, `${path} needs a ${role}`);
  }
});

test('strange input is refused politely and never breaks the server', async () => {
  // Signing out would end the session this test uses.
  const targets = routes.filter(({path}) => !['/logout', '/account/revoke-sessions'].includes(path));
  let tried = 0;
  for (const {path, method} of targets) {
    for (const cookie of [undefined, family, cook.cookie, admin]) {
      for (let i = 0; i < 12; i++) {
        const body = Object.fromEntries(names.map((name, index) => [name, strange[(index * 7 + i * 5 + tried) % strange.length]]));
        const response = await request('/api/v1' + path, {method, body:method === 'GET' ? undefined : body, cookie});
        assert.ok(response.status < 500, `${path} with ${JSON.stringify(body).slice(0, 300)}: ${response.status} ${response.text}`);
        tried++;
      }
    }
  }
  assert.ok(tried > 4000, String(tried));
  assert.equal((await request('/healthz')).status, 200);
});

// Starts from a request that makes sense and spoils one field at a time, so later checks are reached too.
test('one bad field at a time never breaks the server', async () => {
  const today = new Date().toISOString().slice(0, 10);
  const known = {id:1, agreement:1, enquiry:pair.enquiry, professional:cook.id, visit:1, plan:1, plan_revision:1, category:'Cooking', city:'pune', locality:'Baner', localities:'Baner', days:['mon'], periods:['evening'],
    schedule:'Mondays', budget:500, budget_unit:'visit', duration_minutes:60, amount:'10', price:'10', pay:'10', reference:'R', reason:'Because', details:'Details', note:'Note', message:'Message', title:'Title', name:'Name',
    starts_on:today, ends_on:today, paid_on:today, from:'2026-01-01', to:today, month:today.slice(0, 7), start:today + 'T18:00', end:today + 'T19:00', started:today + 'T01:00', finished:today + 'T02:00',
    revision:1, version:1, offset:0, experience:3, skills:'Skills', availability:'Evenings', charges:100, charges_unit:'visit', consent:true, visible:true, directoryConsent:true, body:'x'.repeat(60), issued:today};
  const example = (name, schema) => name in known ? known[name] : schema.enum ? schema.enum[0] : schema.type === 'integer' ? 1 : schema.type === 'boolean' ? true : schema.type === 'array' ? [] : 'Text';
  const actors = {family, professional:cook.cookie, admin, any:family};
  let tried = 0;
  for (const {path, method, role} of routes) {
    // These hash passwords on every call or end the session, and have their own tests.
    if (method === 'GET' || /password|login|register|join|logout|delete|sign-in-code|revoke-sessions|team\/remove/.test(path)) continue;
    let schema = paths[path].post.requestBody.content['application/json']?.schema ?? {};
    if (schema.$ref) schema = JSON.parse(readFileSync(new URL('./docs/openapi.json', import.meta.url))).components.schemas[schema.$ref.split('/').at(-1)];
    const base = Object.fromEntries(Object.entries(schema.properties ?? {}).map(([name, part]) => [name, example(name, part)]));
    for (const cookie of role ? [actors[role]] : [undefined]) {
      for (const field of [null, ...Object.keys(base)]) {
        for (const value of field ? strange : [null]) {
          const body = field ? {...base, [field]:value} : base;
          const response = await request('/api/v1' + path, {method, body, cookie});
          assert.ok(response.status < 500, `${path} ${field}=${JSON.stringify(value)}: ${response.status} ${response.text}`);
          tried++;
        }
      }
    }
  }
  assert.ok(tried > 3000, String(tried));
  for (const cookie of [family, cook.cookie, admin]) await call('dashboard', undefined, cookie);
});

