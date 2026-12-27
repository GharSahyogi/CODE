// A copy of someone's own data, and clearing old records after the periods the founder chose.
import { chosenPlan } from './plans.mjs';
import { emailOf, requireRole } from '../auth.mjs';
import { decoded, withAreas } from '../areas.mjs';
import { fail } from '../http.mjs';
import { notificationMessage } from '../notifications.mjs';
import { integer, recordId } from '../validation.mjs';
import { ownConcerns } from './safety.mjs';
import { familyAgreements, professionalAgreements } from './agreements.mjs';
import { policyKinds } from '../../public/policy-text.js';
import { namesFrom, weekdays } from '../../public/areas.js';

const month = 30.44 * 86_400_000;
export const olderPage = 20;
const regular = (all, side, id) => all(`SELECT t.id,t.days,t.start_minute,t.duration_minutes,t.starts_on,t.ends_on,t.status FROM routines t JOIN enquiries e ON e.id=t.enquiry_id JOIN requirements r ON r.id=e.requirement_id WHERE ${side}=? ORDER BY t.id`, id)
  .map(({ days, ...item }) => ({ ...item, days:namesFrom(days, weekdays) }));
export const closedRequests = "('connected','cancelled','declined')";
// Someone could share the visits of this subscription, and the family has to decide. r is the request.
export const reliefToDecide = "EXISTS (SELECT 1 FROM enquiries w WHERE w.requirement_id=r.id AND w.relief_for IS NOT NULL AND w.status='accepted')";

export function personalData({ db, get, all }, user) {
  const account = get(`SELECT id,name,${emailOf('users')} AS email,phone,role,email_verified_at,email_notifications,language FROM users WHERE id=?`, user.id);
  const visits = all(`SELECT v.id,v.starts_at,v.ends_at,v.status,v.checked_in_at,v.completed_at,v.family_confirmed_at,r.category FROM visits v JOIN enquiries e ON e.id=v.enquiry_id JOIN requirements r ON r.id=e.requirement_id
    WHERE ${user.role === 'family' ? 'r.family_id' : 'e.professional_id'}=? ORDER BY v.id`, user.id);
  const shared = {
    account, visits, regular_visits:regular(all, user.role === 'family' ? 'r.family_id' : 'e.professional_id', user.id),
    sign_in:{ ...get('SELECT password_set AND NOT link_only AS has_password,phone_verified_at FROM users WHERE id=?', user.id), accounts:all('SELECT provider,email,created_at,last_used_at FROM identities WHERE user_id=?', user.id) },
    devices:all('SELECT device,client,created_at,last_seen_at,expires FROM sessions WHERE user_id=?', user.id),
    updates:all('SELECT kind,created_at,read_at FROM notifications WHERE user_id=? ORDER BY id', user.id).map(item => ({ ...item, message:notificationMessage(item.kind) })),
    support:all('SELECT s.id,s.kind,s.status,s.visit_id FROM support_requests s WHERE s.reporter_id=?', user.id).map(item => ({ ...item, messages:all('SELECT m.message,m.created_at,u.role AS author FROM support_messages m JOIN users u ON u.id=m.author_id WHERE m.request_id=? ORDER BY m.id', item.id) })),
    safety:ownConcerns(all, user.id),
    accepted_policies:all('SELECT p.kind,p.published_at,a.accepted_at FROM policy_acceptances a JOIN policies p ON p.id=a.policy_id WHERE a.user_id=?', user.id).map(item => ({ ...item, title:policyKinds[item.kind].title }))
  };
  if (user.role === 'family') return { ...shared,
    profile:get('SELECT birthday,language,favorite_service,photo FROM family_profiles WHERE user_id=?', user.id) ?? null,
    requests:all('SELECT id,category,city,locality,avail_days,avail_periods,schedule,budget,budget_unit,duration_minutes,details,status,created_at,plan_terms FROM requirements WHERE family_id=? ORDER BY id', user.id).map(({ avail_days, avail_periods, plan_terms, ...row }) => ({ ...row, plan:plan_terms ? JSON.parse(plan_terms) : null, ...decoded({ avail_days, avail_periods }) })),
    agreements:familyAgreements(all, user.id),
    feedback:all('SELECT f.score,f.comment,f.created_at FROM feedback f JOIN enquiries e ON e.id=f.enquiry_id JOIN requirements r ON r.id=e.requirement_id WHERE r.family_id=? ORDER BY f.id', user.id),
    visit_addresses:all('SELECT pl.requirement_id AS request,pl.address,pl.directions,pl.share_phone FROM visit_places pl JOIN requirements r ON r.id=pl.requirement_id WHERE r.family_id=?', user.id),
    waiting_list:all('SELECT category,city,locality,created_at FROM waiting_list WHERE user_id=?', user.id),
    founding_100:get('SELECT member_id,mobile,locality,enrolled_at FROM founding_invitations WHERE family_id=?', user.id) ?? null };
  const [profile] = withAreas(db, all('SELECT * FROM professionals WHERE user_id=?', user.id));
  return { ...shared, profile:profile ?? null,
    checks:all('SELECT kind,outcome,method,checked_at,expires_at FROM professional_checks WHERE professional_id=?', user.id),
    time_off:all('SELECT starts_at,ends_at,withdrawn_at FROM professional_time_off WHERE professional_id=?', user.id),
    introductions:all('SELECT e.id,e.status,r.category,r.city,r.locality,r.schedule FROM enquiries e JOIN requirements r ON r.id=e.requirement_id WHERE e.professional_id=?', user.id),
    agreements:professionalAgreements(all, user.id),
    payments_to_me:all("SELECT month,amount_paise,method,reference,paid_on FROM payouts WHERE professional_id=? AND status='recorded' ORDER BY id", user.id) };
}

export function peopleDataRoutes(deps) {
  const { get, all, run, transaction, audit, settings, now = Date.now } = deps;
  // Only free text that people wrote is cleared. Dates, statuses and payment records stay.
  function due() {
    const { requests, support } = settings.read('retention');
    return {
      requests: requests ? all(`SELECT r.id FROM requirements r WHERE r.status IN ${closedRequests} AND unixepoch(r.created_at)*1000<? AND (r.details<>'' OR r.schedule<>'' OR EXISTS (SELECT 1 FROM visit_places pl WHERE pl.requirement_id=r.id))
        AND NOT EXISTS (SELECT 1 FROM agreements a JOIN enquiries e ON e.id=a.enquiry_id WHERE e.requirement_id=r.id AND a.status IN ('offered','active'))
        AND NOT EXISTS (SELECT 1 FROM visits v JOIN enquiries e ON e.id=v.enquiry_id WHERE e.requirement_id=r.id AND v.ends_at>?)`, now() - requests * month, now() - requests * month).map(row => row.id) : [],
      support: support ? all(`SELECT s.id FROM support_requests s WHERE s.status='resolved' AND (SELECT max(m.created_at) FROM support_messages m WHERE m.request_id=s.id)<?
        AND EXISTS (SELECT 1 FROM support_messages m WHERE m.request_id=s.id AND m.message<>'Removed after the retention period')`, now() - support * month).map(row => row.id) : [],
      contact: support ? all('SELECT id FROM contact_messages WHERE handled_at<?', now() - support * month).map(row => row.id) : []
    };
  }
  return {
    'GET /api/account/export': ({ user }) => {
      if (!user) fail(401, 'Sign in to download your data.');
      if (user.role === 'admin') fail(403, 'Administrator accounts have no personal records to download.');
      audit(user.id, 'account_exported', user.id);
      return { exported_at:new Date(now()).toISOString(), ...personalData(deps, user) };
    },
    'POST /api/requests/older': ({ body, user }) => {
      requireRole(user, 'family');
      const before = recordId(body, 'before');
      const rows = all(`SELECT r.*,asked.name AS requested_name,${chosenPlan} FROM requirements r LEFT JOIN users asked ON asked.id=r.requested_professional_id
        WHERE r.family_id=? AND r.status IN ${closedRequests} AND NOT ${reliefToDecide} AND r.id<? ORDER BY r.id DESC LIMIT ?`, user.id, before, olderPage + 1);
      const requirements = rows.slice(0, olderPage).map(row => ({ ...row, ...decoded(row) }));
      return { requirements, olderRequests:rows.length > olderPage ? requirements.at(-1).id : null };
    },
    'POST /api/admin/retention': ({ user }) => {
      requireRole(user, 'admin');
      const { requests, support, contact } = due();
      return { retention:settings.read('retention'), requests:requests.length, support:support.length + contact.length };
    },
    'POST /api/admin/retention/clear': ({ body, user }) => {
      requireRole(user, 'admin');
      if (body.approved !== true) fail(400, 'Confirm that you want to clear these records.');
      transaction(() => {
        const { requests, support, contact } = due();
        if (requests.length !== integer(body, 'requests', 1_000_000) || support.length + contact.length !== integer(body, 'support', 1_000_000)) fail(409, 'The numbers changed. Look at the preview again before clearing.');
        for (const id of requests) {
          run("UPDATE requirements SET details='',schedule='' WHERE id=?", id);
          run('DELETE FROM visit_places WHERE requirement_id=?', id);
          run("UPDATE feedback SET comment='' WHERE enquiry_id IN (SELECT id FROM enquiries WHERE requirement_id=?)", id);
        }
        for (const id of support) run("UPDATE support_messages SET message='Removed after the retention period' WHERE request_id=?", id);
        for (const id of contact) run('DELETE FROM contact_messages WHERE id=?', id);
        audit(user.id, 'retention_cleared', user.id);
      });
    }
  };
}
