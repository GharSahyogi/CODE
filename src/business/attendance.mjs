// Corrects what a visit's record says after a dispute. The record before and after, the reason and who
// changed it are all kept.
import { requireRole } from '../auth.mjs';
import { fail } from '../http.mjs';
import { notifier } from '../notifications.mjs';
import { indiaTime } from '../time-off.mjs';
import { field, integer } from '../validation.mjs';

const fields = ['status', 'checked_in_at', 'completed_at', 'family_confirmed_at'];
const pick = visit => Object.fromEntries(fields.map(name => [name, visit[name]]));

export function attendanceRoutes(deps) {
  const { get, all, run, transaction, audit, now = Date.now } = deps;
  const notices = notifier(deps);
  const find = id => get(`SELECT v.*,r.family_id,r.category,e.professional_id,f.name AS family_name,p.name AS professional_name FROM visits v JOIN enquiries e ON e.id=v.enquiry_id
    JOIN requirements r ON r.id=e.requirement_id JOIN users f ON f.id=r.family_id JOIN users p ON p.id=e.professional_id WHERE v.id=?`, id) ?? fail(404, 'No visit has that number.');
  return {
    'POST /api/admin/attendance': ({ body, user }) => {
      requireRole(user, 'admin');
      if (body.visit === undefined || body.visit === '') return { visit:null };
      const visit = find(integer(body, 'visit', Number.MAX_SAFE_INTEGER));
      return { visit, corrections:all(`SELECT c.before,c.after,c.reason,c.created_at,u.name AS corrected_by FROM attendance_corrections c JOIN users u ON u.id=c.corrected_by WHERE c.visit_id=? ORDER BY c.id DESC`, visit.id)
        .map(item => ({ ...item, before:JSON.parse(item.before), after:JSON.parse(item.after) })) };
    },

    'POST /api/admin/attendance/correct': ({ body, user }) => {
      requireRole(user, 'admin');
      const reason = field(body, 'reason', 400);
      if (!['happened', 'missed'].includes(body.outcome)) fail(400, 'Choose whether the visit happened.');
      transaction(() => {
        const visit = find(integer(body, 'visit', Number.MAX_SAFE_INTEGER));
        if (!['confirmed', 'completed', 'cancelled'].includes(visit.status)) fail(409, 'Only a visit that was booked can be corrected.');
        if (visit.starts_at > now()) fail(409, 'This visit hasn’t started yet.');
        let after = { status:'cancelled', checked_in_at:null, completed_at:null, family_confirmed_at:null };
        if (body.outcome === 'happened') {
          const started = indiaTime(body.started);
          const finished = indiaTime(body.finished);
          if (finished <= started || finished - started > 86_400_000) fail(400, 'The finish must be after the start, within a day.');
          if (finished > now()) fail(400, 'The finish cannot be in the future.');
          if (Math.abs(started - visit.starts_at) > 86_400_000) fail(400, 'The start must be within a day of the booked time.');
          after = { status:'completed', checked_in_at:started, completed_at:finished, family_confirmed_at:visit.family_confirmed_at };
        }
        run('UPDATE visits SET status=?,checked_in_at=?,completed_at=?,family_confirmed_at=? WHERE id=?', ...fields.map(name => after[name]), visit.id);
        run('INSERT INTO attendance_corrections(visit_id,before,after,reason,corrected_by,created_at) VALUES (?,?,?,?,?,?)', visit.id, JSON.stringify(pick(visit)), JSON.stringify(after), reason, user.id, now());
        audit(user.id, 'attendance_corrected', visit.id);
        for (const person of [visit.family_id, visit.professional_id]) notices.notify(person, 'attendance_corrected', visit.id);
      });
    }
  };
}
