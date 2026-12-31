import { localityKey } from '../../public/areas.js';
import { closedRequests } from '../business/people-data.mjs';
import { askFirst, attempts, wantsAnother } from '../attempts.mjs';
import { fail } from '../http.mjs';
import { requireRole } from '../auth.mjs';
import { notifier } from '../notifications.mjs';
import { category, dateOf, field, integer, phoneNumber, rateUnit, recordId, visitDuration } from '../validation.mjs';
import { requestArea } from '../areas.mjs';
import { requestedProfessional } from './directory.mjs';
import { requireOpenArea } from '../business/open-areas.mjs';
import { missingChecks } from '../checks.mjs';
import { isOpen, patternOf } from '../openings.mjs';
import { indiaTime } from '../time-off.mjs';
import { indiaDate } from '../../public/agreement-terms.js';

const planChanged = message => { throw Object.assign(new Error(message), { status:409, code:'plan_changed' }); };

export function requirementRoutes({ db, get, all, run, audit, transaction, settings, now = Date.now }) {
  const notices = notifier({ get, all, run });
  const sent = attempts({ get, run, now });
  return {
    'POST /api/requirements': ({ body, user }) => {
      requireRole(user, 'family');
      if (sent.done(user, 'requirements', body)) return;
      const area = requestArea(body);
      const service = category(body);
      // A subscription names a published plan, which brings its own price and visit length.
      const plan = body.plan === undefined || body.plan === '' ? null
        : get("SELECT id,revision,name,includes,visits,visit_minutes,price_paise,period,months,notice_days FROM plans WHERE id=? AND category=? AND status='published'", recordId(body, 'plan'), service);
      if (plan === undefined) planChanged('That plan is no longer offered for this service. Choose another.');
      // The revision the family was looking at has to come with the plan, so nobody confirms terms they haven't seen.
      if (plan && String(body.plan_revision ?? '') !== String(plan.revision)) {
        planChanged('This plan changed while you were choosing. Check the new terms above, then confirm again.');
      }
      const asked = visitDuration(body);
      if (plan?.visit_minutes && asked && asked !== plan.visit_minutes) fail(400, 'Visits on this plan have a set length. Choose the plan again.');
      const duration = asked ?? plan?.visit_minutes ?? null;
      const start_on = body.start_on === undefined || body.start_on === '' ? null : dateOf(body, 'start_on', 'Start date');
      if (start_on && start_on < indiaDate(now())) fail(400, 'Choose a start date from today onwards.');
      const phone = phoneNumber(body.phone);
      if (!phone && !user.phone && settings.read('booking').phone) fail(400, 'Add a mobile number, so our team can call you.');
      // Optional: a first visit at one of that person's open times.
      const start = body.start === undefined || body.start === '' ? null : indiaTime(body.start);
      if (start && start_on && indiaDate(start) < start_on) fail(400, 'Choose a first visit on or after your start date.');
      if (start && !duration) fail(400, 'Choose how long the first visit should be.');
      if (start) {
        const needed = patternOf(start, start + duration * 60_000);
        area.avail_days |= needed.avail_days;
        area.avail_periods |= needed.avail_periods;
      }
      transaction(() => {
        requireOpenArea(get, service, area);
        // Optional: the person the family found in the directory.
        const requested = body.professional === undefined || body.professional === '' ? null
          : requestedProfessional({ db, all }, recordId(body, 'professional'), service, area);
        if (start) {
          if (!requested?.openings_consent_at) fail(409, 'Choose a professional who shares their open times first.');
          if (!isOpen(all, requested, start, start + duration * 60_000, now())) fail(409, 'That time has just gone, or is no longer open. Choose another.');
          if (get(`SELECT 1 FROM visits v JOIN enquiries e ON e.id=v.enquiry_id JOIN requirements r ON r.id=e.requirement_id
            WHERE r.family_id=? AND r.category=? AND v.status='confirmed' AND v.starts_at<? AND v.ends_at>?`, user.id, service, start + duration * 60_000, start)) fail(409, 'You already have a visit at that time. Choose another.');
        }
        // The same plan for the same home and times, while the first is still being arranged, is nearly always a mistake.
        if (!wantsAnother(body) && all(`SELECT locality,schedule FROM requirements WHERE family_id=? AND category=? AND city IS ? AND plan_id IS ? AND avail_days IS ? AND avail_periods IS ?
          AND requested_professional_id IS ? AND status NOT IN ${closedRequests}`, user.id, service, area.city, plan?.id ?? null, area.avail_days, area.avail_periods, requested?.user_id ?? null)
          // Older clients describe the days only in words, so there the words have to match too.
          .some(row => localityKey(row.locality) === localityKey(area.locality) && (area.avail_days || row.schedule === String(body.schedule ?? '').trim()))) askFirst('You already asked for this, and we’re arranging it. Do you want a second one?');
        const result = run(`INSERT INTO requirements(family_id,category,city,locality,avail_days,avail_periods,schedule,budget,details,budget_unit,duration_minutes,requested_professional_id,plan_id,requested_start,start_on,plan_terms,details_shared)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
          user.id, service, area.city, area.locality, area.avail_days, area.avail_periods, field(body,'schedule',180),
          // A plan's exact price is in plan_terms. This column only holds whole rupees.
          plan ? Math.round(plan.price_paise / 100) : integer(body,'budget',1000000), field(body,'details',1200,true),
          plan ? plan.period : rateUnit(body,'budget_unit'), duration, requested?.user_id ?? null, plan?.id ?? null, start, start_on, plan ? JSON.stringify(plan) : null,
          // Only a form that tells the family who will read their duties sends this.
          [true, 'true'].includes(body.detailsShown) ? 1 : 0);
        const id = Number(result.lastInsertRowid);
        sent.keep(user, 'requirements', body);
        if (phone) run('UPDATE users SET phone=? WHERE id=?', phone, user.id);
        audit(user.id,'requirement_submitted',id);
        notices.admins('requirement_submitted', id);
        // The founder can let requests for a named person go straight to them (Booking rules).
        if (requested && !settings.read('booking').review && !missingChecks(all, requested.user_id).length) {
          const enquiry = Number(run('INSERT INTO enquiries(requirement_id,professional_id,direct) VALUES (?,?,1)', id, requested.user_id).lastInsertRowid);
          run("UPDATE requirements SET status='requested' WHERE id=?", id);
          audit(user.id,'introduction_requested',enquiry);
          notices.notify(requested.user_id, 'direct_request', enquiry);
        }
      });
    },

    'POST /api/requirements/cancel': ({ body, user }) => {
      requireRole(user, 'family');
      const id = recordId(body);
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
