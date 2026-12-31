// Regular visits: the same days and time every week. The professional or our team suggests them and the family
// accepts once. Visits are then booked four weeks ahead and topped up every hour, until someone sets a last day.
// Each one is an ordinary visit, so it can be moved, cancelled or replaced without touching the others.
import { indiaDate } from '../public/agreement-terms.js';
import { weekdays, maskFrom, namesFrom } from '../public/areas.js';
import { requireRole } from './auth.mjs';
import { fail } from './http.mjs';
import { notifier } from './notifications.mjs';
import { dateOf, recordId, visitDuration } from './validation.mjs';
import { clashSql, connectedPair, covers } from './routes/visits.mjs';
import { withdrawRelief } from './relief.mjs';

const india = 330 * 60_000;
const day = 86_400_000;
export const horizonDays = 28;
const furthestStart = 60;
const addDays = (date, count) => new Date(Date.parse(date + 'T00:00:00Z') + count * day).toISOString().slice(0, 10);
const startOf = (date, minute) => Date.parse(date + 'T00:00:00Z') - india + minute * 60_000;
const later = (a, b) => a > b ? a : b;

// The dates from one day to another that fall on the chosen days.
export function datesOf({ days }, from, to) {
  const dates = [];
  for (let date = from; date <= to; date = addDays(date, 1)) {
    if (days & (1 << (new Date(date + 'T00:00:00Z').getUTCDay() + 6) % 7)) dates.push(date);
  }
  return dates;
}
// Whether two weekly patterns ever overlap, including across midnight and from Sunday into Monday.
const week = 7 * 1440;
const slots = ({ days, start_minute:start, duration_minutes:length }) => weekdays.flatMap((_, index) => days & (1 << index) ? [[index * 1440 + start, index * 1440 + start + length]] : []);
export const clash = (a, b) => slots(a).some(([from, to]) => slots(b).some(([start, end]) => [-week, 0, week].some(shift => from < end + shift && to > start + shift)));

const from = `FROM routines t JOIN enquiries e ON e.id=t.enquiry_id JOIN requirements r ON r.id=e.requirement_id JOIN users p ON p.id=e.professional_id`;
const columns = `t.*,e.requirement_id AS request_id,e.professional_id,r.family_id,r.category,r.locality,p.name AS professional_name,
  (SELECT a.notice_days FROM agreements a WHERE a.enquiry_id=coalesce(e.relief_for,t.enquiry_id) AND a.status='active') AS notice_days,
  EXISTS (SELECT 1 FROM agreements a WHERE a.enquiry_id=coalesce(e.relief_for,t.enquiry_id) AND a.status='active') AS agreement`;

// Books the next four weeks of one timetable. Dates that are taken, or in time off, are left out.
function fill(deps, routine, now) {
  const { get, run } = deps;
  const today = indiaDate(now);
  const until = [addDays(today, horizonDays), routine.ends_on ?? '9999'].sort()[0];
  let pair;
  // Not while the professional is being checked again. It carries on once they are approved.
  try { pair = connectedPair(deps, routine.enquiry_id); }
  catch (error) { if (error.status) return 0; throw error; }
  const first = later(later(routine.starts_on, today), routine.filled_until ? addDays(routine.filled_until, 1) : today);
  if (first > until) return 0;
  let booked = 0;
  for (const date of datesOf(routine, first, until)) {
    const start = startOf(date, routine.start_minute);
    const end = start + routine.duration_minutes * 60_000;
    if (start <= now || !covers(pair.profile, start, end) || !covers(pair.request, start, end)) continue;
    if (get('SELECT 1 FROM professional_time_off WHERE professional_id=? AND withdrawn_at IS NULL AND starts_at<? AND ends_at>?', pair.request.professional_id, end, start)) continue;
    if (get(clashSql, pair.request.professional_id, pair.request.family_id, pair.request.category, end, start)) continue;
    run("INSERT INTO visits(enquiry_id,starts_at,ends_at,status,routine_id) VALUES (?,?,?,'confirmed',?)", routine.enquiry_id, start, end, routine.id);
    booked++;
  }
  run('UPDATE routines SET filled_until=? WHERE id=?', until, routine.id);
  return booked;
}
// The last day of the package these visits belong to, if there is one. Someone who shares the visits follows the first person's.
const packageEnd = ({ get }, enquiry) => get(`SELECT a.ends_on FROM enquiries e JOIN agreements a ON a.enquiry_id=coalesce(e.relief_for,e.id)
  WHERE e.id=? AND a.status='active' AND a.months IS NOT NULL AND a.ends_on IS NOT NULL`, enquiry)?.ends_on ?? null;
const beyondPackage = 'The package ends before these visits would start. Agree what comes next first.';
// Regular visits never go on after the package that pays for them.
export function limitRoutines(deps, enquiry, ends_on, now = Date.now()) {
  for (const routine of deps.all(`SELECT t.* FROM routines t JOIN enquiries e ON e.id=t.enquiry_id WHERE coalesce(e.relief_for,e.id)=? AND t.status='active' AND (t.ends_on IS NULL OR t.ends_on>?)`, enquiry, ends_on))
    setLastDay(deps, routine, ends_on, now);
}

export function fillRoutines(deps, now = Date.now()) {
  let booked = 0;
  for (const { id } of deps.all("SELECT id FROM routines WHERE status='active'")) deps.transaction(() => {
    const routine = deps.get("SELECT * FROM routines WHERE id=? AND status='active'", id);
    if (!routine) return;
    if (routine.ends_on && routine.ends_on < indiaDate(now)) deps.run("UPDATE routines SET status='ended' WHERE id=?", id);
    else booked += fill(deps, routine, now);
  });
  return booked;
}

// What people see: suggested and current timetables, and the days in the next four weeks that have no visit.
function shown(all, rows, now) {
  const today = indiaDate(now);
  return rows.map(({ days, filled_until, created_by, professional_id, family_id, ...item }) => {
    const booked = new Set(all("SELECT starts_at FROM visits WHERE routine_id=? AND status<>'cancelled' AND starts_at>=?", item.id, startOf(today, 0)).map(visit => indiaDate(visit.starts_at)));
    const first = datesOf({ days }, later(item.starts_on, today), addDays(later(item.starts_on, today), 6))[0];
    const missing = item.status === 'active' && filled_until ? datesOf({ days }, later(item.starts_on, today), filled_until).filter(date => !booked.has(date) && startOf(date, item.start_minute) > now) : [];
    return { ...item, days:namesFrom(days, weekdays), first_date:first, missing };
  });
}
export function routineList(all, user, now = Date.now()) {
  const mine = user.role === 'family' ? 'r.family_id=?' : 'e.professional_id=?';
  return shown(all, all(`SELECT ${columns} ${from} WHERE t.status IN ('offered','active') AND ${mine} ORDER BY t.status='offered' DESC,t.id`, user.id), now);
}
export const routinesOf = (all, enquiries, now = Date.now()) => enquiries.length ? shown(all, all(`SELECT ${columns} ${from}
  WHERE t.status IN ('offered','active') AND t.enquiry_id IN (${enquiries.map(() => '?').join(',')}) ORDER BY t.id`, ...enquiries), now) : [];

// Cancels what is booked from a date onwards. The change of timetable is what people are told, and what is recorded.
const clear = ({ run }, id, date, now) => run("UPDATE visits SET status='cancelled' WHERE routine_id=? AND status='confirmed' AND starts_at>? AND starts_at>=?", id, now, startOf(date, 0));
// A later last day books the days in between again.
function setLastDay(deps, routine, ends_on, now) {
  clear(deps, routine.id, addDays(ends_on, 1), now);
  deps.run('UPDATE routines SET ends_on=?,filled_until=min(coalesce(filled_until,?),?) WHERE id=?', ends_on, ends_on, ends_on, routine.id);
  fill(deps, { ...routine, ends_on, filled_until:[routine.filled_until ?? ends_on, ends_on].sort()[0] }, now);
}
// Visits that were handed to someone else belong to a new introduction, so ending this one has to follow them there, also
// when the stand-in was replaced as well. routine: only days from regular visits. Returns who has to be told.
function cancelReplacements(deps, enquiry, from, now, routine = false) {
  const handed = deps.all(`WITH RECURSIVE handed(id) AS (
      SELECT x.new_visit_id FROM visit_replacements x JOIN visits o ON o.id=x.visit_id WHERE o.enquiry_id=? AND x.status='completed' ${routine ? 'AND o.routine_id IS NOT NULL' : ''}
      UNION SELECT x.new_visit_id FROM handed h JOIN visit_replacements x ON x.visit_id=h.id AND x.status='completed')
    SELECT v.id,e.professional_id FROM handed h JOIN visits v ON v.id=h.id JOIN enquiries e ON e.id=v.enquiry_id WHERE v.status='confirmed' AND v.starts_at>? AND v.starts_at>=?`, enquiry, now, from);
  for (const visit of handed) deps.run("UPDATE visits SET status='cancelled' WHERE id=?", visit.id);
  // Someone may still be deciding whether to stand in for a visit that is now cancelled.
  const asked = deps.all(`SELECT x.id,x.professional_id FROM visit_replacements x JOIN visits v ON v.id=x.visit_id WHERE x.status IN ('requested','proposed','accepted') AND v.status='cancelled'
    AND (v.enquiry_id=? OR v.id IN (${handed.map(() => '?').join(',')}))`, enquiry, ...handed.map(visit => visit.id));
  for (const item of asked) deps.run("UPDATE visit_replacements SET status='withdrawn' WHERE id=?", item.id);
  return { cancelled:handed, withdrawn:asked.filter(item => item.professional_id) };
}
function tellStandIns(deps, { cancelled, withdrawn }) {
  const notices = notifier(deps);
  const told = new Set();
  for (const visit of cancelled) if (!told.has(visit.professional_id)) { told.add(visit.professional_id); notices.notify(visit.professional_id, 'visit_cancelled', visit.id); }
  for (const item of withdrawn) notices.notify(item.professional_id, 'replacement_withdrawn', item.id);
}
// People who share the visits work under the main professional's agreement, so their visits stop with it.
export function stopSharing(deps, enquiry, ends_on, now = Date.now(), stop = stopRoutines) {
  for (const { id, status, professional_id } of deps.all('SELECT id,status,professional_id FROM enquiries WHERE relief_for=?', enquiry)) {
    if (withdrawRelief(deps, id) || status !== 'connected') continue;
    const routine = deps.get("SELECT id FROM routines WHERE enquiry_id=? AND status IN ('offered','active') AND (ends_on IS NULL OR ends_on>?) ORDER BY status LIMIT 1", id, ends_on);
    const visit = stop === stopEverything && deps.get("SELECT id FROM visits WHERE enquiry_id=? AND status IN ('offered','confirmed') AND starts_at>? ORDER BY starts_at LIMIT 1", id, now);
    stop(deps, id, stop === stopEverything ? now : ends_on, now);
    if (visit) notifier(deps).notify(professional_id, 'visit_cancelled', visit.id);
    else if (routine) notifier(deps).notify(professional_id, 'routine_ending', routine.id);
  }
}
// When an agreement ends, so nobody keeps being booked for work that has stopped being paid for.
export function stopRoutines(deps, enquiry, ends_on, now = Date.now()) {
  deps.run("UPDATE routines SET status='withdrawn' WHERE enquiry_id=? AND status='offered'", enquiry);
  for (const routine of deps.all("SELECT * FROM routines WHERE enquiry_id=? AND status='active' AND (ends_on IS NULL OR ends_on>?)", enquiry, ends_on)) setLastDay(deps, routine, ends_on, now);
  tellStandIns(deps, cancelReplacements(deps, enquiry, startOf(addDays(ends_on, 1), 0), now, true));
  stopSharing(deps, enquiry, ends_on, now);
}

// When an agreement is cancelled before its first day: nothing between this pair is left booked or on offer.
export function stopEverything(deps, enquiry, now = Date.now()) {
  deps.run("UPDATE routines SET status='withdrawn' WHERE enquiry_id=? AND status='offered'", enquiry);
  deps.run("UPDATE routines SET status='ended',ends_on=? WHERE enquiry_id=? AND status='active'", indiaDate(now), enquiry);
  deps.run("UPDATE visits SET status='cancelled' WHERE enquiry_id=? AND status IN ('offered','confirmed') AND starts_at>?", enquiry, now);
  tellStandIns(deps, cancelReplacements(deps, enquiry, now, now));
  stopSharing(deps, enquiry, indiaDate(now), now, stopEverything);
}

export function routineRoutes(deps) {
  const { get, all, run, transaction, audit, now = Date.now } = deps;
  const notices = notifier(deps);
  const find = (body, user, statuses) => {
    const routine = get(`SELECT ${columns} ${from} WHERE t.id=?`, recordId(body));
    if (!routine || (user.role !== 'admin' && routine[user.role + '_id'] !== user.id)) fail(404, 'These regular visits are no longer there.');
    if (!statuses.includes(routine.status)) fail(409, 'These regular visits have changed. Refresh your dashboard.');
    return routine;
  };
  // The pattern has to suit both weeks, and leave room for everything else that repeats.
  function check(pair, pattern, except) {
    for (const date of datesOf(pattern, pattern.starts_on, addDays(pattern.starts_on, 6))) {
      const start = startOf(date, pattern.start_minute);
      const end = start + pattern.duration_minutes * 60_000;
      if (!covers(pair.profile, start, end) || !covers(pair.request, start, end)) fail(409, 'Choose days and a time that suit both weeks.');
    }
    const others = all(`SELECT t.*,e.professional_id,r.family_id,r.category ${from} WHERE t.status IN ('offered','active') AND t.id<>? AND (e.professional_id=? OR (r.family_id=? AND r.category=?))`,
      except.id ?? 0, pair.request.professional_id, pair.request.family_id, pair.request.category);
    for (const other of others) {
      if (other.id === except.replaces || (other.ends_on && other.ends_on < pattern.starts_on) || !clash(pattern, other)) continue;
      fail(409, other.professional_id === pair.request.professional_id ? 'These days and time overlap other regular visits.' : 'The family already has regular visits for this service at that time.');
    }
  }

  return {
    'POST /api/routines/offer': ({ body, user }) => {
      if (user?.role !== 'professional') requireRole(user, 'admin');
      const enquiry = recordId(body, 'enquiry');
      const days = maskFrom(body.days, weekdays);
      if (!days) fail(400, 'Choose at least one day.');
      const clock = typeof body.time === 'string' && body.time.match(/^([01]\d|2[0-3]):([0-5]\d)$/);
      if (!clock) fail(400, 'Choose a time.');
      const duration_minutes = visitDuration(body);
      if (!duration_minutes) fail(400, 'Choose a visit time and duration.');
      const starts_on = dateOf(body, 'starts_on', 'First day');
      const today = indiaDate(now());
      if (starts_on < today || starts_on > addDays(today, furthestStart)) fail(400, 'Choose a first day in the next two months.');
      if (user.role === 'admin' && body.agreed !== true) fail(400, 'Agree these days with the professional first.');
      const pattern = { days, start_minute:Number(clock[1]) * 60 + Number(clock[2]), duration_minutes, starts_on };
      transaction(() => {
        if (user.role === 'professional' && !get('SELECT 1 FROM enquiries WHERE id=? AND professional_id=?', enquiry, user.id)) fail(404, 'Introduction unavailable.');
        const pair = connectedPair(deps, enquiry);
        const last = packageEnd(deps, enquiry);
        if (last && starts_on > last) fail(409, beyondPackage);
        if (pair.request.duration_minutes && pair.request.duration_minutes !== duration_minutes) fail(400, 'Use the requested visit length.');
        const replaces = body.replaces === undefined || body.replaces === '' ? null : recordId(body, 'replaces');
        if (replaces && !get("SELECT 1 FROM routines WHERE id=? AND enquiry_id=? AND status='active'", replaces, enquiry)) fail(409, 'These regular visits have changed. Refresh your dashboard.');
        if (get("SELECT count(*) AS n FROM routines WHERE enquiry_id=? AND status='offered'", enquiry).n >= 3) fail(409, 'Withdraw one of your suggestions first.');
        check(pair, pattern, { replaces });
        const id = Number(run(`INSERT INTO routines(enquiry_id,days,start_minute,duration_minutes,starts_on,status,replaces,created_by,created_at) VALUES (?,?,?,?,?,'offered',?,?,?)`,
          enquiry, days, pattern.start_minute, duration_minutes, starts_on, replaces, user.id, now()).lastInsertRowid);
        audit(user.id, 'routine_offered', id);
        notices.notify(pair.request.family_id, 'routine_offered', id);
        if (user.role === 'admin') notices.notify(pair.request.professional_id, 'routine_offered_for_you', id);
      });
    },

    'POST /api/routines/answer': ({ body, user }) => {
      requireRole(user, 'family');
      if (!['accept', 'decline'].includes(body.answer)) fail(400, 'Choose accept or decline.');
      return transaction(() => {
        const routine = find(body, user, ['offered']);
        if (body.answer === 'decline') {
          run("UPDATE routines SET status='declined' WHERE id=?", routine.id);
          audit(user.id, 'routine_declined', routine.id);
          notices.notify(routine.professional_id, 'routine_declined', routine.id);
          return;
        }
        const pair = connectedPair(deps, routine.enquiry_id);
        // An old suggestion starts from today.
        const starts_on = later(routine.starts_on, indiaDate(now()));
        check(pair, { ...routine, starts_on }, routine);
        const until = packageEnd(deps, routine.enquiry_id);
        if (until && starts_on > until) fail(409, beyondPackage);
        if (routine.replaces) {
          const last = addDays(starts_on, -1);
          clear(deps, routine.replaces, starts_on, now());
          run("UPDATE routines SET ends_on=?,status=CASE WHEN ?<? THEN 'ended' ELSE status END,filled_until=min(coalesce(filled_until,?),?) WHERE id=? AND status='active'", last, last, indiaDate(now()), last, last, routine.replaces);
        }
        run("UPDATE routines SET status='active',starts_on=?,ends_on=?,accepted_at=? WHERE id=?", starts_on, until, now(), routine.id);
        const booked = fill(deps, { ...routine, starts_on, ends_on:until }, now());
        audit(user.id, 'routine_accepted', routine.id);
        notices.notify(routine.professional_id, 'routine_accepted', routine.id);
        return { ok:true, booked };
      });
    },

    'POST /api/routines/withdraw': ({ body, user }) => {
      if (user?.role !== 'professional') requireRole(user, 'admin');
      transaction(() => {
        const routine = find(body, user, ['offered']);
        run("UPDATE routines SET status='withdrawn' WHERE id=?", routine.id);
        audit(user.id, 'routine_withdrawn', routine.id);
        notices.notify(routine.family_id, 'visit_withdrawn', routine.id);
      });
    },

    // Either side, or the team. The last day can be moved until it has passed.
    'POST /api/routines/end': ({ body, user }) => {
      if (!user) fail(401, 'Sign in to continue.');
      const ends_on = dateOf(body, 'ends_on', 'Last day');
      const today = indiaDate(now());
      if (ends_on < today) fail(400, 'Choose today or a later day.');
      transaction(() => {
        const routine = find(body, user, ['active']);
        const package_end = packageEnd(deps, routine.enquiry_id);
        if (package_end && ends_on > package_end) fail(409, 'The package ends before that. Choose an earlier day.');
        if (routine.ends_on === ends_on) return;
        setLastDay(deps, routine, ends_on, now());
        audit(user.id, 'routine_ended', routine.id);
        for (const side of ['family_id', 'professional_id']) if (routine[side] !== user.id) notices.notify(routine[side], 'routine_ending', routine.id);
        // The price in an agreement carries on until the team ends it.
        if (routine.agreement && user.role !== 'admin') notices.admins('visits_ending', routine.id);
      });
    }
  };
}
