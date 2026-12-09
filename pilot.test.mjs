import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { test } from 'node:test';

test('family, professional and administrator complete an introduction with isolated accounts', async () => {
  const password = 'Local-pilot-password-123';
  Object.assign(process.env, {GHARS_TEST:'1', DB_PATH:':memory:',
    ADMIN_EMAIL:'admin@example.test', ADMIN_PASSWORD:password, COOKIE_SECURE:'0'});
  const {handleRequest} = await import('./server.mjs');
  async function exchange(path, body, cookie, extraHeaders = {}) {
    const req = Object.assign(Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]), {
      url:path, method:body === undefined ? 'GET' : 'POST', socket:{remoteAddress:'test'},
      headers:{...(body === undefined ? {} : {'content-type':'application/json'}), ...(cookie ? {cookie} : {}), ...extraHeaders}
    });
    const headers = new Map();
    const res = {statusCode:200, setHeader:(key,value) => headers.set(key,value), end(value) { this.body = String(value); }};
    await handleRequest(req,res);
    return {status:res.statusCode, body:res.body, cookie:headers.get('Set-Cookie')?.split(';')[0]};
  }
  async function request(path, body, cookie, expected = 200) {
    const response = await exchange('/api/' + path,body,cookie);
    const result = JSON.parse(response.body);
    assert.equal(response.status, expected, response.body);
    return {result, cookie:response.cookie};
  }
  const signUp = (name,role) => request('register',{password,name,role,email:name + '@example.test'});
  const admin = await request('login',{email:'admin@example.test',password});
  const family = await signUp('family','family');
  const otherFamily = await signUp('other','family');
  const professional = await signUp('professional','professional');
  const service = {category:'Cooking',locality:'Test locality'};
  assert.match((await exchange('/')).body, /One Family\. Every Essential Need\. One Platform\./);
  const catalogue = await exchange('/api/v1/catalog');
  assert.equal(catalogue.status,200);
  const catalogueServices = JSON.parse(catalogue.body).services;
  assert.equal(catalogueServices.length,4);
  assert.equal(new Set(catalogueServices.map(service => service.id)).size,4);
  assert.ok(catalogueServices.every(service => service.includes.length && service.excludes.length));
  assert.ok(catalogueServices.every(service => !('salary' in service) && !('email' in service)));
  await request('dashboard',undefined,undefined,401);
  await request('requirements',{...service,schedule:'Weekday evenings',budget:4000},family.cookie);
  const profile = {...service,experience:3,skills:'Meal preparation',availability:'Weekday evenings',
    charges:4000,consent:true,visible:true};
  await request('profile',profile,professional.cookie);
  const initial = (await request('dashboard',undefined,admin.cookie)).result;
  const id = initial.requirements[0].id;
  const professionalId = initial.professionals[0].user_id;
  await request('admin/review',{id:professionalId,approved:true},family.cookie,403);
  assert.equal((await request('dashboard',undefined,otherFamily.cookie)).result.requirements.length,0);
  await request('requirements/cancel',{id},otherFamily.cookie,409);
  await request('admin/introduce',{id,professional:professionalId},admin.cookie,409);
  await request('admin/review',{id:professionalId,approved:true},admin.cookie);
  const search = {category:'Cooking',locality:'test',offset:0};
  await request('directory/search',search,undefined,401);
  await request('directory/search',search,professional.cookie,403);
  assert.equal((await request('directory/search',search,family.cookie)).result.total,0);
  await request('profile',{...profile,directoryConsent:true},professional.cookie);
  assert.equal((await request('directory/search',search,family.cookie)).result.total,0);
  await request('admin/review',{id:professionalId,approved:true},admin.cookie);
  const listed = (await request('directory/search',search,family.cookie)).result;
  assert.equal(listed.total,1);
  assert.deepEqual(Object.keys(listed.professionals[0]).sort(),['id','name','category','locality','experience','skills','availability'].sort());
  assert.equal((await request('directory/search',{...search,locality:'elsewhere'},family.cookie)).result.total,0);
  await request('directory/search',{...search,offset:-1},family.cookie,400);
  await request('admin/introduce',{id,professional:professionalId},admin.cookie);
  await request('admin/introduce',{id,professional:professionalId},admin.cookie,409);
  const enquiry = (await request('dashboard',undefined,professional.cookie)).result.enquiries[0];
  assert.equal(enquiry.status,'requested');
  await request('enquiries/respond',{id:enquiry.id,status:'accepted'},professional.cookie);
  await request('admin/connect',{id:enquiry.id},admin.cookie,409);
  await request('family/respond',{id:enquiry.id,status:'accepted'},otherFamily.cookie,409);
  await request('family/respond',{id:enquiry.id,status:'accepted'},professional.cookie,403);
  await request('family/respond',{id:enquiry.id,status:'accepted'},family.cookie);
  await request('admin/connect',{id:enquiry.id},admin.cookie);
  const complete = (await request('dashboard',undefined,family.cookie)).result;
  assert.equal(complete.requirements[0].status,'connected');
  assert.equal(complete.enquiries[0].professional_name,'professional');
  await request('logout',{},family.cookie);
  await request('dashboard',undefined,family.cookie,401);
  const mobileLogin = await exchange('/api/v1/mobile/login',{email:'family@example.test',password});
  assert.equal(mobileLogin.status,200);
  assert.equal(mobileLogin.cookie,undefined);
  const {accessToken} = JSON.parse(mobileLogin.body);
  assert.match(accessToken,/^[a-f0-9]{64}$/);
  const mobileHeaders = {authorization:`Bearer ${accessToken}`};
  const mobileDashboard = await exchange('/api/v1/dashboard',undefined,undefined,mobileHeaders);
  assert.equal(mobileDashboard.status,200);
  assert.equal(JSON.parse(mobileDashboard.body).requirements[0].status,'connected');
  assert.equal((await exchange('/api/v1/dashboard',undefined,admin.cookie,{authorization:'Bearer invalid'})).status,401);
  await exchange('/api/v1/logout',{},undefined,mobileHeaders);
  assert.equal((await exchange('/api/v1/dashboard',undefined,undefined,mobileHeaders)).status,401);
  const webSession = await request('login',{email:'family@example.test',password});
  const secondSession = await request('login',{email:'family@example.test',password});
  await request('account/name',{name:'Updated family',role:'admin'},webSession.cookie);
  const renamed = (await request('session',undefined,webSession.cookie)).result.user;
  assert.equal(renamed.name,'Updated family');
  assert.equal(renamed.role,'family');
  await request('account/password',{currentPassword:'wrong',newPassword:'Replacement-password-123'},webSession.cookie,403);
  await request('dashboard',undefined,secondSession.cookie);
  await request('account/password',{currentPassword:password,newPassword:'short'},webSession.cookie,400);
  const nativeSession = await exchange('/api/v1/mobile/login',{email:'family@example.test',password});
  const nativeToken = JSON.parse(nativeSession.body).accessToken;
  await request('account/password',{currentPassword:password,newPassword:'Replacement-password-123'},webSession.cookie);
  await request('dashboard',undefined,webSession.cookie);
  await request('dashboard',undefined,secondSession.cookie,401);
  assert.equal((await exchange('/api/v1/dashboard',undefined,undefined,{authorization:`Bearer ${nativeToken}`})).status,401);
  await request('login',{email:'family@example.test',password},undefined,401);
  const replacement = await request('login',{email:'family@example.test',password:'Replacement-password-123'});
  await request('account/revoke-sessions',{},replacement.cookie);
  await request('dashboard',undefined,webSession.cookie,401);
  await request('dashboard',undefined,replacement.cookie);
  await request('account/name',{name:'Anonymous'},undefined,401);
  await request('profile',{...profile,directoryConsent:false},professional.cookie);
  await request('admin/review',{id:professionalId,approved:true},admin.cookie);
  assert.equal((await request('directory/search',search,replacement.cookie)).result.total,0);
});
