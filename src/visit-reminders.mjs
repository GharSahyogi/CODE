import {notifier} from './notifications.mjs';

// A persisted marker and both recipients' notifications commit together.
// Polling/restarts cannot create a second reminder for the same visit.
export function queueVisitReminders(deps,{now=Date.now,limit=100}={}) {
 const {all,run,transaction}=deps, notices=notifier(deps);
 let queued=0;
 transaction(()=>{
  const time=now();
  const visits=all(`SELECT v.id,r.family_id,e.professional_id FROM visits v
   JOIN enquiries e ON e.id=v.enquiry_id JOIN requirements r ON r.id=e.requirement_id
   JOIN users f ON f.id=r.family_id JOIN users p ON p.id=e.professional_id
   WHERE v.status='confirmed' AND v.reminded_at IS NULL AND v.starts_at>? AND v.starts_at<=?
   AND f.deleted_at IS NULL AND p.deleted_at IS NULL
   -- Regular visits are announced once, not every day.
   AND (v.routine_id IS NULL OR NOT EXISTS (SELECT 1 FROM visits x WHERE x.routine_id=v.routine_id AND x.starts_at<v.starts_at))
   AND NOT EXISTS (SELECT 1 FROM professional_time_off t WHERE t.professional_id=e.professional_id
    AND t.withdrawn_at IS NULL AND t.starts_at<v.ends_at AND t.ends_at>v.starts_at)
   ORDER BY v.starts_at,v.id LIMIT ?`,time,time+86400000,limit);
  for(const v of visits){
   if(!run('UPDATE visits SET reminded_at=? WHERE id=? AND reminded_at IS NULL',time,v.id).changes)continue;
   notices.notify(v.family_id,'visit_reminder',v.id);
   notices.notify(v.professional_id,'visit_reminder',v.id);
   queued++;
  }
 });
 return queued;
}
