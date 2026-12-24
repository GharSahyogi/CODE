// Safety concerns: private to the person who reported them and the team, with an owner and a history.
// Nothing here tells the other family or professional that a report was made.
import { requireRole } from '../auth.mjs';
import { fail } from '../http.mjs';
import { notifier } from '../notifications.mjs';
import { field, integer } from '../validation.mjs';

export const concerns = ['behaviour', 'injury', 'child', 'property', 'other'];
const states = ['open', 'looking', 'closed'];

export const ownConcerns = (all, id) => all(`SELECT i.id,i.kind,i.urgency,i.status,i.visit_id,i.created_at FROM incidents i WHERE i.reporter_id=? ORDER BY i.id DESC LIMIT 20`, id)
  .map(item => ({ ...item, notes:all(`SELECT n.note,n.created_at,u.role AS author_role FROM incident_notes n JOIN users u ON u.id=n.author_id WHERE n.incident_id=? AND n.shared=1 ORDER BY n.id`, item.id) }));

export function safetyRoutes(deps) {
  const { get, all, run, transaction, audit, delivery, report = () => {}, now = Date.now, alertEmail = process.env.ALERT_EMAIL?.trim(), origin = process.env.PUBLIC_ORIGIN || 'https://gharsahyogi.in' } = deps;
  const notices = notifier(deps);
  const idOf = (body, name = 'id') => integer(body, name, Number.MAX_SAFE_INTEGER);
  const addNote = (id, user, note, shared) => run('INSERT INTO incident_notes(incident_id,author_id,note,shared,created_at) VALUES (?,?,?,?,?)', id, user.id, note, shared ? 1 : 0, now());
  // Straight to the team's alert address, without what was reported.
  async function alertTeam(id) {
    if (!alertEmail) return;
    try {
      await delivery.sendNotice({ to:alertEmail, subject:`Urgent safety concern #${id}`,
        text:`Someone reported an urgent safety concern. Open Safety in the dashboard now:\n\n${new URL('/#dashboard', origin).href}` });
    } catch (error) { void report(error, 'urgent safety email'); }
  }
  function open(id, version) {
    const item = get('SELECT * FROM incidents WHERE id=?', id);
    if (!item) fail(404, 'Report unavailable.');
    if (item.version !== version) fail(409, 'Someone else updated this report. Refresh and read the latest notes.');
    return item;
  }

  return {
    'POST /api/safety/report': ({ body, user }) => {
      if (user?.role !== 'family') requireRole(user, 'professional');
      if (!concerns.includes(body.kind)) fail(400, 'Choose what this is about.');
      if (!['urgent', 'standard'].includes(body.urgency)) fail(400, 'Choose how urgent this is.');
      const details = field(body, 'details', 3000);
      const visit = body.visit === undefined || body.visit === '' ? null : idOf(body, 'visit');
      let id;
      transaction(() => {
        // Each urgent report emails the team, so one account cannot send them without limit.
        if (get('SELECT count(*) AS n FROM incidents WHERE reporter_id=? AND created_at>?', user.id, now() - 86_400_000).n >= 5) fail(429, 'You’ve sent five reports today. Add to one of them instead, or call 112 if someone is in danger.');
        if (visit && !get(`SELECT 1 FROM visits v JOIN enquiries e ON e.id=v.enquiry_id JOIN requirements r ON r.id=e.requirement_id WHERE v.id=? AND ${user.role === 'family' ? 'r.family_id' : 'e.professional_id'}=?`, visit, user.id)) fail(404, 'Visit unavailable.');
        id = Number(run(`INSERT INTO incidents(reporter_id,visit_id,kind,urgency,status,version,created_at) VALUES (?,?,?,?,'open',1,?)`, user.id, visit, body.kind, body.urgency, now()).lastInsertRowid);
        addNote(id, user, details, true);
        audit(user.id, 'safety_reported', id);
        notices.admins(body.urgency === 'urgent' ? 'safety_urgent' : 'safety_reported', id);
      });
      if (body.urgency === 'urgent') void alertTeam(id);
      return { ok:true, id };
    },

    'POST /api/safety/add': ({ body, user }) => {
      if (user?.role !== 'family') requireRole(user, 'professional');
      const id = idOf(body);
      const note = field(body, 'note', 3000);
      transaction(() => {
        const item = get('SELECT * FROM incidents WHERE id=? AND reporter_id=?', id, user.id);
        if (!item) fail(404, 'Report unavailable.');
        addNote(id, user, note, true);
        run("UPDATE incidents SET version=version+1,status=CASE status WHEN 'closed' THEN 'open' ELSE status END WHERE id=?", id);
        notices.admins('safety_updated', id);
      });
    },

    'POST /api/admin/safety': ({ body, user }) => {
      requireRole(user, 'admin');
      const filter = body.filter ?? 'open';
      if (!['open', 'closed'].includes(filter)) fail(400, 'Choose a valid filter.');
      const before = body.before === undefined ? Number.MAX_SAFE_INTEGER : idOf(body, 'before');
      const rows = all(`SELECT i.*,u.name AS reporter_name,u.role AS reporter_role,o.name AS owner_name,f.name AS family_name,p.name AS professional_name,p.id AS professional_id,v.starts_at
        FROM incidents i JOIN users u ON u.id=i.reporter_id LEFT JOIN users o ON o.id=i.owner_id LEFT JOIN visits v ON v.id=i.visit_id
        LEFT JOIN enquiries e ON e.id=v.enquiry_id LEFT JOIN requirements r ON r.id=e.requirement_id LEFT JOIN users f ON f.id=r.family_id LEFT JOIN users p ON p.id=e.professional_id
        WHERE i.id<? AND i.status${filter === 'open' ? '<>' : '='}'closed' ORDER BY ${filter === 'open' ? "i.urgency='urgent' DESC," : ''}i.id DESC LIMIT 21`, before);
      const items = rows.slice(0, 20).map(item => ({ ...item, notes:all(`SELECT n.note,n.shared,n.created_at,u.name AS author,u.role AS author_role FROM incident_notes n JOIN users u ON u.id=n.author_id WHERE n.incident_id=? ORDER BY n.id`, item.id) }));
      return { items, filter, nextBefore:rows.length > 20 && filter === 'closed' ? items.at(-1).id : null,
        team:all("SELECT id,name FROM users WHERE role='admin' AND deleted_at IS NULL ORDER BY name") };
    },

    'POST /api/admin/safety/update': ({ body, user }) => {
      requireRole(user, 'admin');
      const id = idOf(body);
      if (!states.includes(body.status)) fail(400, 'Choose a status.');
      const owner = body.owner === undefined || body.owner === '' ? null : idOf(body, 'owner');
      const note = field(body, 'note', 3000, true);
      const outcome = field(body, 'outcome', 600, true);
      if (body.status === 'closed' && !outcome) fail(400, 'Write what was decided before closing this.');
      if (typeof body.shared !== 'boolean') fail(400, 'Choose who can see the note.');
      transaction(() => {
        const item = open(id, idOf(body, 'version'));
        if (owner && !get("SELECT 1 FROM users WHERE id=? AND role='admin' AND deleted_at IS NULL", owner)) fail(400, 'Choose someone on the team.');
        run('UPDATE incidents SET status=?,owner_id=?,outcome=?,closed_at=?,version=version+1 WHERE id=?', body.status, owner, body.status === 'closed' ? outcome : null, body.status === 'closed' ? now() : null, id);
        if (note) addNote(id, user, note, body.shared);
        audit(user.id, 'safety_' + body.status, id);
        // The outcome is private to the team, so the reporter hears only about shared notes and progress.
        if ((note && body.shared) || item.status !== body.status) notices.notify(item.reporter_id, 'safety_progress', id);
      });
    }
  };
}
