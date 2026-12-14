import {test} from 'node:test';
import assert from 'node:assert/strict';
import {openDatabase} from './src/db.mjs';
import {visitRoutes, schedule} from './src/routes/visits.mjs';
import {professionalRoutes} from './src/routes/professionals.mjs';

const family = {id:1,role:'family'}, pro = {id:2,role:'professional'};
const other = {id:3,role:'family'}, second = {id:4,role:'professional'};
const admin = {id:5,role:'admin'};
const day = '2099-01-05';
function setup(t) {
  const db = openDatabase(':memory:');
  t.after(() => db.db.close());
  let time = Date.parse(day + 'T06:00:00+05:30');
  for (const u of [family,pro,other,second,admin]) {
    db.run("INSERT INTO users(id,email,name,password,role) VALUES (?,?,?,'x',?)",u.id,u.id+'@example.test',u.role,u.role);
    if (u.role === 'professional') db.run(`INSERT INTO professionals(user_id,category,locality,experience,skills,availability,charges,consent_at,visible,approved)
      VALUES (?,'Cooking','Test',1,'Meals','Daily',100,'today',1,1)`,u.id);
  }
  for (const [id,f,p] of [[1,1,2],[2,3,2],[3,1,4]]) {
    db.run("INSERT INTO requirements(id,family_id,category,locality,schedule,budget,details,status) VALUES (?,?,'Cooking','Test','Daily',100,'','connected')",id,f);
    db.run("INSERT INTO enquiries(id,requirement_id,professional_id,status) VALUES (?,?,?,'connected')",id,id,p);
  }
  const handlers = visitRoutes({...db,now:()=>time});
  const call = (path,user,body) => handlers['POST /api/visits/'+path]({user,body});
  const offer = (start, enquiry=1, user=pro, duration_minutes=60) => call('offer',user,{enquiry,start:day+'T'+start,duration_minutes});
  return {db,call,offer,list:user=>schedule(db.all,user,time),advance:hours=>time+=hours*3600000};
}

test('visit offers are private and moving a booking is atomic', t => {
  const {offer,call,list,db} = setup(t);
  offer('09:00');
  assert.throws(()=>offer('09:30',2),{status:409});
  offer('10:00');
  assert.equal(list(other).length,0);
  assert.equal(list(admin).length,2);
  assert.throws(()=>call('confirm',other,{id:1}),{status:404});
  assert.throws(()=>call('confirm',pro,{id:1}),{status:403});
  call('confirm',family,{id:1});
  assert.throws(()=>call('cancel',pro,{id:1,status:'offered'}),{status:409});
  assert.throws(()=>call('confirm',family,{id:2}),{status:409});
  offer('10:00',3,second);
  call('confirm',family,{id:3});
  assert.throws(()=>call('confirm',family,{id:2,replace:1}),{status:409});
  assert.equal(list(pro)[0].status,'confirmed');
  call('cancel',second,{id:3,status:'confirmed'});
  call('confirm',family,{id:2,replace:1});
  assert.deepEqual(list(pro).map(v=>v.status),['confirmed','moved']);
  assert.equal(db.get("SELECT count(*) AS n FROM notifications WHERE kind='visit_moved' AND user_id=2").n,1);
  call('cancel',family,{id:2,status:'confirmed'});
  offer('10:00',2);
});

test('India time, weekly boundaries, stale offers and completion', t => {
  const {db,call,offer,advance,list} = setup(t);
  db.run('UPDATE professionals SET avail_days=127,avail_periods=1');
  assert.throws(()=>offer('11:01'),{status:409});
  assert.throws(()=>offer('05:00'),{status:400});
  assert.throws(()=>offer('24:00'),{status:400});
  assert.throws(()=>offer('08:00',1,second),{status:404});
  db.run('UPDATE requirements SET duration_minutes=60');
  assert.throws(()=>offer('09:00',1,pro,15),{status:400});
  offer('09:00');
  offer('11:00');
  call('confirm',family,{id:2});
  assert.equal(list(family)[1].starts_at,Date.parse(day+'T05:30Z'));
  assert.throws(()=>call('complete',pro,{id:2}),{status:409});
  advance(6);
  assert.throws(()=>call('confirm',family,{id:1}),{status:409});
  assert.throws(()=>call('cancel',family,{id:2,status:'confirmed'}),{status:409});
  call('complete',pro,{id:2});
  assert.equal(list(family)[0].status,'completed');
  assert.throws(()=>call('complete',pro,{id:2}),{status:409});
});

test('unreviewed or disconnected professionals cannot schedule visits', t => {
  const {db,offer,list,call} = setup(t);
  db.run("UPDATE enquiries SET status='requested' WHERE id=2");
  assert.throws(()=>offer('08:00',2),{status:404});
  offer('09:00');
  professionalRoutes(db)['POST /api/admin/review']({user:admin,body:{id:2,approved:false}});
  assert.equal(list(family)[0].status,'cancelled');
  assert.throws(()=>offer('10:00'),{status:409});
  assert.throws(()=>call('confirm',family,{id:1}),{status:409});
});

test('overnight offers require availability on both local dates', t => {
  const {db,offer} = setup(t);
  const weekday = (new Date(day).getUTCDay() + 6) % 7;
  db.run('UPDATE requirements SET avail_days=?,avail_periods=8',1 << weekday);
  assert.throws(()=>offer('23:30'),{status:409});
  offer('23:00');
  db.run('UPDATE requirements SET avail_days=127');
  offer('23:30',3,second);
});

test('declined offers release a slot and no longer accept confirmation', t => {
  const {offer,call,db} = setup(t);
  offer('09:00');
  call('cancel',family,{id:1,status:'offered'});
  assert.throws(()=>call('confirm',family,{id:1}),{status:409});
  assert.equal(db.get("SELECT count(*) AS n FROM notifications WHERE kind='visit_declined' AND user_id=2").n,1);
  offer('09:00',2);
});
