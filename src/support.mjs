import {requireRole} from './auth.mjs';
import {fail} from './http.mjs';
import {field} from './validation.mjs';
import {notifier} from './notifications.mjs';
const key=value=>{const n=Number(value);if(!['string','number'].includes(typeof value)||!Number.isSafeInteger(n)||n<1)fail(400,'Choose a valid record.');return n;};
export function supportList({all},user,body={}) {
 if(!user)fail(401,'Sign in to view support.');
 const filter=body.filter??'open';if(!['all','open','resolved'].includes(filter))fail(400,'Choose a valid filter.');
 const before=body.before===undefined?Number.MAX_SAFE_INTEGER:key(body.before);
 const rows=all(`SELECT s.*,u.name AS reporter_name FROM support_requests s JOIN users u ON u.id=s.reporter_id
 WHERE s.id<? AND (?='all' OR s.status=?) ${user.role==='admin'?'':'AND s.reporter_id=?'} ORDER BY s.id DESC LIMIT 21`,before,filter,filter,...(user.role==='admin'?[]:[user.id]));
 const items=rows.slice(0,20).map(s=>({...s,messages:all(`SELECT m.id,m.message,m.created_at,u.role AS author_role FROM support_messages m JOIN users u ON u.id=m.author_id WHERE m.request_id=? ORDER BY m.id`,s.id)}));
 return {items,filter,nextBefore:rows.length>20?items.at(-1).id:null};
}
export function supportRoutes(deps){
 const {get,run,transaction,audit,now=Date.now}=deps,notices=notifier(deps);
 return {
 'POST /api/support/list':({body,user})=>supportList(deps,user,body),
 'POST /api/support/create':({body,user})=>{
  if(user?.role!=='family')requireRole(user,'professional');
  const message=field(body,'message',2000),kind=body.kind;
  if(!['general','visit','attendance'].includes(kind))fail(400,'Choose a support category.');
  const visit=body.visit===undefined||body.visit===''?null:key(body.visit);
  if(kind!=='general'&&!visit)fail(400,'Choose the visit this report concerns.');
  transaction(()=>{
   if(visit){const v=get(`SELECT v.* FROM visits v JOIN enquiries e ON e.id=v.enquiry_id JOIN requirements r ON r.id=e.requirement_id WHERE v.id=? AND ${user.role==='family'?'r.family_id':'e.professional_id'}=?`,visit,user.id);
    if(!v)fail(404,'Visit unavailable.');
    if(kind==='attendance'&&(v.starts_at>now()||!['confirmed','completed'].includes(v.status)))fail(409,'Attendance can be disputed once a confirmed visit has started.');
   }
   if(get("SELECT 1 FROM support_requests WHERE reporter_id=? AND kind=? AND visit_id IS ? AND status='open'",user.id,kind,visit))fail(409,'An open request already exists for this topic. Add a reply there.');
   if(get("SELECT count(*) n FROM support_requests WHERE reporter_id=? AND status='open'",user.id).n>=20)fail(409,'You have 20 open requests. Please update an existing request.');
   const id=Number(run("INSERT INTO support_requests(reporter_id,visit_id,kind,status,version) VALUES (?,?,?,'open',1)",user.id,visit,kind).lastInsertRowid);
   run('INSERT INTO support_messages(request_id,author_id,message,created_at) VALUES (?,?,?,?)',id,user.id,message,now());
   audit(user.id,'support_created',id);notices.admins('support_created',id);
  });
 },
 'POST /api/support/reply':({body,user})=>{
  if(!user)fail(401,'Sign in to reply.');
  const id=key(body.id),version=key(body.version),message=field(body,'message',2000);
  const status=body.status;if(!['open','resolved'].includes(status))fail(400,'Choose open or resolved.');
  transaction(()=>{
   const s=get('SELECT * FROM support_requests WHERE id=?',id);
   if(!s||(user.role!=='admin'&&s.reporter_id!==user.id))fail(404,'Support request unavailable.');
   if(s.version!==version)fail(409,'This request changed. Refresh and review the latest reply.');
   if(user.role!=='admin'&&status!=='open')fail(403,'Only the team can resolve a request.');
   run('UPDATE support_requests SET status=?,version=version+1 WHERE id=?',status,id);
   run('INSERT INTO support_messages(request_id,author_id,message,created_at) VALUES (?,?,?,?)',id,user.id,message,now());
   audit(user.id,status==='resolved'?'support_resolved':'support_replied',id);
   if(user.role==='admin')notices.notify(s.reporter_id,'support_updated',id);else notices.admins('support_updated',id);
  });
 }
 };
}
