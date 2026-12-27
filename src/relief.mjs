// Someone who shares a family's regular visits, for plans that no one person should work alone, such as one every day.
// The team asks a second professional, both sides agree as they do in any introduction, and that person then has regular
// days of their own. It is a second introduction on the same subscription, so the address, the duties, the price and
// the agreement stay the same, and their visits count towards it. Only their pay is separate.
import { requireRole } from './auth.mjs';
import { decoded, profileMatches, withAreas } from './areas.mjs';
import { missingChecks } from './checks.mjs';
import { fail } from './http.mjs';
import { paise } from './money.mjs';
import { notifier } from './notifications.mjs';
import { recordId } from './validation.mjs';

const waiting = "('requested','accepted','family_accepted')";
// A stand-in for one visit has an introduction of their own, which isn't a subscription to share.
const mainPair = `e.status='connected' AND e.relief_for IS NULL AND r.status='connected' AND f.deleted_at IS NULL AND p.deleted_at IS NULL
  AND NOT EXISTS (SELECT 1 FROM visit_replacements x JOIN visits v ON v.id=x.new_visit_id WHERE v.enquiry_id=e.id)`;
const from = `FROM enquiries e JOIN requirements r ON r.id=e.requirement_id JOIN users f ON f.id=r.family_id JOIN users p ON p.id=e.professional_id`;

// Who could share the visits of one subscription.
function suitable({ db, all }, pair) {
  const known = new Set(all(`SELECT professional_id FROM enquiries WHERE requirement_id=? AND status IN ('requested','accepted','family_accepted','connected')`, pair.requirement_id).map(row => row.professional_id));
  return withAreas(db, all(`SELECT p.*,u.name FROM professionals p JOIN users u ON u.id=p.user_id
    WHERE u.deleted_at IS NULL AND p.approved=1 AND p.visible=1 AND p.category=? ORDER BY u.name,p.user_id`, pair.category))
    .filter(person => !known.has(person.user_id) && profileMatches(person, pair));
}

// For the team's list of matches: who shares each subscription, and who could.
export function withRelief(deps, items) {
  const { all, get } = deps;
  return items.map(item => {
    if (item.relief_for || item.status !== 'connected') return item;
    const pair = get(`SELECT r.*,e.requirement_id ${from} WHERE e.id=? AND ${mainPair}`, item.id);
    if (!pair) return item;
    return { ...item, relief: {
      people:all(`SELECT e.id,e.status,u.name FROM enquiries e JOIN users u ON u.id=e.professional_id WHERE e.relief_for=? AND e.status IN ('requested','accepted','family_accepted','connected') ORDER BY e.id`, item.id),
      candidates:suitable(deps, pair).slice(0, 50).map(person => ({ id:person.user_id, name:person.name, days:decoded(person).days }))
    } };
  });
}

// Every timetable other people have on the same subscription, so nobody suggests days that are taken.
export const daysTaken = (all, enquiry) => all(`SELECT t.days FROM routines t JOIN enquiries o ON o.id=t.enquiry_id JOIN enquiries e ON e.requirement_id=o.requirement_id
  WHERE e.id=? AND o.id<>e.id AND t.status IN ('offered','active')`, enquiry).reduce((mask, row) => mask | row.days, 0);

export function reliefRoutes(deps) {
  const { get, run, transaction, audit } = deps;
  const notices = notifier(deps);
  return {
    'POST /api/admin/relief/ask': ({ body, user }) => {
      requireRole(user, 'admin');
      const enquiry = recordId(body, 'enquiry');
      const professional = recordId(body, 'professional');
      const pay = body.pay === undefined || body.pay === '' ? null : paise(body, 'pay');
      if (pay !== null && (pay < 100 || !['visit', 'hour'].includes(body.pay_unit))) fail(400, 'Enter what they are paid for each visit or hour, or leave it empty.');
      transaction(() => {
        const pair = get(`SELECT r.*,e.requirement_id ${from} WHERE e.id=? AND ${mainPair}`, enquiry);
        if (!pair) fail(404, 'Choose a connected family and professional.');
        if (!suitable(deps, pair).some(person => person.user_id === professional)) fail(409, 'Choose an approved, available profile in the same service and locality, with overlapping availability.');
        if (missingChecks(deps.all, professional).length) fail(409, 'Finish this professional’s checks before asking them.');
        const id = Number(run('INSERT INTO enquiries(requirement_id,professional_id,relief_for) VALUES (?,?,?)', pair.requirement_id, professional, enquiry).lastInsertRowid);
        if (pay !== null) run('INSERT INTO relief_pay(enquiry_id,pay_paise,pay_unit) VALUES (?,?,?)', id, pay, body.pay_unit);
        audit(user.id, 'introduction_requested', id);
        notices.notify(professional, 'relief_requested', id);
      });
    },

    // Until they are connected. After that, set a last day on their regular visits.
    'POST /api/admin/relief/withdraw': ({ body, user }) => {
      requireRole(user, 'admin');
      const id = recordId(body);
      transaction(() => {
        if (!withdrawRelief(deps, id)) fail(409, 'This introduction has already changed.');
        audit(user.id, 'relief_withdrawn', id);
      });
    }
  };
}

// Families only know about someone who has already said yes.
export function withdrawRelief(deps, id) {
  const { get, run } = deps;
  const item = get(`SELECT e.status,e.professional_id,r.family_id FROM enquiries e JOIN requirements r ON r.id=e.requirement_id WHERE e.id=? AND e.relief_for IS NOT NULL AND e.status IN ${waiting}`, id);
  if (!item) return false;
  run("UPDATE enquiries SET status='cancelled' WHERE id=?", id);
  const notices = notifier(deps);
  notices.notify(item.professional_id, 'relief_withdrawn', id);
  if (item.status !== 'requested') notices.notify(item.family_id, 'relief_withdrawn_family', id);
  return true;
}
