import assert from 'node:assert/strict';
import {test} from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import {foundingCampaign} from './founding.mjs';

test('Founding 100 invitations are capped, private, stable and never activate on scan',async()=>{
  const db=new DatabaseSync(':memory:');
  db.exec('CREATE TABLE audit(actor INTEGER,action TEXT,subject INTEGER)');
  const transaction=fn=>{db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}};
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
  assert.deepEqual(visit,{invited:true,benefitsStatus:'proposed',membershipStatus:'preview'});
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
  const campaign=foundingCampaign(db,transaction);
  await assert.rejects(campaign('/api/founding/claim',{mobile:'9000000000',locality:'Sector 1'},null),{status:401});
  const invitations = (await campaign('/api/admin/founding/list', {}, {role:'admin'})).invitations;
  const tokens = invitations.map(({url}) => new URLSearchParams(new URL(url).hash.slice(1)).get('invite'));
  await assert.rejects(campaign('/api/founding/claim',{mobile:'9000000000',locality:'Sector 1'},{id:101,role:'family'}),{status:400});
  for(let id=1;id<=100;id++) {
    const user={id,role:'family',name:'Family '+id};
    const body={token:tokens[id-1],mobile:String(9000000000+id),locality:'Sector 1'};
    const first=await campaign('/api/founding/claim',body,user);
    assert.equal(first.membership.member_id,'GS-'+String(id).padStart(3,'0'));
    assert.deepEqual(await campaign('/api/founding/claim',body,user),first);
  }
  await assert.rejects(campaign('/api/founding/claim',{token:tokens[0],mobile:'9000000101',locality:'Sector 1'},{id:101,role:'family'}),{status:409});
  const own=await campaign('/api/founding/membership',{}, {id:1,role:'family',name:'Family 1'});
  assert.equal(own.membership.member_id,'GS-001');db.close();
});
