// Reminders for things nobody has answered. Each is sent once, in the daytime, and only while it is recent:
// something forgotten for more than a week needs a person to look at it, not another message.
// An urgent safety concern without an owner is different: it repeats, day and night.
import { notifier } from './notifications.mjs';
import { timeOffConflict } from './time-off.mjs';

const hour = 3_600_000;
const india = 330 * 60_000;
export const daytime = time => { const clock = new Date(time + india).getUTCHours(); return clock >= 8 && clock < 21; };
// When something last happened to an introduction or visit, from the activity history.
const since = (action, subject) => `(SELECT unixepoch(max(a.created_at))*1000 FROM audit a WHERE a.action='${action}' AND a.subject=${subject})`;

// Each query returns {subject, since, person}. person is missing when the team should be told.
const waiting = [
  { kind:'introduction_waiting', after:24, sql:`SELECT e.id AS subject,e.professional_id AS person,${since('introduction_requested', 'e.id')} AS since FROM enquiries e WHERE e.status='requested'` },
  { kind:'decision_waiting', after:24, sql:`SELECT e.id AS subject,r.family_id AS person,${since('introduction_accepted', 'e.id')} AS since FROM enquiries e JOIN requirements r ON r.id=e.requirement_id WHERE e.status='accepted'` },
  { kind:'agreement_waiting', after:24, sql:"SELECT a.id AS subject,a.family_id AS person,a.created_at AS since FROM agreements a WHERE a.status='offered'" },
  { kind:'visit_answer_waiting', after:24, sql:`SELECT v.id AS subject,r.family_id AS person,${since('visit_offered', 'v.id')} AS since FROM visits v JOIN enquiries e ON e.id=v.enquiry_id JOIN requirements r ON r.id=e.requirement_id
    WHERE v.status='offered' AND (v.series_id IS NULL OR v.series_id=v.id) AND v.starts_at>:now` },
  // Two weeks before a package runs out, so there is time to agree what comes next.
  ...['package_ending', 'team_package_ending'].map(kind => ({ kind, after:0, sql:`SELECT a.id AS subject,${kind === 'package_ending' ? 'a.family_id' : 'NULL'} AS person,unixepoch(a.ends_on)*1000-19800000-14*86400000 AS since
    FROM agreements a WHERE a.status='active' AND a.months IS NOT NULL AND a.ends_on IS NOT NULL` })),
  // A month and a week before a check runs out. round tells one renewal from the next.
  ...['check_expiring', 'team_check_expiring'].map(kind => ({ kind, after:0, sql:`SELECT c.professional_id AS subject,${kind === 'check_expiring' ? 'c.professional_id' : 'NULL'} AS person,c.expires_at-d.days*86400000 AS since,c.expires_at/86400000*100+d.days AS round
    FROM professional_checks c JOIN professionals p ON p.user_id=c.professional_id AND p.approved=1 JOIN (SELECT 30 AS days UNION SELECT 7) d WHERE c.outcome='passed' AND c.expires_at>:now` })),
  // The latest one for each professional, so a busy day is one message. Time off explains the others.
  { kind:'visit_finish_waiting', after:12, sql:`SELECT v.id AS subject,e.professional_id AS person,max(v.ends_at) AS since FROM visits v JOIN enquiries e ON e.id=v.enquiry_id
    WHERE v.status='confirmed' AND v.ends_at<=:now AND NOT ${timeOffConflict} GROUP BY e.professional_id` },
  // Replacements, and people who share the visits, settle under the first professional's agreement.
  { kind:'team_no_agreement', after:24, sql:`SELECT e.id AS subject,min(v.ends_at) AS since FROM visits v JOIN enquiries e ON e.id=v.enquiry_id WHERE v.status='completed'
    AND NOT EXISTS (SELECT 1 FROM agreements a WHERE a.enquiry_id=coalesce(e.relief_for,e.id) AND a.status<>'declined' AND a.status<>'withdrawn')
    AND NOT EXISTS (SELECT 1 FROM visit_replacements x JOIN visits n ON n.id=x.new_visit_id WHERE n.enquiry_id=e.id) GROUP BY e.id` },
  // Once for each pair, the day after their first finished visit.
  { kind:'feedback_waiting', after:18, sql:`SELECT e.id AS subject,r.family_id AS person,min(v.ends_at) AS since FROM visits v JOIN enquiries e ON e.id=v.enquiry_id JOIN requirements r ON r.id=e.requirement_id
    WHERE v.status='completed' AND e.status='connected' AND NOT EXISTS (SELECT 1 FROM feedback f WHERE f.enquiry_id=e.id) GROUP BY e.id` },
  { kind:'routine_answer_waiting', after:24, sql:"SELECT t.id AS subject,r.family_id AS person,t.created_at AS since FROM routines t JOIN enquiries e ON e.id=t.enquiry_id JOIN requirements r ON r.id=e.requirement_id WHERE t.status='offered'" },
  // Once for each request, if a visit is booked and the family has not said where it is.
  { kind:'visit_place_waiting', after:2, sql:`SELECT r.id AS subject,r.family_id AS person,max(coalesce(${since('visit_confirmed', 'v.id')},(SELECT t.accepted_at FROM routines t WHERE t.id=v.routine_id))) AS since FROM visits v JOIN enquiries e ON e.id=v.enquiry_id JOIN requirements r ON r.id=e.requirement_id
    WHERE v.status='confirmed' AND v.starts_at>:now AND NOT EXISTS (SELECT 1 FROM visit_places pl WHERE pl.requirement_id=r.id) GROUP BY r.id` },
  { kind:'team_request_waiting', after:24, sql:"SELECT r.id AS subject,unixepoch(r.created_at)*1000 AS since FROM requirements r WHERE r.status='submitted'" },
  { kind:'team_introduction_stalled', after:48, sql:`SELECT e.id AS subject,${since('introduction_requested', 'e.id')} AS since FROM enquiries e WHERE e.status='requested'` },
  { kind:'team_payment_waiting', after:24, sql:"SELECT p.id AS subject,p.created_at AS since FROM payments p WHERE p.status='reported'" },
  { kind:'team_support_waiting', after:24, sql:`SELECT s.id AS subject,m.created_at AS since FROM support_requests s JOIN support_messages m ON m.id=(SELECT max(x.id) FROM support_messages x WHERE x.request_id=s.id)
    JOIN users u ON u.id=m.author_id WHERE s.status='open' AND u.role<>'admin'` },
  { kind:'team_contact_waiting', after:24, sql:'SELECT c.id AS subject,c.created_at AS since FROM contact_messages c WHERE c.handled_at IS NULL' },
  // Only for teams that have started keeping their own copies.
  { kind:'team_copy_due', after:0, sql:"SELECT max(id) AS subject,unixepoch(max(created_at))*1000+14*86400000 AS since FROM audit WHERE action='copy_downloaded' HAVING max(id) IS NOT NULL" },
  { kind:'team_safety_waiting', after:1, every:4, anytime:true, sql:"SELECT i.id AS subject,i.created_at AS since FROM incidents i WHERE i.status<>'closed' AND i.urgency='urgent' AND i.owner_id IS NULL" }
];
export const nudgeKinds = waiting.map(item => item.kind);

export function queueNudges(deps, now = Date.now()) {
  const { db, run, transaction } = deps;
  const notices = notifier(deps);
  let queued = 0;
  transaction(() => {
    for (const { kind, after, every, anytime, sql } of waiting) {
      if (!anytime && !daytime(now)) continue;
      const query = db.prepare(sql);
      for (const { subject, person, since:start, round:given } of sql.includes(':now') ? query.all({ now }) : query.all()) {
        const age = now - start;
        if (!start || age < after * hour || age > 7 * 24 * hour) continue;
        const round = given ?? (every ? Math.floor((age / hour - after) / every) : 0);
        if (!run('INSERT OR IGNORE INTO nudges(kind,subject,round,sent_at) VALUES (?,?,?,?)', kind, subject, round, now).changes) continue;
        if (person) notices.notify(person, kind, subject); else notices.admins(kind, subject);
        queued++;
      }
    }
  });
  return queued;
}
