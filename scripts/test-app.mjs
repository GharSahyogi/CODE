// Shared by the API tests: one server with an empty in-memory database, called without a network.
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { withAttempt } from './attempt.mjs';
import { passChecks } from './pass-checks.mjs';

export const password = 'Local-pilot-password-123';
Object.assign(process.env, {GHARS_TEST:'1', DB_PATH:process.env.TEST_DB || ':memory:', COOKIE_SECURE:'0', DELIVERY_PROVIDER:'stub',
  ADMIN_EMAIL:'admin@example.test', ADMIN_PASSWORD:password});
const app = await import('../server.mjs');
export const { delivery, handleRequest } = app;

let address = 0;
export async function request(url, {method = 'GET', body, cookie, headers = {}} = {}) {
  const req = Object.assign(Readable.from(body === undefined ? [] : [Buffer.from(typeof body === 'string' ? body : JSON.stringify(body))]), {
    url, method, socket:{remoteAddress:'test-' + address++},
    headers:{...(body === undefined ? {} : {'content-type':'application/json'}), ...(cookie ? {cookie} : {}), ...headers}
  });
  const sent = {};
  const res = {statusCode:200, setHeader(name, value) { sent[name.toLowerCase()] = value; }, end(value) { this.body = String(value ?? ''); }};
  await handleRequest(req, res);
  return {status:res.statusCode, text:res.body, headers:sent};
}
// Posts to the API as someone and checks the status. A missing body reads with GET.
export async function call(path, given, cookie, status = 200) {
  const body = withAttempt(path, given);
  const response = await request('/api/' + path, {method:body === undefined ? 'GET' : 'POST', body, cookie});
  assert.equal(response.status, status, `${path}: ${response.text}`);
  return {...JSON.parse(response.text), cookie:response.headers['set-cookie']?.toString().split(';')[0]};
}
const emailOf = name => name.toLowerCase().replace(/ /g, '.') + '@example.test';
export const join = async (name, role, extra = {}) => (await call('register', {name, role, email:emailOf(name), password, ...extra})).cookie;
export const signInAdmin = async () => (await call('login', {email:'admin@example.test', password})).cookie;
export const care = {category:'Cooking', city:'pune', locality:'Baner', days:['mon', 'tue'], periods:['evening'], schedule:'Mondays, 6 pm', budget:500, budget_unit:'visit', details:''};
export async function professional(admin, name, profile = {}) {
  const cookie = await join(name, 'professional');
  await call('profile', {category:'Cooking', city:'pune', localities:['Baner', 'Aundh'], days:['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'], periods:['morning', 'afternoon', 'evening'],
    experience:4, skills:'Home cooking', availability:'Evenings', charges:500, charges_unit:'visit', consent:true, visible:true, directoryConsent:true, ...profile}, cookie);
  const id = (await call('admin/queue', {queue:'professionals', search:name}, admin)).items[0].user_id;
  await passChecks((path, body) => call(path, body, admin), id);
  await call('admin/review', {id, approved:true}, admin);
  return {id, cookie};
}
// Takes a family's request all the way to a connected introduction.
export async function connect(admin, family, person, request = {}) {
  await call('requirements', {...care, ...request}, family);
  const {id} = (await call('dashboard', undefined, family)).requirements[0];
  await call('admin/introduce', {id, professional:person.id}, admin);
  const enquiry = (await call('dashboard', undefined, person.cookie)).enquiries.find(item => item.requirement_id === id).id;
  await call('enquiries/respond', {id:enquiry, status:'accepted'}, person.cookie);
  await call('family/respond', {id:enquiry, status:'accepted'}, family);
  await call('admin/connect', {id:enquiry}, admin);
  return {request:id, enquiry};
}
