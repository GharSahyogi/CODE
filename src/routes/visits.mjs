import { indiaDate } from '../../public/agreement-terms.js';
import { indiaTime, timeOffConflict } from '../time-off.mjs';
import { requireRole } from '../auth.mjs';
import { fail } from '../http.mjs';
import { notifier } from '../notifications.mjs';
import { integer, visitDuration } from '../validation.mjs';
import { profileMatches, withAreas } from '../areas.mjs';

const join = `FROM visits v JOIN enquiries e ON e.id=v.enquiry_id
  JOIN requirements r ON r.id=e.requirement_id`;
const week = 7 * 86400000;
// An unconfirmed series expires as a unit at its first start.
const liveOffer = `v.status='offered' AND coalesce(
  (SELECT first.starts_at FROM visits first WHERE first.id=v.series_id),v.starts_at)>?`;
const conflict = () => fail(409, 'This time is no longer available. Refresh your dashboard.');
const idOf = (body, name = 'id') => {
  if (!['string','number'].includes(typeof body[name]) || !/^[1-9]\d*$/.test(body[name])) fail(400, 'Choose a valid record.');
  return integer(body, name, Number.MAX_SAFE_INTEGER);
};

// One visit, or several at once: daily visits would otherwise need a press each.
const severalOf = body => {
  if (body.ids === undefined) return [idOf(body)];
  if (!Array.isArray(body.ids) || !body.ids.length || body.ids.length > 60) fail(400, 'Choose a valid record.');
  return [...new Set(body.ids.map(id => idOf({id})))];
};

// The weekly masks use Monday first, then morning, afternoon, evening and night.
// Check the start and every local hour boundary crossed, excluding the end.
export function covers(row, start, end) {
  if (!row.avail_days || !row.avail_periods) return true;
  const offset = 330 * 60000;
  const hour = 3600000;
  for (let at = start + offset; at < end + offset; at = (Math.floor(at / hour) + 1) * hour) {
    const date = new Date(at);
    const day = (date.getUTCDay() + 6) % 7;
    const h = date.getUTCHours();
    const period = h < 6 || h >= 21 ? 3 : h < 12 ? 0 : h < 17 ? 1 : 2;
    if (!(row.avail_days & (1 << day)) || !(row.avail_periods & (1 << period))) return false;
  }
  return true;
}

export const teamVisits = 60;
export function schedule(all, user, now = Date.now()) {
  const filter = {professional:'e.professional_id=?', family:'r.family_id=?', admin:'1=1'}[user.role];
  const ids = user.role === 'admin' ? [] : [user.id];
  const select = `SELECT v.*,CASE WHEN v.status='confirmed' THEN ${timeOffConflict} ELSE 0 END AS time_off_conflict,(SELECT c.reason FROM attendance_corrections c WHERE c.visit_id=v.id ORDER BY c.id DESC LIMIT 1) AS correction,r.id AS request_id,r.category,r.locality,p.name AS professional_name
    ${join} JOIN users p ON p.id=e.professional_id WHERE ${filter} AND `;
  const past = all(select + `v.status IN ('completed','cancelled','moved') ORDER BY v.id DESC LIMIT ${user.role === 'admin' ? 10 : 30}`, ...ids);
  if (user.role !== 'admin') return [...all(select + `(v.status='confirmed' OR (${liveOffer})) ORDER BY v.starts_at`, ...ids, now), ...past];
  // Regular visits add hundreds of bookings. The team sees the next few, and every one that needs attention.
  const attention = `(v.routine_id IS NULL OR v.reschedule_requested=1 OR ${timeOffConflict})`;
  return [
    ...all(select + `(v.status='confirmed' OR (${liveOffer})) AND ${attention} ORDER BY v.starts_at`, now),
    ...all(select + `v.status='confirmed' AND v.ends_at>? AND NOT ${attention} ORDER BY v.starts_at LIMIT ?`, now, teamVisits),
    ...past
  ];
}

// Close future offers when eligibility changes. Account deletion also ends bookings.
export function closeVisits(deps, user, deleting = false) {
  const professional = user.role === 'professional';
  const now = Date.now();
  const rows = deps.all(`SELECT v.id,v.status,v.series_id,v.routine_id,r.family_id,e.professional_id ${join}
    WHERE ${professional ? 'e.professional_id' : 'r.family_id'}=?
    AND ((${liveOffer}) OR (v.status='confirmed' AND ? AND v.ends_at>?))`,
    user.id, now, Number(deleting), now);
  const notices = notifier(deps);
  const notified = new Set();
  for (const item of rows) {
    deps.run("UPDATE visits SET status='cancelled' WHERE id=?", item.id);
    const group = item.routine_id ? 'routine ' + item.routine_id : item.series_id;
    if (group && notified.has(group)) continue;
    notified.add(group);
    notices.notify(professional ? item.family_id : item.professional_id,
      item.status === 'confirmed' ? 'visit_cancelled' : 'visit_withdrawn', item.id);
  }
  // Regular visits: suggestions close with the other offers. When bookings end, so do they.
  for (const item of deps.all(`SELECT t.id,t.status,r.family_id,e.professional_id FROM routines t JOIN enquiries e ON e.id=t.enquiry_id JOIN requirements r ON r.id=e.requirement_id
    WHERE ${professional ? 'e.professional_id' : 'r.family_id'}=? AND (t.status='offered' OR (t.status='active' AND ?))`, user.id, Number(deleting))) {
    deps.run('UPDATE routines SET status=? WHERE id=?', item.status === 'offered' ? 'withdrawn' : 'ended', item.id);
    if (item.status === 'offered') notices.notify(professional ? item.family_id : item.professional_id, 'visit_withdrawn', item.id);
  }
}

// A professional can be in one place at a time. A family can have a cook and a babysitter at home together, but not two cooks.
export const clashSql = `SELECT 1 ${join} WHERE v.status='confirmed' AND (e.professional_id=? OR (r.family_id=? AND r.category=?)) AND v.starts_at<? AND v.ends_at>?`;

// The request and profile of two people who can book visits together, or stops.
export function connectedPair({db, get}, id) {
  const request = get(`SELECT r.*,e.professional_id FROM enquiries e JOIN requirements r ON r.id=e.requirement_id
    JOIN users f ON f.id=r.family_id JOIN users p ON p.id=e.professional_id
    WHERE e.id=? AND e.status='connected' AND r.status='connected' AND f.deleted_at IS NULL AND p.deleted_at IS NULL`, id);
  if (!request) fail(404, 'Connected introduction unavailable.');
  const profile = withAreas(db, [get('SELECT * FROM professionals WHERE user_id=?',request.professional_id)])[0];
  if (!profile.approved || !profile.visible || profile.category !== request.category || !profileMatches(profile, request))
    fail(409, 'An active reviewed profile matching this request is required.');
  return {request, profile};
}
// Stops unless this connected pair can have a visit at this time. Returns the request.
function eligibleVisit(deps, id, start, end) {
  const {get} = deps;
  const {request, profile} = connectedPair(deps, id);
  if (!covers(profile,start,end) || !covers(request,start,end))
    fail(409,'Choose a time fully within both weekly schedules.');
  if (get(`SELECT 1 FROM professional_time_off WHERE professional_id=? AND withdrawn_at IS NULL AND starts_at<? AND ends_at>?`,
    request.professional_id,end,start)) fail(409,'The professional is unavailable during this time.');
  return request;
}

// Books the first visit a family asked for, once both sides have agreed to work together. Returns false when the
// time has gone, so the professional can offer another. Call inside a transaction.
export function bookRequested(deps, enquiry, actor) {
  const {get, run, audit, now = Date.now} = deps;
  // The time was chosen from this person's calendar, so it means nothing for anyone else.
  const request = get(`SELECT r.requested_start,r.start_on,r.duration_minutes,r.family_id,r.category,e.professional_id FROM enquiries e JOIN requirements r ON r.id=e.requirement_id
    WHERE e.id=? AND r.requested_professional_id=e.professional_id`, enquiry);
  if (!request?.requested_start || request.requested_start <= now()) return false;
  if (request.start_on && indiaDate(request.requested_start) < request.start_on) return false;
  const start = request.requested_start;
  const end = start + (request.duration_minutes ?? 60) * 60000;
  try { eligibleVisit(deps, enquiry, start, end); }
  catch (error) { if (error.status) return false; throw error; }
  if (get(`SELECT 1 ${join} WHERE (v.status='confirmed' OR (${liveOffer})) AND ((r.family_id=? AND r.category=?) OR e.professional_id=?) AND v.starts_at<? AND v.ends_at>?`,
    now(), request.family_id, request.category, request.professional_id, end, start)) return false;
  const id = Number(run("INSERT INTO visits(enquiry_id,starts_at,ends_at,status) VALUES (?,?,?,'confirmed')", enquiry, start, end).lastInsertRowid);
  audit(actor, 'visit_confirmed', id);
  return true;
}

export function visitRoutes(deps) {
  const {get, run, transaction, audit, now = Date.now} = deps;
  const notices = notifier(deps);
  const eligible = (id, start, end) => eligibleVisit(deps, id, start, end);

  return {
    'POST /api/visits/offer': ({body,user}) => {
      requireRole(user,'professional');
      const enquiry = idOf(body,'enquiry');
      const duration = visitDuration(body);
      const weeks = body.weeks === undefined ? 1 : idOf(body,'weeks');
      if (weeks > 12) fail(400,'Choose up to 12 weekly visits.');
      const local = body.start;
      if (!duration || typeof local !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(local))
        fail(400, 'Choose a visit time and duration.');
      const start = indiaTime(local);
      const end = start + duration * 60000;
      if (!Number.isFinite(start) || new Date(start + 330 * 60000).toISOString().slice(0,16) !== local)
        fail(400, 'Choose a valid date and time.');
      transaction(() => {
        if (!get('SELECT 1 FROM enquiries WHERE id=? AND professional_id=?', enquiry, user.id)) fail(404, 'Introduction unavailable.');
        if (start <= now()) fail(400, 'Choose a future time in India.');
        const request = eligible(enquiry,start,end);
        if (get(`SELECT count(*) AS n FROM visits v WHERE v.enquiry_id=? AND ${liveOffer}
          AND (v.series_id IS NULL OR v.series_id=v.id)`,enquiry,now()).n >= 5)
          fail(409,'Withdraw a time before offering more than five alternatives.');
        if (request.duration_minutes && request.duration_minutes !== duration) fail(400, 'Use the requested visit length.');
        const time = now();
        let first;
        for (let i = 0; i < weeks; i++) {
          const from = start + week*i;
          const to = end + week*i;
          if (i) eligible(enquiry,from,to);
          if (get(`SELECT 1 ${join} WHERE e.professional_id=? AND (v.status='confirmed' OR (${liveOffer}))
            AND v.starts_at<? AND v.ends_at>?`, user.id,time,to,from))
            fail(409,`Week ${i+1} overlaps another offer or visit. No times were saved.`);
          const result = run("INSERT INTO visits(enquiry_id,starts_at,ends_at,status,series_id) VALUES (?,?,?,'offered',?)",
            enquiry,from,to,first ?? null);
          const id = Number(result.lastInsertRowid);
          if (!i) {
            first = id;
            if (weeks > 1) run('UPDATE visits SET series_id=id WHERE id=?',id);
          }
          audit(user.id,'visit_offered',id);
        }
        notices.notify(request.family_id,weeks > 1 ? 'series_offered' : 'visit_offered',first);
      });
    },
    'POST /api/visits/confirm': ({body,user}) => {
      requireRole(user,'family');
      const id = idOf(body);
      const replace = body.replace === undefined ? null : idOf(body,'replace');
      transaction(() => {
        const slot = get(`SELECT v.*,e.professional_id,r.category ${join} WHERE v.id=? AND r.family_id=?`, id,user.id);
        if (!slot) fail(404,'Visit unavailable.');
        const time = now();
        if (slot.status !== 'offered' || slot.starts_at <= time) conflict();
        const slots = slot.series_id ? deps.all("SELECT * FROM visits WHERE series_id=? ORDER BY starts_at",slot.series_id) : [slot];
        if (slot.series_id && (slot.series_id !== id || body.weeks !== slots.length || replace)) conflict();
        if (!slot.series_id && body.weeks !== undefined) conflict();
        const current = get("SELECT id FROM visits WHERE enquiry_id=? AND status='confirmed' AND ends_at>?",slot.enquiry_id,time);
        const previous = replace && get(`SELECT series_id,routine_id FROM visits WHERE id=? AND enquiry_id=?
          AND status='confirmed' AND starts_at>?`,replace,slot.enquiry_id,time);
        // With other visits booked, the family says whether this one is an extra or takes the place of another.
        if (!slot.series_id && (replace ? !previous : current && body.extra !== true)) conflict();
        for (const visit of slots) {
          if (visit.status !== 'offered' || visit.starts_at <= time) conflict();
          eligible(slot.enquiry_id,visit.starts_at,visit.ends_at);
          if (get(`SELECT 1 ${join} WHERE v.status='confirmed' AND v.id<>? AND ((r.family_id=? AND r.category=?) OR e.professional_id=?)
            AND v.starts_at<? AND v.ends_at>?`, replace ?? 0,user.id,slot.category,slot.professional_id,visit.ends_at,visit.starts_at))
            fail(409,'Another visit is already scheduled at this time. No visits were changed.');
        }
        if (replace) run("UPDATE visits SET status='moved' WHERE id=?",replace);
        const event = replace ? 'visit_moved' : 'visit_confirmed';
        for (const visit of slots) {
          run("UPDATE visits SET status='confirmed',series_id=?,routine_id=? WHERE id=?",previous?.series_id ?? visit.series_id,previous?.routine_id ?? null,visit.id);
          audit(user.id,event,visit.id);
        }
        notices.notify(slot.professional_id,slot.series_id ? 'series_confirmed' : event,id);
      });
    },
    'POST /api/visits/cancel': ({body,user}) => {
      if (user?.role !== 'family') requireRole(user,'professional');
      const id = idOf(body);
      transaction(() => {
        const item = get(`SELECT v.*,e.professional_id,r.family_id ${join} WHERE v.id=? AND (r.family_id=? OR e.professional_id=?)`,id,user.id,user.id);
        if (!item) fail(404,'Visit unavailable.');
        const time = now();
        if (!['offered','confirmed'].includes(item.status) || item.status !== body.status || item.starts_at <= time) conflict();
        const proposed = item.status === 'offered';
        const group = body.scope === 'remaining';
        if (body.scope !== undefined && !group) fail(400,'Choose a valid cancellation scope.');
        if (group && !item.series_id) conflict();
        if (proposed && item.series_id && (!group || item.series_id !== id)) conflict();
        const affected = group ? deps.all(`SELECT id FROM visits WHERE series_id=? AND status=? AND starts_at>=? ORDER BY starts_at`,
          item.series_id,item.status,item.starts_at) : [item];
        if (group && (!Array.isArray(body.ids) || affected.length !== body.ids.length ||
          affected.some((v,i) => v.id !== body.ids[i]))) conflict();
        const event = proposed ? (user.role === 'family' ? 'visit_declined' : 'visit_withdrawn') : 'visit_cancelled';
        for (const visit of affected) {
          run("UPDATE visits SET status='cancelled' WHERE id=?",visit.id);
          audit(user.id,event,visit.id);
        }
        notices.notify(user.role === 'family' ? item.professional_id : item.family_id,
          group && !proposed ? 'series_cancelled' : event,id);
      });
    },
    'POST /api/visits/request-reschedule': ({body,user}) => {
      requireRole(user,'family');
      const id = idOf(body);
      transaction(() => {
        const item = get(`SELECT v.*,e.professional_id ${join} WHERE v.id=? AND r.family_id=?`,id,user.id);
        if (!item) fail(404,'Visit unavailable.');
        if (item.status !== 'confirmed' || item.starts_at <= now()) conflict();
        if (item.reschedule_requested) return;
        run('UPDATE visits SET reschedule_requested=1 WHERE id=?',id);
        audit(user.id,'visit_reschedule_requested',id);
        notices.notify(item.professional_id,'visit_reschedule_requested',id);
        notices.admins('visit_reschedule_requested',id);
      });
    },
    'POST /api/visits/check-in': ({body,user}) => {
      requireRole(user,'professional');
      const id=idOf(body);
      transaction(()=>{
        const visit=get(`SELECT v.*,r.family_id,${timeOffConflict} AS unavailable ${join} WHERE v.id=? AND e.professional_id=?`,id,user.id);
        if(!visit)fail(404,'Visit unavailable.');
        if(visit.status!=='confirmed'||visit.starts_at>now()||visit.ends_at<=now()||visit.unavailable)
          fail(409,'Record a start during the scheduled visit, after resolving any time off.');
        if(visit.checked_in_at)return;
        run('UPDATE visits SET checked_in_at=? WHERE id=?',now(),id);
        audit(user.id,'visit_started',id);notices.notify(visit.family_id,'visit_started',id);
      });
    },
    'POST /api/visits/confirm-attendance': ({body,user}) => {
      requireRole(user,'family');
      const told=new Set();
      transaction(()=>{
        for(const id of severalOf(body)){
          const visit=get(`SELECT v.*,e.professional_id ${join} WHERE v.id=? AND r.family_id=?`,id,user.id);
          if(!visit)fail(404,'Visit unavailable.');
          if(visit.status!=='completed')fail(409,'The professional must record completion first.');
          if(visit.family_confirmed_at)continue;
          run('UPDATE visits SET family_confirmed_at=? WHERE id=?',now(),id);
          audit(user.id,'visit_attendance_confirmed',id);
          if(!told.has(visit.professional_id))notices.notify(visit.professional_id,'visit_attendance_confirmed',id);
          told.add(visit.professional_id);
        }
      });
    },
    'POST /api/visits/complete': ({body,user}) => {
      requireRole(user,'professional');
      const told = new Set();
      transaction(() => {
        for (const id of severalOf(body)) {
          const item = get(`SELECT v.*,r.family_id ${join} WHERE v.id=? AND e.professional_id=?`,id,user.id);
          if (!item) fail(404,'Visit unavailable.');
          if (item.status !== 'confirmed' || item.ends_at > now()) fail(409,'Only a finished visit can be marked complete.');
          run("UPDATE visits SET status='completed',completed_at=? WHERE id=?",now(),id);
          audit(user.id,'visit_completed',id);
          if (!told.has(item.family_id)) notices.notify(item.family_id,'visit_completed',id);
          told.add(item.family_id);
        }
      });
    }
  };
}
