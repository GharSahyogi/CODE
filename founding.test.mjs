import assert from 'node:assert/strict';
import {test} from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import {foundingCampaign} from './founding.mjs';
import {migrations} from './src/migrations.mjs';

const foundingSchema = db => { for (const name of ['founding 100 campaign tables', 'founding families added by hand']) migrations.find(m => m.name === name).up(db); };

test('Founding 100 invitations are capped, private, stable and never activate on scan',async()=>{
  const db=new DatabaseSync(':memory:');
  db.exec('CREATE TABLE audit(actor INTEGER,action TEXT,subject INTEGER)');
  const transaction=fn=>{db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}};
  db.exec('CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,name TEXT,email TEXT,link_only INTEGER NOT NULL DEFAULT 0)');
  foundingSchema(db);
  const campaign=foundingCampaign(db,transaction);
  const admin={id:1,role:'admin'};
  assert.equal(db.prepare('SELECT count(*) AS total FROM founding_invitations').get().total,100);
  await assert.rejects(campaign('/api/admin/founding/create',{},null),{status:401});
  await assert.rejects(campaign('/api/admin/founding/list',{}, {id:2,role:'family'}),{status:403});
  await campaign('/api/admin/founding/create',{},admin);
  const first=await campaign('/api/admin/founding/list',{},admin);
  assert.equal(first.invitations.length,100);
  const links=first.invitations.map(i=>i.url);
  assert.equal(new Set(links).size,100);
  assert.ok(links.every(link=>/\/founding-100#invite=[a-f0-9]{64}$/.test(link)));
  await campaign('/api/admin/founding/create',{},admin);
  assert.deepEqual((await campaign('/api/admin/founding/list',{},admin)).invitations.map(i=>i.url),links);
  const token=new URL(links[0]).hash.slice(8);
  await campaign('/api/admin/founding/update',{id:1,reference:'SURVEY-001',enabled:true},admin);
  const visit=await campaign('/api/founding/visit',{token},null);
  const {benefits, ...preview} = visit;
  assert.deepEqual(preview,{invited:true,benefitsStatus:'mixed',membershipStatus:'preview'});
  assert.equal(benefits.find(b=>b.title.includes('20%')).status,'proposed');
  assert.ok(!JSON.stringify(visit).includes('SURVEY-001'));
  const scanned=(await campaign('/api/admin/founding/list',{},admin)).invitations[0];
  assert.equal(scanned.scan_count,1);assert.ok(scanned.first_scan_at);
  assert.equal(scanned.activation_status,'not_started');assert.equal(scanned.member_id,null);assert.equal(scanned.coupon,null);
  await assert.rejects(campaign('/api/founding/visit',{token:'a'.repeat(64)},null),{status:404});
  await assert.rejects(campaign('/api/founding/visit',{token:'malformed'},null),{status:404});
  await campaign('/api/admin/founding/update',{id:1,reference:'SURVEY-001',enabled:false},admin);
  await assert.rejects(campaign('/api/founding/visit',{token},null),{status:404});
  const exported=await campaign('/api/admin/founding/export',{},admin);
  assert.equal(exported.invitations.length,100);
  assert.ok(exported.invitations.every(i=>i.qrSvg.includes('<svg') && i.qrSvg.includes('viewBox')));
  await assert.rejects(campaign('/api/admin/founding/update',{id:101,reference:'',enabled:true},admin),{status:400});
  db.close();
});

test('real families receive GS-001 through GS-100 once, with a strict capacity',async()=>{
  const db=new DatabaseSync(':memory:');db.exec('CREATE TABLE audit(actor INTEGER,action TEXT,subject INTEGER)');
  const transaction=fn=>{db.exec('BEGIN IMMEDIATE');try{const r=fn();db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}};
  db.exec('CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,name TEXT,email TEXT,link_only INTEGER NOT NULL DEFAULT 0)');
  foundingSchema(db);
  const campaign=foundingCampaign(db,transaction);
  await assert.rejects(campaign('/api/founding/claim',{mobile:'9000000000',locality:'Sector 1'},null),{status:401});
  const invitations = (await campaign('/api/admin/founding/list', {}, {role:'admin'})).invitations;
  const tokens = invitations.map(({url}) => new URLSearchParams(new URL(url).hash.slice(1)).get('invite'));
  await assert.rejects(campaign('/api/founding/claim',{mobile:'9000000000',locality:'Sector 1'},{id:101,role:'family'}),{status:400});
  for(let id=1;id<=100;id++) {
    const user={id,role:'family',name:'Family '+id};
    const body={token:tokens[id-1],coupon:invitations[id-1].invite_coupon,mobile:String(9000000000+id),locality:'Sector 1'};
    const first=await campaign('/api/founding/claim',body,user);
    assert.equal(first.membership.member_id,'GS-'+String(id).padStart(3,'0'));
    assert.deepEqual(await campaign('/api/founding/claim',body,user),first);
  }
  await assert.rejects(campaign('/api/founding/claim',{token:tokens[0],coupon:invitations[0].invite_coupon,mobile:'9000000101',locality:'Sector 1'},{id:101,role:'family'}),{status:409});
  const own=await campaign('/api/founding/membership',{}, {id:1,role:'family',name:'Family 1'});
  assert.equal(own.membership.member_id,'GS-001');db.close();
});

test('single-use coupon codes block fake claims and admin can reset or release anytime',async()=>{
  const db=new DatabaseSync(':memory:');
  db.exec('CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT,email TEXT,link_only INTEGER NOT NULL DEFAULT 0)');
  db.exec('CREATE TABLE audit(actor INTEGER,action TEXT,subject INTEGER)');
  db.exec("INSERT INTO users(id,name,email) VALUES (10,'Admin','admin@example.test'),(11,'Asha Family','asha@example.test'),(12,'Second Family','second@example.test')");
  const transaction=fn=>{db.exec('BEGIN IMMEDIATE');try{const r=fn();db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}};
  db.exec('CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,name TEXT,email TEXT,link_only INTEGER NOT NULL DEFAULT 0)');
  foundingSchema(db);
  const campaign=foundingCampaign(db,transaction);
  const admin={id:10,role:'admin'};
  const list=(await campaign('/api/admin/founding/list',{},admin)).invitations;
  const coupons=list.map(i=>i.invite_coupon);
  assert.equal(new Set(coupons).size,100);
  assert.ok(coupons.every((c,idx)=>/^GS\d{3}-[A-Z2-9]{8}$/.test(c) && c.startsWith('GS'+String(idx+1).padStart(3,'0'))));

  const token1=new URL(list[0].url).hash.slice(8);
  await assert.rejects(campaign('/api/founding/claim',{token:token1,coupon:'GS001-ZZZZ',mobile:'9123456789',locality:'Sector 1'},{id:11,role:'family',name:'Asha Family'}),{status:400});
  const claimed=await campaign('/api/founding/claim',{token:token1,coupon:list[0].invite_coupon,mobile:'9123456789',locality:'Sector 1'},{id:11,role:'family',name:'Asha Family'});
  assert.equal(claimed.membership.member_id,'GS-001');
  assert.ok(claimed.membership.coupon_used_at);

  await assert.rejects(campaign('/api/founding/claim',{token:token1,coupon:list[0].invite_coupon,mobile:'9223456789',locality:'Sector 2'},{id:12,role:'family',name:'Second Family'}),{status:409});

  const summary=await campaign('/api/admin/founding/summary',{},admin);
  assert.equal(summary.counts.enrolled,1);
  assert.equal(summary.recentEnrollments[0].member_id,'GS-001');
  assert.equal(summary.recentEnrollments[0].family_name,'Asha Family');

  const reset=await campaign('/api/admin/founding/reset-coupon',{id:1},admin);
  assert.notEqual(reset.invite_coupon,list[0].invite_coupon);
  const afterReset=(await campaign('/api/admin/founding/list',{},admin)).invitations[0];
  assert.equal(afterReset.coupon_used_at,null);

  const released=await campaign('/api/admin/founding/release',{id:1},admin);
  const reclaimed=await campaign('/api/founding/claim',{token:token1,coupon:released.invite_coupon,mobile:'9223456789',locality:'Sector 2'},{id:12,role:'family',name:'Second Family'});
  assert.equal(reclaimed.membership.member_id,'GS-001');
  db.close();
});

test('only admins publish benefits and edits persist independently of enrollment', async () => {
  const db = new DatabaseSync(':memory:');
  db.exec("CREATE TABLE audit(actor INTEGER,action TEXT,subject INTEGER); CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT,email TEXT,link_only INTEGER NOT NULL DEFAULT 0); INSERT INTO users VALUES (2,'Family','family@example.test',0)");
  const tx = fn => {
    db.exec('BEGIN IMMEDIATE');
    try { const value = fn(); db.exec('COMMIT'); return value; }
    catch (error) { db.exec('ROLLBACK'); throw error; }
  };
  foundingSchema(db);
  const api = foundingCampaign(db,tx);
  const admin = {role:'admin',id:1};
  const family = {role:'family',id:2,name:'Family'};
  const path = '/api/admin/founding/benefits';
  const save = path + '/save';
  await assert.rejects(api(path,{},null),{status:401});
  await assert.rejects(api(save,{},family),{status:403});
  const {benefits} = await api(path,{},admin);
  const discount = benefits.find(item=>item.title.includes('20%'));
  await assert.rejects(api(save,{...discount,status:'active'},admin),{status:400});
  await assert.rejects(api(save,{...discount,title:'  '},admin),{status:400});
  await api(save,{...discount,status:'hidden'},admin);
  await assert.rejects(api(save,discount,admin),{status:409});
  await api(save,{title:'Member event',description:'For families',status:'confirmed'},admin);
  const reopened = foundingCampaign(db,tx);
  const {token,invite_coupon:coupon} = db.prepare('SELECT * FROM founding_invitations WHERE id=1').get();
  const visit = await reopened('/api/founding/visit',{token},null);
  assert.ok(!JSON.stringify(visit).includes('20%'));
  assert.ok(visit.benefits.some(item=>item.title==='Member event'));
  assert.equal(visit.benefitsStatus,'confirmed');
  const result = await reopened('/api/founding/claim',{token,coupon,mobile:'9000011111',locality:'Gurugram'},family);
  assert.equal(result.membership.member_id,'GS-001');
  assert.deepEqual(result.benefits,visit.benefits);
  const saved = await reopened('/api/founding/membership',{},family);
  assert.deepEqual(saved.benefits,visit.benefits);
  assert.equal(db.prepare("SELECT count(*) AS n FROM audit WHERE action='founding_benefit_saved'").get().n,2);
  db.close();
});

test('the team can add a family by hand, who can connect an account later with the same card', async () => {
  const db = new DatabaseSync(':memory:');
  db.exec("CREATE TABLE audit(actor INTEGER,action TEXT,subject INTEGER); CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT,email TEXT,link_only INTEGER NOT NULL DEFAULT 0); INSERT INTO users VALUES (2,'Neha Online','neha@example.test',0),(3,'Stranger','other@example.test',0),(4,'Ila','ila@example.test',0)");
  const tx = fn => { db.exec('BEGIN IMMEDIATE'); try { const value = fn(); db.exec('COMMIT'); return value; } catch (error) { db.exec('ROLLBACK'); throw error; } };
  foundingSchema(db);
  const api = foundingCampaign(db, tx);
  const admin = {role:'admin', id:1};
  const path = '/api/admin/founding/add';
  const neha = {id:14, name:'Neha Kulkarni', mobile:'+91 98200 00001', email:'', locality:'Sector 49', address:'B-201, Example Society', agreed:true};
  const slot = async id => (await api('/api/admin/founding/list', {}, admin)).invitations[id - 1];
  const printed = await slot(14);
  await assert.rejects(api(path, neha, null), {status:401});
  await assert.rejects(api(path, neha, {id:2, role:'family'}), {status:403});
  for (const change of [{id:0}, {id:101}, {id:''}, {name:' '}, {locality:''}, {mobile:''}, {mobile:'12345'}, {email:'neha@'}, {agreed:false}, {name:'x'.repeat(81)}, {address:5}]) await assert.rejects(api(path, {...neha, ...change}, admin), {status:400}, JSON.stringify(change));
  assert.deepEqual(await api(path, neha, admin), {ok:true, member_id:'GS-014'});
  const held = await slot(14);
  assert.deepEqual([held.family_name, held.mobile, held.address, held.member_id, held.family_id, held.invite_coupon], ['Neha Kulkarni', '9820000001', 'B-201, Example Society', 'GS-014', null, printed.invite_coupon]);
  const {counts, recentEnrollments} = await api('/api/admin/founding/summary', {}, admin);
  assert.deepEqual([counts.enrolled, counts.unclaimed, recentEnrollments[0].family_name], [1, 99, 'Neha Kulkarni']);
  // One place for each family, and one family in each place.
  await assert.rejects(api(path, {...neha, id:15}, admin), {status:409});
  await assert.rejects(api(path, {...neha, mobile:'9820000002'}, admin), {status:409});
  await api(path, {id:16, name:'Ila', mobile:'', email:'Ila@Example.test', locality:'DLF', address:'', agreed:true}, admin);
  await assert.rejects(api(path, {...neha, id:17, mobile:'', email:'ila@example.test'}, admin), {status:409});

  const claim = (item, mobile, id) => api('/api/founding/claim', {token:new URL(item.url).hash.slice(8), coupon:item.invite_coupon, mobile, locality:'Sector 49'}, {id, role:'family', name:'x'});
  await assert.rejects(claim(printed, '9820000009', 3), {status:409});
  await assert.rejects(claim(await slot(20), '9820000001', 3), {status:409}, 'a held number can’t be used for another place');
  assert.equal((await claim(printed, '9820000001', 2)).membership.member_id, 'GS-014');
  assert.equal((await claim(await slot(16), '9820000005', 4)).membership.member_id, 'GS-016', 'the email matches');
  assert.equal((await slot(14)).family_name, 'Neha Online');

  // Removing someone who was only added by hand deletes their details and keeps the printed code.
  const card = await slot(30);
  await api(path, {...neha, id:30, mobile:'9820000030'}, admin);
  await api('/api/admin/founding/release', {id:30}, admin);
  const freed = await slot(30);
  assert.deepEqual([freed.added_name, freed.mobile, freed.address, freed.member_id, freed.invite_coupon], [null, null, null, null, card.invite_coupon]);
  await api('/api/admin/founding/release', {id:14}, admin);
  assert.notEqual((await slot(14)).invite_coupon, printed.invite_coupon);
  db.close();
});
