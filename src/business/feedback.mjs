// "How is it going?", asked after the first finished visit and then about once a month. Only the team reads the
// answers: they are not reviews, and the professional never sees them.
import { requireRole } from '../auth.mjs';
import { fail } from '../http.mjs';
import { notifier } from '../notifications.mjs';
import { field, recordId } from '../validation.mjs';

const day = 86_400_000;
export const askEvery = 30;
export const scores = ['good', 'mixed', 'bad'];
const pageSize = 30;

// Pairs with a visit finished in the last month and no answer since then.
export const feedbackDue = (all, family, now = Date.now()) => all(`SELECT e.id AS enquiry,r.category,p.name AS professional_name FROM requirements r JOIN enquiries e ON e.requirement_id=r.id JOIN users p ON p.id=e.professional_id
  WHERE r.family_id=? AND e.status='connected' AND p.deleted_at IS NULL AND EXISTS (SELECT 1 FROM visits v WHERE v.enquiry_id=e.id AND v.status='completed' AND v.ends_at>?)
  AND NOT EXISTS (SELECT 1 FROM feedback f WHERE f.enquiry_id=e.id AND f.created_at>?) ORDER BY e.id`, family, now - askEvery * day, now - askEvery * day);

export function feedbackRoutes(deps) {
  const { get, all, run, transaction, audit, now = Date.now } = deps;
  const notices = notifier(deps);
  return {
    'POST /api/feedback/give': ({ body, user }) => {
      requireRole(user, 'family');
      const enquiry = recordId(body, 'enquiry');
      if (!scores.includes(body.score)) fail(400, 'Choose how it is going.');
      const comment = field(body, 'comment', 1000, true);
      transaction(() => {
        if (!feedbackDue(all, user.id, now()).some(item => item.enquiry === enquiry)) fail(409, 'You have already told us. Write to us in Support if something has changed.');
        const id = Number(run('INSERT INTO feedback(enquiry_id,score,comment,created_at) VALUES (?,?,?,?)', enquiry, body.score, comment, now()).lastInsertRowid);
        audit(user.id, 'feedback_given', id);
        if (body.score !== 'good') notices.admins('feedback_unhappy', id);
      });
    },
    // Families who need a call come first and stay until someone marks them done.
    'POST /api/admin/feedback': ({ body, user }) => {
      requireRole(user, 'admin');
      const filter = body.filter ?? 'open';
      const where = { open:"f.score<>'good' AND f.handled_at IS NULL", all:'1=1' }[filter];
      if (!where) fail(400, 'Choose a valid filter.');
      const before = body.before === undefined ? Number.MAX_SAFE_INTEGER : recordId(body, 'before');
      const rows = all(`SELECT f.id,f.score,f.comment,f.created_at,f.handled_at,f.outcome,h.name AS handled_by,r.id AS request_id,r.category,u.name AS family_name,u.phone AS family_phone,p.name AS professional_name
        FROM feedback f JOIN enquiries e ON e.id=f.enquiry_id JOIN requirements r ON r.id=e.requirement_id JOIN users u ON u.id=r.family_id JOIN users p ON p.id=e.professional_id LEFT JOIN users h ON h.id=f.handled_by
        WHERE ${where} AND f.id<? ORDER BY f.id DESC LIMIT ?`, before, pageSize + 1);
      const items = rows.slice(0, pageSize);
      const counts = get(`SELECT count(*) AS total,coalesce(sum(score='good'),0) AS good,coalesce(sum(score='mixed'),0) AS mixed,coalesce(sum(score='bad'),0) AS bad FROM feedback WHERE created_at>?`, now() - 90 * day);
      return { items, filter, counts:{ ...counts }, nextBefore:rows.length > pageSize ? items.at(-1).id : null };
    },
    'POST /api/admin/feedback/done': ({ body, user }) => {
      requireRole(user, 'admin');
      const id = recordId(body);
      const outcome = field(body, 'outcome', 600);
      transaction(() => {
        if (!run('UPDATE feedback SET handled_at=?,handled_by=?,outcome=? WHERE id=? AND handled_at IS NULL', now(), user.id, outcome, id).changes) fail(409, 'This has already been dealt with.');
        audit(user.id, 'feedback_handled', id);
      });
    }
  };
}
