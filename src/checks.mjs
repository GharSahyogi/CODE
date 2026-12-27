// Records which identity and background checks the team completed for a professional.
// Only the kind of document, the date and who checked it are kept: never ID numbers or copies.
import { checks, checkIds, checksLeft } from '../public/checks.js';
import { requireRole } from './auth.mjs';
import { fail } from './http.mjs';
import { notifier } from './notifications.mjs';
import { closeVisits } from './routes/visits.mjs';
import { integer } from './validation.mjs';

const day = 86_400_000;

// Map of professional id -> check records.
export function checkRecords(all, ids) {
  const found = new Map(ids.map(id => [id, []]));
  if (!found.size) return found;
  for (const { professional_id, ...record } of all(`SELECT c.professional_id,c.kind,c.outcome,c.method,c.checked_at,c.expires_at,u.name AS checked_by
    FROM professional_checks c JOIN users u ON u.id=c.checked_by
    WHERE c.professional_id IN (${[...found].map(() => '?').join(',')})`, ...found.keys())) found.get(professional_id).push(record);
  return found;
}

// What families may see: that a check was completed and when, not which document was used.
export function publicChecks(all, ids, now = Date.now()) {
  return new Map([...checkRecords(all, ids)].map(([id, records]) => [id, records
    .filter(item => item.outcome === 'passed' && !(item.expires_at <= now && item.expires_at))
    .sort((a, b) => checkIds.indexOf(a.kind) - checkIds.indexOf(b.kind))
    .map(({ kind, checked_at }) => ({ kind, checked_at }))]));
}

export const missingChecks = (all, id, now = Date.now()) => checksLeft(checkRecords(all, [id]).get(id), now);

// Removes approval and frees each family's request to be introduced to someone else.
export function withdrawApproval(deps, id, { cancelVisits = false } = {}) {
  const { all, run } = deps;
  const notices = notifier(deps);
  run('UPDATE professionals SET approved=0 WHERE user_id=?', id);
  closeVisits(deps, { id, role:'professional' }, cancelVisits);
  for (const { id: enquiry, family_id } of all(`SELECT e.id, r.family_id FROM enquiries e JOIN requirements r ON r.id=e.requirement_id
    WHERE e.professional_id=? AND e.status IN ('accepted','family_accepted')`, id)) {
    // Families only knew about introductions the professional had accepted.
    notices.notify(family_id, 'introduction_withdrawn', enquiry);
  }
  run(`UPDATE requirements SET status='submitted' WHERE id IN (SELECT requirement_id FROM enquiries
    WHERE professional_id=? AND relief_for IS NULL AND status IN ('requested','accepted','family_accepted'))`, id);
  run("UPDATE enquiries SET status='cancelled' WHERE professional_id=? AND status IN ('requested','accepted','family_accepted')", id);
}

// Pauses approved professionals whose checks were never recorded or have expired. Unfinished
// introductions stay open, but cannot be connected until the checks are complete.
export function pauseUnchecked(deps, now = Date.now()) {
  const { all, run, transaction } = deps;
  const approved = all('SELECT user_id FROM professionals WHERE approved=1').map(row => row.user_id);
  let paused = 0;
  for (const id of approved) {
    if (!missingChecks(all, id, now).length) continue;
    transaction(() => {
      run('UPDATE professionals SET approved=0 WHERE user_id=?', id);
      closeVisits(deps, { id, role:'professional' });
      notifier(deps).notify(id, 'checks_needed', id);
    });
    paused++;
  }
  return paused;
}

export function checkRoutes(deps) {
  const { get, all, run, audit, transaction, now = Date.now } = deps;
  return {
    'POST /api/admin/check': ({ body, user }) => {
      requireRole(user, 'admin');
      const id = integer(body, 'id', Number.MAX_SAFE_INTEGER);
      const check = checks.find(item => item.id === body.kind);
      if (!check) fail(400, 'Choose a listed check.');
      if (!['passed','problem'].includes(body.outcome)) fail(400, 'Choose whether the check passed.');
      const passed = body.outcome === 'passed';
      if (passed && !check.methods.includes(body.method)) fail(400, 'Choose how you checked this.');
      let expires = null;
      if (passed && check.days) {
        const issued = typeof body.issued === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.issued) ? Date.parse(body.issued + 'T00:00:00+05:30') : NaN;
        // The second comparison rejects dates such as 31 February.
        if (!Number.isFinite(issued) || new Date(issued + 19_800_000).toISOString().slice(0, 10) !== body.issued) fail(400, 'Enter the issue date on the document.');
        if (issued > now()) fail(400, 'The issue date cannot be in the future.');
        expires = issued + check.days * day;
        if (expires <= now()) fail(400, 'This document is more than a year old. Ask for a new one.');
      }
      transaction(() => {
        const profile = get('SELECT p.user_id FROM professionals p JOIN users u ON u.id=p.user_id WHERE p.user_id=? AND u.deleted_at IS NULL', id);
        if (!profile) fail(404, 'Profile unavailable.');
        run(`INSERT INTO professional_checks(professional_id,kind,outcome,method,checked_at,expires_at,checked_by) VALUES (?,?,?,?,?,?,?)
          ON CONFLICT(professional_id,kind) DO UPDATE SET outcome=excluded.outcome,method=excluded.method,
          checked_at=excluded.checked_at,expires_at=excluded.expires_at,checked_by=excluded.checked_by`,
          id, check.id, body.outcome, passed ? body.method : '', now(), expires, user.id);
        if (!passed) {
          withdrawApproval(deps, id, { cancelVisits:true });
          notifier(deps).notify(id, 'checks_needed', id);
        }
        audit(user.id, `check_${check.id}_${body.outcome}`, id);
      });
    }
  };
}
