import { closeVisits } from './visits.mjs';
import { fail } from '../http.mjs';
import { requireRole } from '../auth.mjs';
import { notifier } from '../notifications.mjs';
import { category, field, integer, rateUnit } from '../validation.mjs';
import { profileArea, storeProfileArea } from '../areas.mjs';

export function professionalRoutes({ db, get, all, run, audit, transaction }) {
  const notices = notifier({ get, all, run });
  return {
    'POST /api/profile': ({ body, user }) => {
      requireRole(user, 'professional');
      if (body.consent !== true) fail(400, 'Consent is required to save your profile.');
      const area = profileArea(body);
      transaction(() => {
        run(`INSERT INTO professionals(user_id,category,locality,experience,skills,availability,charges,charges_unit,consent_at,visible,approved,directory_consent_at) VALUES (?,?,?,?,?,?,?,?,?,?,0,?)
          ON CONFLICT(user_id) DO UPDATE SET category=excluded.category,locality=excluded.locality,
          experience=excluded.experience,skills=excluded.skills,availability=excluded.availability,
          charges=excluded.charges,charges_unit=excluded.charges_unit,consent_at=excluded.consent_at,visible=excluded.visible,approved=0,
          directory_consent_at=excluded.directory_consent_at`,
          user.id, category(body), area.locality, integer(body,'experience',80),
          field(body,'skills',450), field(body,'availability',180), integer(body,'charges',1000000), rateUnit(body,'charges_unit'),
          new Date().toISOString(), body.visible === true ? 1 : 0,
          body.directoryConsent === true ? new Date().toISOString() : null);
        closeVisits({get,all,run}, user);
        storeProfileArea(db, user.id, area);
        audit(user.id,'professional_profile_saved',user.id);
      });
    },

    'POST /api/admin/review': ({ body, user }) => {
      requireRole(user, 'admin');
      const id = integer(body,'id',Number.MAX_SAFE_INTEGER);
      transaction(() => {
        const was = get('SELECT approved FROM professionals WHERE user_id=?', id);
        if (!run('UPDATE professionals SET approved=? WHERE user_id=?', body.approved === true ? 1 : 0, id).changes) fail(404, 'Profile unavailable.');
        if (body.approved === true && !was.approved) notices.notify(id, 'profile_approved', id);
        if (body.approved !== true) {
          closeVisits({get,all,run}, {id,role:'professional'});
          for (const { id: enquiry, family_id } of all(`SELECT e.id, r.family_id FROM enquiries e JOIN requirements r ON r.id=e.requirement_id
            WHERE e.professional_id=? AND e.status IN ('accepted','family_accepted')`, id)) {
            // Families only knew about introductions the professional had accepted.
            notices.notify(family_id, 'introduction_withdrawn', enquiry);
          }
          // Withdraw unfinished introductions so each family's request can be introduced again.
          run(`UPDATE requirements SET status='submitted' WHERE id IN (SELECT requirement_id FROM enquiries
            WHERE professional_id=? AND status IN ('requested','accepted','family_accepted'))`, id);
          run("UPDATE enquiries SET status='cancelled' WHERE professional_id=? AND status IN ('requested','accepted','family_accepted')", id);
        }
        audit(user.id, body.approved === true ? 'profile_approved' : 'profile_unapproved', id);
      });
    }
  };
}
