import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import { routeModules } from './src/api.mjs';

const spec = JSON.parse(readFileSync(new URL('./docs/openapi.json', import.meta.url)));
const resolve = schema => {
  while (schema?.$ref) schema = schema.$ref.split('/').slice(1).reduce((node, key) => node[key], spec);
  return schema;
};

// A small JSON Schema subset: enough to keep the contract honest.
function check(value, schema, path = '$') {
  schema = resolve(schema);
  if (!schema) return;
  if (schema.allOf) return schema.allOf.forEach(part => check(value, part, path));
  if (schema.oneOf) {
    const passing = schema.oneOf.filter(part => { try { check(value, part, path); return true; } catch { return false; } });
    return assert.equal(passing.length, 1, `${path} matches ${passing.length} oneOf options`);
  }
  if ('const' in schema) assert.deepEqual(value, schema.const, path);
  if (schema.enum) assert.ok(schema.enum.includes(value), `${path}: ${JSON.stringify(value)} not in enum`);
  const types = [schema.type].flat().filter(Boolean);
  if (types.length) {
    const actual = value === null ? 'null' : Array.isArray(value) ? 'array' : Number.isInteger(value) ? 'integer' : typeof value;
    assert.ok(types.includes(actual) || (actual === 'integer' && types.includes('number')), `${path}: expected ${types}, got ${actual}`);
  }
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const key of schema.required ?? []) assert.ok(key in value, `${path}.${key} is required`);
    for (const [key, part] of Object.entries(schema.properties ?? {})) if (key in value) check(value[key], part, `${path}.${key}`);
  }
  if (Array.isArray(value) && schema.items) value.forEach((item, index) => check(item, schema.items, `${path}[${index}]`));
}

test('every server route is in the OpenAPI contract and every reference resolves', () => {
  const stub = () => {};
  const deps = new Proxy({}, { get: () => stub });
  const routes = routeModules.flatMap(module => Object.keys(module(deps)));
  const founding = [...readFileSync(new URL('./founding.mjs', import.meta.url), 'utf8').matchAll(/'\/api\/((?:admin\/)?founding\/[a-z/-]+)'/g)]
    .map(match => 'POST /api/' + match[1]);
  assert.ok(founding.length >= 13, 'found the Founding 100 routes');
  const documented = new Set(Object.entries(spec.paths).flatMap(([path, methods]) => Object.keys(methods).map(method => `${method.toUpperCase()} /api${path}`)));
  const missing = [...new Set([...routes, ...founding])].filter(route => !documented.has(route));
  assert.deepEqual(missing, [], 'add these routes to docs/openapi.json');
  for (const route of ['POST /api/mobile/login', 'POST /api/mobile/register']) assert.ok(documented.has(route));

  const refs = [...JSON.stringify(spec).matchAll(/"\$ref":"([^"]+)"/g)].map(match => match[1]);
  for (const ref of refs) assert.ok(resolve({ $ref: ref }), ref + ' does not resolve');
  for (const methods of Object.values(spec.paths)) for (const operation of Object.values(methods)) assert.ok(operation.responses[200]);
});

test('live responses match the contract', async () => {
  const password = 'Local-pilot-password-123';
  Object.assign(process.env, {GHARS_TEST:'1', DB_PATH:':memory:', COOKIE_SECURE:'0', ADMIN_EMAIL:'', DELIVERY_PROVIDER:'stub'});
  const {handleRequest} = await import('./server.mjs');
  let address = 0;
  async function call(path, body, token) {
    const req = Object.assign(Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]), {
      url:'/api/v1/' + path, method:body === undefined ? 'GET' : 'POST', socket:{remoteAddress:'contract-' + address++},
      headers:{...(body === undefined ? {} : {'content-type':'application/json'}), ...(token ? {authorization:'Bearer ' + token} : {})}
    });
    const res = {statusCode:200, setHeader() {}, end(value) { this.body = String(value); }};
    await handleRequest(req,res);
    const result = JSON.parse(res.body);
    const operation = spec.paths['/' + path.replace(/^v1\//, '')][body === undefined ? 'get' : 'post'];
    const documented = operation.responses[res.statusCode];
    assert.ok(documented, `${path} returned undocumented status ${res.statusCode}`);
    check(result, resolve(documented).content['application/json'].schema, path);
    return result;
  }
  const {accessToken} = await call('mobile/register', {email:'contract@example.test', password, name:'Contract', role:'family'});
  await call('catalog');
  await call('session', undefined, accessToken);
  await call('account/sessions', undefined, accessToken);
  await call('notifications', undefined, accessToken);
  await call('account/profile', undefined, accessToken);
  await call('requirements', {category:'Cooking', city:'pune', locality:'Baner', days:['mon'], periods:['morning'], schedule:'Weekdays', budget:12000, budget_unit:'month', details:''}, accessToken);
  await call('directory/search', {category:'Cooking', city:'pune', offset:0}, accessToken);
  await call('requirements/cancel', {id:999}, accessToken);
  await call('mobile/login', {email:'contract@example.test', password:'wrong-password-123'});
});
