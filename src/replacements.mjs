import {requireRole} from './auth.mjs';
import {fail} from './http.mjs';
import {notifier} from './notifications.mjs';
import {profileMatches,withAreas} from './areas.mjs';
import {covers} from './routes/visits.mjs';
const join=`FROM visit_replacements x JOIN visits v ON v.id=x.visit_id JOIN enquiries e ON e.id=v.enquiry_id JOIN requirements r ON r.id=e.requirement_id`;
const active=`x.status IN ('requested','proposed','accepted') AND v.status='confirmed' AND v.starts_at>?`;
export function replacementList(all,user,now=Date.now()) {
 const filter=user.role==='admin'?'1=1':user.role==='family'?'r.family_id=?':'x.professional_id=?';
 return all(`SELECT x.*,${user.role==='professional'?"CASE WHEN r.details_shared=1 THEN r.details ELSE '' END":"''"} AS details,${user.role==='admin'?'(SELECT i.member_id FROM founding_invitations i WHERE i.family_id=r.family_id AND i.member_id IS NOT NULL)':'NULL'} AS founding_member,v.starts_at,v.ends_at,r.category,r.locality,u.name AS professional_name,p.experience,p.skills,p.charges,p.charges_unit ${join}
 LEFT JOIN users u ON u.id=x.professional_id LEFT JOIN professionals p ON p.user_id=x.professional_id WHERE ${active} AND ${filter} ORDER BY v.starts_at`,now,...(user.role==='admin'?[]:[user.id]));
}
export function replacementRoutes(deps) {
 const {db,get,all,run,transaction,audit,now=Date.now}=deps, notices=notifier(deps);
 const id=b=>{const n=Number(b.id);if(!['string','number'].includes(typeof b.id)||!Number.isSafeInteger(n)||n<1)fail(400,'Choose a valid record.');return n;};
 function record(key) {
  const x=get(`SELECT x.*,v.starts_at,v.ends_at,v.status AS visit_status,e.professional_id AS original_professional,r.family_id,r.id AS request_id ${join} WHERE x.id=?`,key);
  if(!x)fail(404,'Replacement unavailable.');return x;
 }
 function live(x){if(!['requested','proposed','accepted'].includes(x.status)||x.visit_status!=='confirmed'||x.starts_at<=now())fail(409,'This replacement request is no longer active.');}
 function suitable(x,pid){
  const r=get("SELECT r.* FROM requirements r JOIN users u ON u.id=r.family_id WHERE r.id=? AND r.status='connected' AND u.deleted_at IS NULL",x.request_id);
  const p=withAreas(db,all('SELECT p.* FROM professionals p JOIN users u ON u.id=p.user_id WHERE p.user_id=? AND u.deleted_at IS NULL',pid))[0];
  if(!r||!p||pid===x.original_professional||!p.visible||!p.approved||p.category!==r.category||!profileMatches(p,r)||!covers(p,x.starts_at,x.ends_at)||!covers(r,x.starts_at,x.ends_at))return false;
  if(get('SELECT 1 FROM professional_time_off WHERE professional_id=? AND withdrawn_at IS NULL AND starts_at<? AND ends_at>?',pid,x.ends_at,x.starts_at))return false;
  return !get(`SELECT 1 FROM visits v JOIN enquiries e ON e.id=v.enquiry_id WHERE e.professional_id=? AND
   (v.status='confirmed' OR (v.status='offered' AND coalesce((SELECT starts_at FROM visits WHERE id=v.series_id),v.starts_at)>?)) AND v.starts_at<? AND v.ends_at>?`,pid,now(),x.ends_at,x.starts_at);
 }
 return {
 'POST /api/replacements/request':({body,user})=>{requireRole(user,'family');transaction(()=>{
  const v=get(`SELECT v.* FROM visits v JOIN enquiries e ON e.id=v.enquiry_id JOIN requirements r ON r.id=e.requirement_id WHERE v.id=? AND r.family_id=?`,id(body),user.id);
  if(!v)fail(404,'Visit unavailable.');if(v.status!=='confirmed'||v.starts_at<=now())fail(409,'Only future confirmed visits can receive a replacement.');
  if(get("SELECT 1 FROM visit_replacements WHERE visit_id=? AND status IN ('requested','proposed','accepted')",v.id))return;
  const key=Number(run("INSERT INTO visit_replacements(visit_id,status) VALUES (?,'requested')",v.id).lastInsertRowid);
  audit(user.id,'replacement_requested',key);notices.admins('replacement_requested',key);
 });},
 'POST /api/replacements/candidates':({body,user})=>{requireRole(user,'admin');const x=record(id(body));live(x);
  return {candidates:all('SELECT p.user_id AS id,u.name FROM professionals p JOIN users u ON u.id=p.user_id WHERE p.approved=1 AND p.visible=1 ORDER BY u.name,p.user_id').filter(p=>suitable(x,p.id)).slice(0,50)};
 },
 'POST /api/replacements/propose':({body,user})=>{requireRole(user,'admin');transaction(()=>{const x=record(id(body));live(x);
  if(x.status!=='requested')fail(409,'Withdraw the current proposal before choosing again.');
  const pid=Number(body.professional);if(!Number.isSafeInteger(pid)||!suitable(x,pid))fail(409,'This professional is no longer available.');
  run("UPDATE visit_replacements SET professional_id=?,status='proposed' WHERE id=?",pid,x.id);
  audit(user.id,'replacement_proposed',x.id);notices.notify(pid,'replacement_proposed',x.id);
 });},
 'POST /api/replacements/respond':({body,user})=>{requireRole(user,'professional');transaction(()=>{const x=record(id(body));
  if(x.professional_id!==user.id)fail(404,'Replacement unavailable.');live(x);
  if(x.status!=='proposed')fail(409,'This proposal has already changed.');
  if(!['accept','decline'].includes(body.decision))fail(400,'Choose accept or decline.');
  if(body.decision==='decline'){run("UPDATE visit_replacements SET status='requested',professional_id=NULL WHERE id=?",x.id);notices.admins('replacement_declined',x.id);}
  else {if(!suitable(x,user.id))fail(409,'You are no longer available for this visit.');run("UPDATE visit_replacements SET status='accepted' WHERE id=?",x.id);notices.notify(x.family_id,'replacement_accepted',x.id);}
  audit(user.id,'replacement_'+body.decision,x.id);
 });},
 'POST /api/replacements/confirm':({body,user})=>{requireRole(user,'family');transaction(()=>{const x=record(id(body));
  if(x.family_id!==user.id)fail(404,'Replacement unavailable.');live(x);
  if(x.status!=='accepted'||!suitable(x,x.professional_id))fail(409,'The replacement is no longer available. Ask the team to choose again.');
  if(get(`SELECT 1 FROM visits v JOIN enquiries e ON e.id=v.enquiry_id JOIN requirements r ON r.id=e.requirement_id WHERE r.family_id=? AND r.category=(SELECT category FROM requirements WHERE id=?) AND v.status='confirmed' AND v.id<>? AND v.starts_at<? AND v.ends_at>?`,user.id,x.request_id,x.visit_id,x.ends_at,x.starts_at))fail(409,'Another visit overlaps this time.');
  const original=get('SELECT * FROM requirements WHERE id=?',x.request_id);
  const keys=Object.keys(original).filter(k=>!['id','created_at','requested_professional_id','requested_start'].includes(k));
  const request=Number(run(`INSERT INTO requirements(${keys.join(',')}) VALUES (${keys.map(()=>'?').join(',')})`,...keys.map(k=>original[k])).lastInsertRowid);
  // The visit is still at the same home.
  run('INSERT INTO visit_places SELECT ?,address,directions,share_phone,updated_at FROM visit_places WHERE requirement_id=?',request,x.request_id);
  const enquiry=Number(run("INSERT INTO enquiries(requirement_id,professional_id,status) VALUES (?,?,'connected')",request,x.professional_id).lastInsertRowid);
  run("UPDATE visits SET status='moved' WHERE id=?",x.visit_id);
  const visit=Number(run("INSERT INTO visits(enquiry_id,starts_at,ends_at,status) VALUES (?,?,?,'confirmed')",enquiry,x.starts_at,x.ends_at).lastInsertRowid);
  run("UPDATE visit_replacements SET status='completed',new_visit_id=? WHERE id=?",visit,x.id);
  audit(user.id,'replacement_confirmed',x.id);
  for(const who of [x.family_id,x.professional_id,x.original_professional])notices.notify(who,'replacement_confirmed',x.id);
  notices.admins('replacement_confirmed',x.id);
 });},
 'POST /api/replacements/withdraw':({body,user})=>{if(user?.role!=='family')requireRole(user,'admin');transaction(()=>{const x=record(id(body));
  if(user.role==='family'&&x.family_id!==user.id)fail(404,'Replacement unavailable.');live(x);
  run("UPDATE visit_replacements SET status='withdrawn' WHERE id=?",x.id);audit(user.id,'replacement_withdrawn',x.id);
  if(x.professional_id)notices.notify(x.professional_id,'replacement_withdrawn',x.id);
  notices.notify(x.family_id,'replacement_withdrawn',x.id);notices.admins('replacement_withdrawn',x.id);
 });}
 };
}
