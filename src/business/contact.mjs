// Messages from the Help page, for people who aren't signed in. There is no account to answer in,
// so the team replies to the email or number they leave.
import { requireRole } from '../auth.mjs';
import { fail, limitContact } from '../http.mjs';
import { notifier } from '../notifications.mjs';
import { field, phoneNumber, recordId, validEmail } from '../validation.mjs';

const pageSize = 30;
const quiet = 15 * 60_000; // Several messages close together tell the team once.
export const mostWaiting = 500; // Stops a flood from filling the disk.

export function contactRoutes(deps) {
  const { get, all, run, transaction, audit, now = Date.now } = deps;
  const notices = notifier(deps);
  return {
    'POST /api/contact/send': ({ req, body }) => {
      limitContact(req);
      const name = field(body, 'name', 80);
      const given = field(body, 'contact', 254);
      if (given.includes('@') && !validEmail(given)) fail(400, 'Enter a valid email.');
      const contact = given.includes('@') ? given : phoneNumber(given, { required:true });
      const message = field(body, 'message', 2000);
      transaction(() => {
        const { waiting, newest } = get('SELECT count(*) AS waiting,max(created_at) AS newest FROM contact_messages WHERE handled_at IS NULL');
        if (waiting >= mostWaiting) fail(503, 'We can’t take new messages right now. Please try again tomorrow.');
        const id = Number(run('INSERT INTO contact_messages(name,contact,message,created_at) VALUES (?,?,?,?)', name, contact, message, now()).lastInsertRowid);
        if (!newest || now() - newest > quiet) notices.admins('contact_received', id);
      });
    },
    'POST /api/admin/contact': ({ body, user }) => {
      requireRole(user, 'admin');
      const filter = body.filter ?? 'open';
      const where = { open:'c.handled_at IS NULL', all:'1=1' }[filter];
      if (!where) fail(400, 'Choose a valid filter.');
      const before = body.before === undefined ? Number.MAX_SAFE_INTEGER : recordId(body, 'before');
      const rows = all(`SELECT c.id,c.name,c.contact,c.message,c.created_at,c.handled_at,h.name AS handled_by FROM contact_messages c
        LEFT JOIN users h ON h.id=c.handled_by WHERE ${where} AND c.id<? ORDER BY c.id DESC LIMIT ?`, before, pageSize + 1);
      const items = rows.slice(0, pageSize);
      return { items, filter, nextBefore:rows.length > pageSize ? items.at(-1).id : null };
    },
    'POST /api/admin/contact/done': ({ body, user }) => {
      requireRole(user, 'admin');
      const id = recordId(body);
      transaction(() => {
        if (!run('UPDATE contact_messages SET handled_at=?,handled_by=? WHERE id=? AND handled_at IS NULL', now(), user.id, id).changes) fail(409, 'This has already been dealt with.');
        audit(user.id, 'contact_handled', id);
      });
    },
    // For spam, and for people who ask us to remove what they wrote.
    'POST /api/admin/contact/delete': ({ body, user }) => {
      requireRole(user, 'admin');
      const id = recordId(body);
      transaction(() => {
        if (!run('DELETE FROM contact_messages WHERE id=?', id).changes) fail(404, 'This message was already deleted.');
        audit(user.id, 'contact_deleted', id);
      });
    }
  };
}
