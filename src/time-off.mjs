import { fail } from './http.mjs';
import { requireRole } from './auth.mjs';
import { notifier } from './notifications.mjs';

export function indiaTime(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value)) fail(400,'Choose a valid date and time in India.');
  const time = Date.parse(value + ':00+05:30');
  if (!Number.isFinite(time) || new Date(time + 330 * 60000).toISOString().slice(0,16) !== value)
    fail(400,'Choose a valid date and time in India.');
  return time;
}

export const timeOffConflict = `EXISTS (SELECT 1 FROM professional_time_off t
  WHERE t.professional_id=e.professional_id AND t.withdrawn_at IS NULL
  AND t.starts_at<v.ends_at AND t.ends_at>v.starts_at)`;

// A visit in time off that nobody moved did not happen. It is closed a day later, unless it was marked complete.
export function closeMissedVisits({all,run,audit,transaction},now=Date.now()) {
  return transaction(()=>{
    const missed = all(`SELECT v.id,e.professional_id FROM visits v JOIN enquiries e ON e.id=v.enquiry_id
      WHERE v.status='confirmed' AND v.checked_in_at IS NULL AND v.ends_at<=? AND ${timeOffConflict}`,now-86400000);
    for (const visit of missed) { run("UPDATE visits SET status='cancelled' WHERE id=?",visit.id); audit(visit.professional_id,'visit_cancelled',visit.id); }
    return missed.length;
  });
}

export function timeOffList(all,user,now=Date.now()) {
  if (user.role === 'family') return [];
  return all(`SELECT t.id,t.starts_at,t.ends_at,u.name AS professional_name
    FROM professional_time_off t JOIN users u ON u.id=t.professional_id
    WHERE t.withdrawn_at IS NULL AND t.ends_at>? ${user.role === 'professional' ? 'AND t.professional_id=?' : ''}
    ORDER BY t.starts_at,t.id`,now,...(user.role === 'professional' ? [user.id] : []));
}

const visitJoin = `FROM visits v JOIN enquiries e ON e.id=v.enquiry_id
  JOIN requirements r ON r.id=e.requirement_id`;

export function timeOffRoutes(deps) {
  const {get,all,run,transaction,audit,now=Date.now} = deps;
  const notices = notifier(deps);
  function interval(body) {
    const start = indiaTime(body.start), end = indiaTime(body.end);
    if (end <= start || end <= now()) fail(400,'The end must be after the start and in the future.');
    return {start,end};
  }
  function available(user,start,end) {
    if (get(`SELECT 1 FROM professional_time_off WHERE professional_id=? AND withdrawn_at IS NULL
      AND starts_at<? AND ends_at>?`,user.id,end,start)) fail(409,'This overlaps time off already saved.');
  }
  function impact(user,start,end) {
    // Withdraw an entire unanswered weekly offer if any of its dates overlaps.
    const visits = all(`SELECT v.id,v.status,v.series_id,v.starts_at,v.ends_at,r.id AS request_id,
      r.category,r.family_id ${visitJoin} WHERE e.professional_id=? AND (
      (v.status='confirmed' AND v.ends_at>? AND v.starts_at<? AND v.ends_at>?) OR
      (v.status='offered' AND coalesce((SELECT first.starts_at FROM visits first WHERE first.id=v.series_id),v.starts_at)>?
        AND ((v.starts_at<? AND v.ends_at>?) OR (v.series_id IS NOT NULL AND EXISTS
          (SELECT 1 FROM visits member WHERE member.series_id=v.series_id AND member.status='offered'
            AND member.starts_at<? AND member.ends_at>?))))) ORDER BY v.starts_at,v.id`,
    user.id,now(),end,start,now(),end,start,end,start);
    return {confirmed:visits.filter(v=>v.status==='confirmed'),offered:visits.filter(v=>v.status==='offered')};
  }
  const snapshot = rows => rows.map(v=>v.id);
  function unchanged(actual,expected) {
    return Array.isArray(expected) && actual.length===expected.length && actual.every((v,i)=>v===expected[i]);
  }
  return {
    'POST /api/time-off/preview': ({body,user}) => {
      requireRole(user,'professional');
      const {start,end} = interval(body);
      available(user,start,end);
      const result = impact(user,start,end);
      // No household contact information or names are needed to review the impact.
      const publicRows = rows => rows.map(({family_id,...row})=>row);
      return {confirmed:publicRows(result.confirmed),offered:publicRows(result.offered)};
    },
    'POST /api/time-off/save': ({body,user}) => {
      requireRole(user,'professional');
      const {start,end} = interval(body);
      transaction(()=> {
        available(user,start,end);
        const {confirmed,offered} = impact(user,start,end);
        if (!unchanged(snapshot(confirmed),body.confirmed) || !unchanged(snapshot(offered),body.offered))
          fail(409,'Your schedule changed. Review the affected visits again before saving.');
        const id = Number(run('INSERT INTO professional_time_off(professional_id,starts_at,ends_at) VALUES (?,?,?)',user.id,start,end).lastInsertRowid);
        const seen = new Set();
        for (const visit of offered) {
          run("UPDATE visits SET status='cancelled' WHERE id=?",visit.id);
          audit(user.id,'visit_withdrawn',visit.id);
          const group = visit.series_id ?? visit.id;
          if (!seen.has(group)) notices.notify(visit.family_id,'visit_withdrawn',visit.id);
          seen.add(group);
        }
        for (const family of new Set(confirmed.map(v=>v.family_id))) notices.notify(family,'visit_time_off',id);
        notices.admins(confirmed.length ? 'time_off_conflict' : 'time_off_saved',id);
        audit(user.id,'time_off_saved',id);
      });
    },
    'POST /api/time-off/withdraw': ({body,user}) => {
      requireRole(user,'professional');
      const id = Number(body.id);
      if (!['string','number'].includes(typeof body.id) || !Number.isSafeInteger(id) || id<1) fail(400,'Choose a valid time-off entry.');
      transaction(()=> {
        const entry = get('SELECT * FROM professional_time_off WHERE id=? AND professional_id=?',id,user.id);
        if (!entry) fail(404,'Time-off entry unavailable.');
        if (entry.withdrawn_at || entry.ends_at<=now()) fail(409,'This time-off entry is no longer active.');
        const affected = all(`SELECT v.id,r.family_id ${visitJoin} WHERE e.professional_id=?
          AND v.status='confirmed' AND v.ends_at>? AND v.starts_at<? AND v.ends_at>?`,user.id,now(),entry.ends_at,entry.starts_at);
        run('UPDATE professional_time_off SET withdrawn_at=? WHERE id=?',now(),id);
        const restored = affected.filter(v=>!get(`SELECT 1 ${visitJoin} WHERE v.id=? AND ${timeOffConflict}`,v.id));
        for (const family of new Set(restored.map(v=>v.family_id))) notices.notify(family,'visit_availability_restored',id);
        notices.admins('time_off_withdrawn',id);
        audit(user.id,'time_off_withdrawn',id);
      });
    }
  };
}
