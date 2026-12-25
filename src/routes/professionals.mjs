import { closeVisits } from './visits.mjs';
import { missingChecks, withdrawApproval } from '../checks.mjs';
import { fail } from '../http.mjs';
import { requireRole } from '../auth.mjs';
import { notifier } from '../notifications.mjs';
import { category, field, integer, phoneNumber, rateUnit } from '../validation.mjs';
import { profileArea, storeProfileArea } from '../areas.mjs';

export function professionalRoutes({ db, get, all, run, audit, transaction, settings }) {
  const notices = notifier({ get, all, run });
  return {
    'POST /api/profile': ({ body, user }) => {
      requireRole(user, 'professional');
      if (body.consent !== true) fail(400, 'Consent is required to save your profile.');
      const area = profileArea(body);
      const phone = phoneNumber(body.phone);
      if (!phone && !user.phone && settings.read('booking').phone) fail(400, 'Add a mobile number, so our team can call you.');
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
        if (phone) run('UPDATE users SET phone=? WHERE id=?', phone, user.id);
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
        if (!was) fail(404, 'Profile unavailable.');
        if (body.approved === true) {
          const missing = missingChecks(all, id);
          if (missing.length) fail(409, 'Finish these checks first: ' + missing.map(check => check.name.toLowerCase()).join(', ') + '.');
          run('UPDATE professionals SET approved=1 WHERE user_id=?', id);
          if (!was.approved) notices.notify(id, 'profile_approved', id);
        } else withdrawApproval({get,all,run}, id);
        audit(user.id, body.approved === true ? 'profile_approved' : 'profile_unapproved', id);
      });
    }
  };
}
