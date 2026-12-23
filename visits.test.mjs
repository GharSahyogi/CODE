import {supportRoutes,supportList} from './src/support.mjs';
import {queueVisitReminders} from './src/visit-reminders.mjs';
import {sendDueEmails} from './src/notifications.mjs';
import {replacementRoutes,replacementList} from './src/replacements.mjs';
import {timeOffRoutes,timeOffList} from './src/time-off.mjs';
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
  const replacements = replacementRoutes({...db,now:()=>time});
  const supportHandlers=supportRoutes({...db,now:()=>time});
  const leave = timeOffRoutes({...db,now:()=>time});
  return {db,call,offer,support:(path,user,body)=>supportHandlers['POST /api/support/'+path]({user,body}),remind:()=>queueVisitReminders(db,{now:()=>time}),clock:()=>time,replacement:(path,user,body)=>replacements['POST /api/replacements/'+path]({user,body}),replacements:user=>replacementList(db.all,user,time),timeoff:(path,user,body)=>leave['POST /api/time-off/'+path]({user,body}),list:user=>schedule(db.all,user,time),advance:hours=>time+=hours*3600000};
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

const weekly = {enquiry:1,start:day+'T09:00',duration_minutes:60,weeks:3};
const weekMs = 7 * 86400000;

test('weekly offers hold every date, require explicit acceptance and send one notification', t => {
  const {db,call,list} = setup(t);
  for (const weeks of [0,13,1.5,false,null]) assert.throws(()=>call('offer',pro,{...weekly,weeks}),{status:400});
  call('offer',pro,weekly);
  const visits = list(family);
  assert.equal(visits.length,3);
  assert.ok(visits.every((v,i)=>v.series_id===1 && v.starts_at===visits[0].starts_at+i*weekMs));
  assert.equal(list(other).length,0);
  assert.throws(()=>call('offer',pro,{...weekly,enquiry:2,start:'2099-01-19T09:30',weeks:1}),{status:409});
  assert.throws(()=>call('confirm',family,{id:1}),{status:409});
  assert.throws(()=>call('confirm',family,{id:2,weeks:3}),{status:409});
  assert.throws(()=>call('confirm',other,{id:1,weeks:3}),{status:404});
  call('confirm',family,{id:1,weeks:3});
  assert.ok(list(pro).every(v=>v.status==='confirmed'));
  assert.deepEqual(db.all('SELECT kind FROM notifications ORDER BY id').map(v=>v.kind),['series_offered','series_confirmed']);
});

test('a conflict in week three rolls back the entire offer or confirmation', t => {
  const {db,call,list} = setup(t);
  const third = {...weekly,weeks:1,start:'2099-01-19T09:30'};
  call('offer',pro,{...third,enquiry:2});
  assert.throws(()=>call('offer',pro,weekly),{status:409});
  assert.equal(list(family).length,0);
  assert.equal(db.get('SELECT count(*) AS n FROM audit').n,1);
  call('cancel',other,{id:1,status:'offered'});
  call('offer',pro,weekly);
  call('offer',second,{...third,enquiry:3});
  call('confirm',family,{id:5});
  assert.throws(()=>call('confirm',family,{id:2,weeks:3}),{status:409});
  assert.equal(list(family).filter(v=>v.status==='offered').length,3);
});

test('weekly visits can move individually and cancel from a selected date', t => {
  const {call,list,offer} = setup(t);
  call('offer',pro,weekly);
  call('confirm',family,{id:1,weeks:3});
  offer('10:00');
  call('confirm',family,{id:4,replace:1});
  const active = ()=>list(family).filter(v=>v.status==='confirmed');
  assert.deepEqual(active().map(v=>v.id),[4,2,3]);
  assert.ok(active().every(v=>v.series_id===1));
  const cancel = {id:2,status:'confirmed',scope:'remaining',ids:[2,3]};
  assert.throws(()=>call('cancel',other,cancel),{status:404});
  assert.throws(()=>call('cancel',family,{...cancel,ids:[2,4]}),{status:409});
  call('cancel',pro,cancel);
  assert.deepEqual(active().map(v=>v.id),[4]);
  call('cancel',family,{id:4,status:'confirmed'});
  assert.equal(active().length,0);
});

test('weekly offers expire as a unit and release later weeks', t => {
  const {call,advance,list} = setup(t);
  call('offer',pro,weekly);
  assert.throws(()=>call('cancel',family,{id:1,status:'offered'}),{status:409});
  advance(4);
  assert.equal(list(family).length,0);
  assert.throws(()=>call('confirm',family,{id:1,weeks:3}),{status:409});
  call('offer',pro,{...weekly,start:'2099-01-12T09:00'});
  call('cancel',family,{id:4,status:'offered',scope:'remaining',ids:[4,5,6]});
  assert.ok(list(pro).every(v=>v.status==='cancelled'));
});

const absence = {start:day+'T08:00',end:day+'T10:00'};
test('time off reviews conflicts, preserves bookings, enforces ownership and restores availability', t=>{
 const {timeoff,call,offer,list,db}=setup(t);
 offer('09:00'); call('confirm',family,{id:1});
 assert.throws(()=>timeoff('preview',family,absence),{status:403});
 const preview=timeoff('preview',pro,absence);
 assert.equal(preview.confirmed.length,1);
 assert.equal(preview.confirmed[0].family_id,undefined);
 assert.equal(db.get('SELECT count(*) n FROM professional_time_off').n,0);
 timeoff('save',pro,{...absence,confirmed:[1],offered:[]});
 assert.equal(list(family)[0].status,'confirmed');
 assert.equal(list(family)[0].time_off_conflict,1);
 assert.deepEqual(timeOffList(db.all,family),[]);
 assert.throws(()=>offer('08:00'),{status:409});
 assert.throws(()=>timeoff('withdraw',second,{id:1}),{status:404});
 timeoff('withdraw',pro,{id:1});
 assert.equal(list(family)[0].time_off_conflict,0);
 assert.throws(()=>timeoff('withdraw',pro,{id:1}),{status:409});
 offer('08:00');
});
test('time off rejects stale review and withdraws entire weekly offers atomically',t=>{
 const {timeoff,call,list,db}=setup(t);
 timeoff('preview',pro,absence);
 call('offer',pro,weekly);
 assert.throws(()=>timeoff('save',pro,{...absence,confirmed:[],offered:[]}),{status:409});
 assert.equal(db.get('SELECT count(*) n FROM professional_time_off').n,0);
 const review=timeoff('preview',pro,absence);
 assert.equal(review.offered.length,3);
 timeoff('save',pro,{...absence,confirmed:[],offered:review.offered.map(v=>v.id)});
 assert.ok(list(pro).every(v=>v.status==='cancelled'));
 assert.throws(()=>call('confirm',family,{id:1,weeks:3}),{status:409});
 timeoff('withdraw',pro,{id:1});
 assert.ok(list(pro).every(v=>v.status==='cancelled'));
});
test('time off validates intervals and allows adjacent blocks',t=>{
 const {timeoff}=setup(t);
 for(const end of [absence.start,'2099-02-30T12:00','garbage']) assert.throws(()=>timeoff('preview',pro,{...absence,end}),{status:400});
 timeoff('save',pro,{...absence,confirmed:[],offered:[]});
 assert.throws(()=>timeoff('preview',pro,absence),{status:409});
 timeoff('save',pro,{start:absence.end,end:day+'T11:00',confirmed:[],offered:[]});
});

test('family reschedule request is private, idempotent and preserves the reservation',t=>{
 const {call,offer,list,db,advance}=setup(t);
 offer('09:00');
 assert.throws(()=>call('request-reschedule',family,{id:1}),{status:409});
 call('confirm',family,{id:1});
 assert.throws(()=>call('request-reschedule',other,{id:1}),{status:404});
 assert.throws(()=>call('request-reschedule',pro,{id:1}),{status:403});
 call('request-reschedule',family,{id:1});
 call('request-reschedule',family,{id:1});
 assert.equal(list(family)[0].status,'confirmed');
 assert.equal(list(pro)[0].reschedule_requested,1);
 assert.equal(db.get("SELECT count(*) n FROM audit WHERE action='visit_reschedule_requested'").n,1);
 offer('10:00');call('confirm',family,{id:2,replace:1});
 assert.equal(list(family).find(v=>v.id===2).reschedule_requested,0);
 assert.throws(()=>call('request-reschedule',family,{id:1}),{status:409});
 advance(5);
 assert.throws(()=>call('request-reschedule',family,{id:2}),{status:409});
});

test('replacement requires both decisions and preserves other weekly visits',t=>{
 const {call,replacement,replacements,list,db}=setup(t);
 call('offer',pro,weekly);call('confirm',family,{id:1,weeks:3});
 assert.throws(()=>replacement('request',other,{id:1}),{status:404});
 assert.throws(()=>replacement('request',pro,{id:1}),{status:403});
 replacement('request',family,{id:1});replacement('request',family,{id:1});
 assert.equal(replacements(admin).length,1);assert.equal(replacements(other).length,0);
 assert.throws(()=>replacement('candidates',family,{id:1}),{status:403});
 assert.deepEqual(replacement('candidates',admin,{id:1}).candidates.map(p=>p.id),[4]);
 replacement('propose',admin,{id:1,professional:4});
 assert.equal(replacements(pro).length,0);assert.equal(replacements(second).length,1);
 assert.throws(()=>replacement('respond',pro,{id:1,decision:'accept'}),{status:404});
 assert.throws(()=>replacement('confirm',family,{id:1}),{status:409});
 replacement('respond',second,{id:1,decision:'accept'});
 assert.equal(list(pro).filter(v=>v.status==='confirmed').length,3);
 replacement('confirm',family,{id:1});
 assert.equal(list(pro).filter(v=>v.status==='confirmed').length,2);
 assert.equal(list(second).filter(v=>v.status==='confirmed').length,1);
 assert.equal(list(family).filter(v=>v.status==='confirmed').length,3);
 assert.equal(db.get('SELECT status FROM visits WHERE id=1').status,'moved');
 assert.equal(db.get('SELECT status,new_visit_id FROM visit_replacements WHERE id=1').new_visit_id,4);
 assert.throws(()=>replacement('confirm',family,{id:1}),{status:409});
 assert.equal(replacements(admin).length,0);
});
test('replacement rechecks availability at final acceptance and allows withdrawal',t=>{
 const {offer,call,replacement,timeoff,list,db}=setup(t);
 offer('09:00');call('confirm',family,{id:1});replacement('request',family,{id:1});
 replacement('propose',admin,{id:1,professional:4});replacement('respond',second,{id:1,decision:'accept'});
 timeoff('save',second,{...absence,confirmed:[],offered:[]});
 assert.throws(()=>replacement('confirm',family,{id:1}),{status:409});
 assert.equal(list(pro)[0].status,'confirmed');assert.equal(db.get('SELECT count(*) n FROM visits').n,1);
 assert.throws(()=>replacement('withdraw',other,{id:1}),{status:404});
 replacement('withdraw',admin,{id:1});replacement('request',family,{id:1});
 assert.deepEqual(replacement('candidates',admin,{id:2}).candidates,[]);
 timeoff('withdraw',second,{id:1});
 replacement('propose',admin,{id:2,professional:4});replacement('respond',second,{id:2,decision:'decline'});
 assert.equal(db.get('SELECT status FROM visit_replacements WHERE id=2').status,'requested');
 replacement('propose',admin,{id:2,professional:4});
 call('cancel',family,{id:1,status:'confirmed'});
 assert.throws(()=>replacement('respond',second,{id:2,decision:'accept'}),{status:409});
});
test('replacement conflicts with new offers and rejects started visits',t=>{
 const {offer,call,replacement,advance}=setup(t);
 offer('09:00');call('confirm',family,{id:1});replacement('request',family,{id:1});
 replacement('propose',admin,{id:1,professional:4});replacement('respond',second,{id:1,decision:'accept'});
 offer('09:00',3,second);
 assert.throws(()=>replacement('confirm',family,{id:1}),{status:409});
 advance(4);
 assert.throws(()=>replacement('confirm',family,{id:1}),{status:409});
});

test('attendance records server time, checks ownership and supports family confirmation',t=>{
 const {offer,call,list,db,advance,clock}=setup(t);
 offer('09:00');call('confirm',family,{id:1});
 assert.throws(()=>call('check-in',pro,{id:1}),{status:409});
 advance(3);
 assert.throws(()=>call('check-in',family,{id:1}),{status:403});
 assert.throws(()=>call('check-in',second,{id:1}),{status:404});
 call('check-in',pro,{id:1});const started=clock();advance(0.25);call('check-in',pro,{id:1});
 assert.equal(list(family)[0].checked_in_at,started);
 assert.equal(db.get("SELECT count(*) n FROM notifications WHERE kind='visit_started'").n,1);
 assert.throws(()=>call('confirm-attendance',family,{id:1}),{status:409});
 advance(1);call('complete',pro,{id:1});
 assert.equal(list(family)[0].completed_at,clock());
 assert.throws(()=>call('confirm-attendance',other,{id:1}),{status:404});
 call('confirm-attendance',family,{id:1});call('confirm-attendance',family,{id:1});
 assert.equal(list(pro)[0].family_confirmed_at,clock());
 assert.equal(db.get("SELECT count(*) n FROM audit WHERE action='visit_attendance_confirmed'").n,1);
});
test('time off prevents check-in and missing starts are not fabricated',t=>{
 const {offer,call,timeoff,advance,list}=setup(t);
 offer('09:00');call('confirm',family,{id:1});
 timeoff('save',pro,{...absence,confirmed:[1],offered:[]});advance(3);
 assert.throws(()=>call('check-in',pro,{id:1}),{status:409});
 advance(1);assert.throws(()=>call('check-in',pro,{id:1}),{status:409});
 call('complete',pro,{id:1});assert.equal(list(family)[0].checked_in_at,null);
});
test('visit reminders persist once, respect time off and handle each weekly date',t=>{
 const {call,remind,db,timeoff,advance}=setup(t);
 call('offer',pro,weekly);call('confirm',family,{id:1,weeks:3});
 timeoff('save',pro,{...absence,confirmed:[1],offered:[]});
 assert.equal(remind(),0);timeoff('withdraw',pro,{id:1});
 assert.equal(remind(),1);assert.equal(remind(),0);
 assert.equal(db.get("SELECT count(*) n FROM notifications WHERE kind='visit_reminder'").n,2);
 advance(7*24);assert.equal(remind(),1);
 call('cancel',family,{id:3,status:'confirmed'});advance(7*24);assert.equal(remind(),0);
});
test('stale reminder emails are suppressed before delivery',async t=>{
 const {offer,call,remind,db,clock}=setup(t);
 db.run("UPDATE users SET email_verified_at=1,email_notifications=1");
 offer('09:00');call('confirm',family,{id:1});remind();
 call('cancel',family,{id:1,status:'confirmed'});
 const sent=[];await sendDueEmails(db,{sendNotice:async m=>sent.push(m)},{now:clock});
 assert.ok(sent.every(m=>!m.text.includes('within the next 24 hours')));
 assert.equal(db.get("SELECT count(*) n FROM email_outbox WHERE last_error='Visit reminder is no longer applicable.'").n,2);
});
test('reminder insertion rolls back both recipients and marker on failure',t=>{
 const {offer,call,db,clock,remind}=setup(t);offer('09:00');call('confirm',family,{id:1});
 let inserts=0;
 assert.throws(()=>queueVisitReminders({...db,run:(sql,...args)=>{
  if(sql.startsWith('INSERT INTO notifications')&&++inserts===2)throw new Error('test failure');
  return db.run(sql,...args);
 }},{now:clock}),/test failure/);
 assert.equal(db.get('SELECT reminded_at FROM visits WHERE id=1').reminded_at,null);
 assert.equal(db.get("SELECT count(*) n FROM notifications WHERE kind='visit_reminder'").n,0);
 assert.equal(remind(),1);
});

test('support threads are private, versioned and can reopen without changing attendance',t=>{
 const {support,offer,call,advance,db}=setup(t);
 offer('09:00');call('confirm',family,{id:1});
 const report={kind:'attendance',visit:1,message:'The visit did not happen.'};
 assert.throws(()=>support('create',family,report),{status:409});advance(4);
 assert.throws(()=>support('create',other,report),{status:404});
 support('create',family,report);
 assert.throws(()=>support('create',family,report),{status:409});
 assert.equal(support('list',pro,{}).items.length,0);
 assert.equal(support('list',other,{}).items.length,0);
 assert.equal(support('list',admin,{}).items[0].messages[0].message,report.message);
 assert.throws(()=>support('reply',other,{id:1,version:1,message:'intrusion',status:'open'}),{status:404});
 assert.throws(()=>support('reply',family,{id:1,version:1,message:'close',status:'resolved'}),{status:403});
 support('reply',admin,{id:1,version:1,message:'We are reviewing this.',status:'open'});
 assert.throws(()=>support('reply',admin,{id:1,version:1,message:'stale',status:'resolved'}),{status:409});
 support('reply',admin,{id:1,version:2,message:'Reviewed with the reporter.',status:'resolved'});
 assert.equal(support('list',family,{}).items.length,0);
 support('reply',family,{id:1,version:3,message:'I still need help.',status:'open'});
 assert.equal(support('list',family,{}).items[0].messages.length,4);
 assert.equal(db.get('SELECT status FROM visits WHERE id=1').status,'confirmed');
 assert.equal(db.get('SELECT checked_in_at FROM visits WHERE id=1').checked_in_at,null);
});
test('support pagination and validation preserve scope',t=>{
 const {support,db}=setup(t);
 assert.throws(()=>support('create',family,{kind:'general',message:' '}),{status:400});
 assert.throws(()=>support('create',family,{kind:'visit',message:'Help'}),{status:400});
 for(let i=0;i<22;i++){
  support('create',family,{kind:'general',message:'Question '+i});
  support('reply',admin,{id:i+1,version:1,message:'Answered',status:'resolved'});
 }
 const first=support('list',family,{filter:'resolved'});
 assert.equal(first.items.length,20);
 const secondPage=support('list',family,{filter:'resolved',before:first.nextBefore});
 assert.equal(secondPage.items.length,2);
 assert.equal(support('list',other,{filter:'all',before:first.nextBefore}).items.length,0);
 assert.equal(db.get("SELECT count(*) n FROM support_requests WHERE status='resolved'").n,22);
});
