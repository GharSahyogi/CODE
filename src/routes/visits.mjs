import { requireRole } from '../auth.mjs';
import { fail } from '../http.mjs';
import { notifier } from '../notifications.mjs';
import { integer, visitDuration } from '../validation.mjs';
import { profileMatches, withAreas } from '../areas.mjs';

const join = `FROM visits v JOIN enquiries e ON e.id=v.enquiry_id
  JOIN requirements r ON r.id=e.requirement_id`;
const conflict = () => fail(409, 'This time is no longer available. Refresh your dashboard.');
const idOf = (body, name = 'id') => {
  if (!['string','number'].includes(typeof body[name]) || !/^[1-9]\d*$/.test(body[name])) fail(400, 'Choose a valid record.');
  return integer(body, name, Number.MAX_SAFE_INTEGER);
};

// The weekly masks use Monday first, then morning, afternoon, evening and night.
// Check the start and every local hour boundary crossed, excluding the end.
function covers(row, start, end) {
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

export function schedule(all, user, now = Date.now()) {
  const filter = {professional:'e.professional_id=?', family:'r.family_id=?', admin:'1=1'}[user.role];
  const ids = user.role === 'admin' ? [] : [user.id];
  const select = `SELECT v.*,r.id AS request_id,r.category,r.locality,p.name AS professional_name
    ${join} JOIN users p ON p.id=e.professional_id WHERE ${filter} AND `;
  return [
    ...all(select + `(v.status='confirmed' OR (v.status='offered' AND v.starts_at>?)) ORDER BY v.starts_at`, ...ids, now),
    ...all(select + `v.status IN ('completed','cancelled','moved') ORDER BY v.id DESC LIMIT 10`, ...ids)
  ];
}

// Close future offers when eligibility changes. Account deletion also ends bookings.
export function closeVisits(deps, user, deleting = false) {
  const professional = user.role === 'professional';
  const now = Date.now();
  const rows = deps.all(`SELECT v.id,v.status,r.family_id,e.professional_id ${join}
    WHERE ${professional ? 'e.professional_id' : 'r.family_id'}=?
    AND ((v.status='offered' AND v.starts_at>?) OR (v.status='confirmed' AND ? AND v.ends_at>?))`,
    user.id, now, Number(deleting), now);
  const notices = notifier(deps);
  for (const item of rows) {
    deps.run("UPDATE visits SET status='cancelled' WHERE id=?", item.id);
    notices.notify(professional ? item.family_id : item.professional_id,
      item.status === 'confirmed' ? 'visit_cancelled' : 'visit_withdrawn', item.id);
  }
}

export function visitRoutes(deps) {
  const {db, get, run, transaction, audit, now = Date.now} = deps;
  const notices = notifier(deps);
  function eligible(id, start, end) {
    const request = get(`SELECT r.*,e.professional_id FROM enquiries e JOIN requirements r ON r.id=e.requirement_id
      JOIN users f ON f.id=r.family_id JOIN users p ON p.id=e.professional_id
      WHERE e.id=? AND e.status='connected' AND r.status='connected' AND f.deleted_at IS NULL AND p.deleted_at IS NULL`, id);
    if (!request) fail(404, 'Connected introduction unavailable.');
    const profile = withAreas(db, [get('SELECT * FROM professionals WHERE user_id=?',request.professional_id)])[0];
    if (!profile.approved || !profile.visible || profile.category !== request.category || !profileMatches(profile, request))
      fail(409, 'An active reviewed profile matching this request is required.');
    if (!covers(profile,start,end) || !covers(request,start,end))
      fail(409,'Choose a time fully within both weekly schedules.');
    return request;
  }

  return {
    'POST /api/visits/offer': ({body,user}) => {
      requireRole(user,'professional');
      const enquiry = idOf(body,'enquiry');
      const duration = visitDuration(body);
      const local = body.start;
      if (!duration || typeof local !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(local))
        fail(400, 'Choose a visit time and duration.');
      const start = Date.parse(local + ':00+05:30');
      const end = start + duration * 60000;
      if (!Number.isFinite(start) || new Date(start + 330 * 60000).toISOString().slice(0,16) !== local)
        fail(400, 'Choose a valid date and time.');
      transaction(() => {
        if (!get('SELECT 1 FROM enquiries WHERE id=? AND professional_id=?', enquiry, user.id)) fail(404, 'Introduction unavailable.');
        if (start <= now()) fail(400, 'Choose a future time in India.');
        const request = eligible(enquiry,start,end);
        if (get("SELECT count(*) AS n FROM visits WHERE enquiry_id=? AND status='offered' AND starts_at>?",enquiry,now()).n >= 5)
          fail(409,'Withdraw a time before offering more than five alternatives.');
        if (request.duration_minutes && request.duration_minutes !== duration) fail(400, 'Use the requested visit length.');
        if (get(`SELECT 1 ${join} WHERE e.professional_id=? AND v.status IN ('offered','confirmed')
          AND v.starts_at<? AND v.ends_at>?`, user.id,end,start)) fail(409,'This overlaps another offer or visit.');
        const result = run("INSERT INTO visits(enquiry_id,starts_at,ends_at,status) VALUES (?,?,?,'offered')", enquiry,start,end);
        const id = Number(result.lastInsertRowid);
        audit(user.id,'visit_offered',id);
        notices.notify(request.family_id,'visit_offered',id);
      });
    },
    'POST /api/visits/confirm': ({body,user}) => {
      requireRole(user,'family');
      const id = idOf(body);
      const replace = body.replace === undefined ? null : idOf(body,'replace');
      transaction(() => {
        const slot = get(`SELECT v.*,e.professional_id ${join} WHERE v.id=? AND r.family_id=?`, id,user.id);
        if (!slot) fail(404,'Visit unavailable.');
        const time = now();
        if (slot.status !== 'offered' || slot.starts_at <= time) conflict();
        eligible(slot.enquiry_id,slot.starts_at,slot.ends_at);
        // A stale confirmation must never silently move an existing appointment.
        const current = get("SELECT id,starts_at FROM visits WHERE enquiry_id=? AND status='confirmed' AND ends_at>?", slot.enquiry_id,time);
        if ((current?.id ?? null) !== replace || current?.starts_at <= time) conflict();
        if (get(`SELECT 1 ${join} WHERE v.status='confirmed' AND v.id<>? AND (r.family_id=? OR e.professional_id=?)
          AND v.starts_at<? AND v.ends_at>?`, replace ?? 0,user.id,slot.professional_id,slot.ends_at,slot.starts_at))
          fail(409,'Another visit is already scheduled at this time.');
        if (replace) run("UPDATE visits SET status='moved' WHERE id=?",replace);
        run("UPDATE visits SET status='confirmed' WHERE id=?",id);
        const event = replace ? 'visit_moved' : 'visit_confirmed';
        audit(user.id,event,id);
        notices.notify(slot.professional_id,event,id);
      });
    },
    'POST /api/visits/cancel': ({body,user}) => {
      if (user?.role !== 'family') requireRole(user,'professional');
      const id = idOf(body);
      transaction(() => {
        const item = get(`SELECT v.*,e.professional_id,r.family_id ${join} WHERE v.id=? AND (r.family_id=? OR e.professional_id=?)`,id,user.id,user.id);
        if (!item) fail(404,'Visit unavailable.');
        if (!['offered','confirmed'].includes(item.status) || item.status !== body.status || item.starts_at <= now()) conflict();
        run("UPDATE visits SET status='cancelled' WHERE id=?",id);
        const event = item.status === 'offered' ? (user.role === 'family' ? 'visit_declined' : 'visit_withdrawn') : 'visit_cancelled';
        audit(user.id,event,id);
        notices.notify(user.role === 'family' ? item.professional_id : item.family_id,event,id);
      });
    },
    'POST /api/visits/complete': ({body,user}) => {
      requireRole(user,'professional');
      const id = idOf(body);
      transaction(() => {
        const item = get(`SELECT v.*,r.family_id ${join} WHERE v.id=? AND e.professional_id=?`,id,user.id);
        if (!item) fail(404,'Visit unavailable.');
        if (item.status !== 'confirmed' || item.ends_at > now()) fail(409,'Only a finished visit can be marked complete.');
        run("UPDATE visits SET status='completed' WHERE id=?",id);
        audit(user.id,'visit_completed',id);
        notices.notify(item.family_id,'visit_completed',id);
      });
    }
  };
}
