import { chosenPlan } from '../business/plans.mjs';
import {supportList} from '../support.mjs';
import { policiesToAccept } from '../business/policies.mjs';
import { familyAgreements, professionalAgreements } from '../business/agreements.mjs';
import { closedRequests, olderPage, reliefToDecide } from '../business/people-data.mjs';
import { ownConcerns } from '../business/safety.mjs';
import {replacementList} from '../replacements.mjs';
import { timeOffList } from '../time-off.mjs';
import { checkRecords, publicChecks } from '../checks.mjs';
import { schedule } from './visits.mjs';
import { lastPlace, withPlaces } from '../places.mjs';
import { routineList } from '../routines.mjs';
import { daysTaken } from '../relief.mjs';
import { requireRole } from '../auth.mjs';
import { integer } from '../validation.mjs';
import { fail } from '../http.mjs';
import { adminCounts } from './operations.mjs';
import { feedbackDue } from '../business/feedback.mjs';
import { memberDiscount } from '../business/founding-discount.mjs';
import { lateCount } from '../business/books.mjs';
import { decoded, withAreas } from '../areas.mjs';

const payTo = settings => { const { upi_id, instructions } = settings.read('payments'); return { upi_id, instructions }; };
// What a professional may read of a request, while it concerns them.
const duties = "CASE WHEN r.details_shared=1 AND e.status<>'declined' THEN r.details ELSE '' END";
export function dashboardRoutes({ db, get, all, founding, settings }) {
  // Families see completed checks once the professional has agreed to the introduction.
  function withChecks(items) {
    const shared = items.filter(item => ['accepted','family_accepted','connected'].includes(item.status));
    const done = publicChecks(all, shared.map(item => item.professional_id));
    for (const item of shared) item.checks = done.get(item.professional_id);
    return items;
  }
  function ownProfile(id) {
    const profile = withAreas(db, all('SELECT * FROM professionals WHERE user_id=?', id))[0];
    if (!profile) return null;
    return {...profile, checks: checkRecords(all, [id]).get(id).map(({kind,outcome,checked_at,expires_at}) => ({kind,outcome,checked_at,expires_at}))};
  }
  const decorate = rows => rows.map(row => ({...row, ...decoded(row)}));
  return {
    'POST /api/admin/activity': ({ user, body }) => {
      requireRole(user, 'admin');
      const before = body.before === undefined ? Number.MAX_SAFE_INTEGER : integer(body, 'before', Number.MAX_SAFE_INTEGER);
      const rows = all(`SELECT a.id,a.action,a.subject,a.created_at,u.name AS actor_name
        FROM audit a JOIN users u ON u.id=a.actor WHERE a.id<? ORDER BY a.id DESC LIMIT 51`, before);
      const activity = rows.slice(0, 50);
      return { activity, hasMore: rows.length > 50, nextBefore: activity.at(-1)?.id ?? null };
    },
    'GET /api/dashboard': async ({ user }) => {
      if (!user) fail(401, 'Sign in to view your dashboard.');
      const visits = withPlaces(all,user,schedule(all,user));
      const requirements = `SELECT r.*, u.name AS family_name, asked.name AS requested_name, ${chosenPlan} FROM requirements r JOIN users u ON u.id=r.family_id
        LEFT JOIN users asked ON asked.id=r.requested_professional_id`;
      const enquiries = `SELECT e.*,r.category,r.city,r.locality,r.avail_days,r.avail_periods,r.schedule,r.budget,r.budget_unit,r.duration_minutes,r.plan_id,r.start_on,u.name AS professional_name,
        coalesce(r.requested_professional_id=e.professional_id,0) AS asked_for,
        CASE WHEN r.requested_professional_id=e.professional_id THEN r.requested_start END AS requested_start
        FROM enquiries e JOIN requirements r ON r.id=e.requirement_id JOIN users u ON u.id=e.professional_id`;
      const policies = policiesToAccept(all, user.id);
      // Everything still open, and the newest closed ones. The rest load on request (/requests/older).
      const familyRequests = id => {
        const open = all(requirements + ` WHERE r.family_id=? AND (r.status NOT IN ${closedRequests} OR ${reliefToDecide}) ORDER BY r.id DESC`, id);
        const closed = all(requirements + ` WHERE r.family_id=? AND r.status IN ${closedRequests} AND NOT ${reliefToDecide} ORDER BY r.id DESC LIMIT ?`, id, olderPage + 1);
        const shown = closed.slice(0, olderPage);
        return { requirements: decorate([...open, ...shown].sort((a, b) => b.id - a.id)), olderRequests: closed.length > olderPage ? shown.at(-1).id : null };
      };
      if (user.role === 'family') return {
        policies, safety:ownConcerns(all, user.id), agreements:familyAgreements(all, user.id), payTo:payTo(settings), foundingDiscount:memberDiscount({ get, settings }, user.id), support:supportList({all},user), replacements:replacementList(all,user), visits, routines:routineList(all,user), lastPlace:lastPlace(all,user.id), feedbackDue:feedbackDue(all,user.id),
        ...familyRequests(user.id),
        enquiries: withChecks(all(enquiries + ' WHERE r.family_id=? ORDER BY e.id DESC', user.id))
      };
      if (user.role === 'professional') return {
        policies, safety:ownConcerns(all, user.id), agreements:professionalAgreements(all, user.id), support:supportList({all},user), replacements:replacementList(all,user), visits, routines:routineList(all,user), timeOff:timeOffList(all,user),
        profile: ownProfile(user.id),
        // The price of a plan is between the family and the business, so a professional never sees it.
        enquiries: all(enquiries.replace('SELECT e.*,', `SELECT e.*,${duties} AS details,(r.details_shared=0 AND r.details<>'') AS details_private,(SELECT pay_paise FROM relief_pay w WHERE w.enquiry_id=e.id) AS relief_pay_paise,(SELECT pay_unit FROM relief_pay w WHERE w.enquiry_id=e.id) AS relief_pay_unit,`) + " WHERE e.professional_id=? AND e.status NOT IN ('cancelled') ORDER BY e.status IN ('requested','accepted','family_accepted') DESC,e.id DESC LIMIT 100", user.id).map(item => ({ ...item, ...(item.plan_id ? { budget:null, budget_unit:null } : {}), days_taken:item.status === 'connected' ? daysTaken(all, item.id) : 0 }))
      };
      // Queues are paged through POST /api/admin/queue (src/routes/operations.mjs).
      const activityRows = all(`SELECT a.id,a.action,a.subject,a.created_at,u.name AS actor_name
        FROM audit a JOIN users u ON u.id=a.actor ORDER BY a.id DESC LIMIT 51`);
      return {
        support:supportList({all},user), replacements:replacementList(all,user), visits, timeOff:timeOffList(all,user),
        counts: { ...adminCounts(get), families_late: lateCount(all), families_unhappy: get("SELECT count(*) AS n FROM feedback WHERE score<>'good' AND handled_at IS NULL").n, help_messages: get('SELECT count(*) AS n FROM contact_messages WHERE handled_at IS NULL').n },
        activity: activityRows.slice(0,50),
        activityHasMore: activityRows.length > 50,
        founding: await founding('/api/admin/founding/summary', {}, user)
      };
    }
  };
}
