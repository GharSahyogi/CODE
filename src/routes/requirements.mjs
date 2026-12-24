import { fail } from '../http.mjs';
import { requireRole } from '../auth.mjs';
import { notifier } from '../notifications.mjs';
import { category, field, integer, rateUnit, visitDuration } from '../validation.mjs';
import { requestArea } from '../areas.mjs';
import { requestedProfessional } from './directory.mjs';
import { requireOpenArea } from '../business/open-areas.mjs';

export function requirementRoutes({ db, get, all, run, audit, transaction }) {
  const notices = notifier({ get, all, run });
  return {
    'POST /api/requirements': ({ body, user }) => {
      requireRole(user, 'family');
      const area = requestArea(body);
      const service = category(body);
      transaction(() => {
        requireOpenArea(get, service, area);
        // Optional: the published plan the family is interested in.
        const plan = body.plan === undefined || body.plan === '' ? null : integer(body,'plan',Number.MAX_SAFE_INTEGER);
        if (plan && !get("SELECT 1 FROM plans WHERE id=? AND category=? AND status='published'", plan, service)) fail(409, 'That plan is no longer offered for this service. Choose another, or leave it open.');
        // Optional: the person the family found in the directory.
        const requested = body.professional === undefined || body.professional === '' ? null
          : requestedProfessional({ db, all }, integer(body,'professional',Number.MAX_SAFE_INTEGER), service, area);
        const result = run(`INSERT INTO requirements(family_id,category,city,locality,avail_days,avail_periods,schedule,budget,details,budget_unit,duration_minutes,requested_professional_id,plan_id)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
          user.id, service, area.city, area.locality, area.avail_days, area.avail_periods, field(body,'schedule',180),
          integer(body,'budget',1000000), field(body,'details',1200,true),
          rateUnit(body,'budget_unit'), visitDuration(body), requested, plan);
        audit(user.id,'requirement_submitted',result.lastInsertRowid);
        notices.admins('requirement_submitted', Number(result.lastInsertRowid));
      });
    },

    'POST /api/requirements/cancel': ({ body, user }) => {
      requireRole(user, 'family');
      const id = integer(body,'id',Number.MAX_SAFE_INTEGER);
      transaction(() => {
        if (!run("UPDATE requirements SET status='cancelled' WHERE id=? AND family_id=? AND status NOT IN ('connected','cancelled')", id, user.id).changes) {
          fail(409, 'This request cannot be cancelled.');
        }
        for (const { professional_id } of all("SELECT professional_id FROM enquiries WHERE requirement_id=? AND status IN ('requested','accepted','family_accepted')", id)) {
          notices.notify(professional_id, 'request_cancelled', id);
        }
        run("UPDATE enquiries SET status='cancelled' WHERE requirement_id=? AND status IN ('requested','accepted','family_accepted')", id);
        audit(user.id,'requirement_cancelled',id);
      });
    }
  };
}
