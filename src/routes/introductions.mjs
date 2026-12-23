// Introduction workflow: admin introduces -> professional accepts/declines ->
// family accepts/declines -> admin connects.
import { profileMatches, withAreas } from '../areas.mjs';
import { fail } from '../http.mjs';
import { requireRole } from '../auth.mjs';
import { integer } from '../validation.mjs';
import { missingChecks } from '../checks.mjs';
import { notifier } from '../notifications.mjs';

const active = new Set(['submitted', 'declined']);

export function introductionRoutes({ db, get, all, run, audit, transaction }) {
  const notices = notifier({ get, all, run });
  function advance({ body, user }, connecting) {
    requireRole(user, connecting ? 'admin' : 'professional');
    const id = integer(body,'id',Number.MAX_SAFE_INTEGER);
    const next = connecting ? 'connected' : body.status;
    if (!connecting && !['accepted','declined'].includes(next)) fail(400, 'Choose accept or decline.');
    transaction(() => {
      const enquiry = get('SELECT * FROM enquiries WHERE id=?', id);
      if (!enquiry || (!connecting && enquiry.professional_id !== user.id)) fail(404, 'Introduction unavailable.');
      if (enquiry.status !== (connecting ? 'family_accepted' : 'requested')) fail(409, 'This introduction has already changed.');
      // Checks can expire, or a name can change, after the introduction was made.
      if (connecting && missingChecks(all, enquiry.professional_id).length) fail(409, 'Finish this professional’s checks before connecting them with the family.');
      run('UPDATE enquiries SET status=? WHERE id=?', next, id);
      run('UPDATE requirements SET status=? WHERE id=?', next, enquiry.requirement_id);
      audit(user.id, 'introduction_' + next, id);
      const { family, professional } = notices.parties(id);
      if (connecting) {
        notices.notify(family, 'introduction_connected', id);
        notices.notify(professional, 'introduction_connected', id);
      } else notices.notify(family, 'introduction_' + next, id);
    });
  }

  return {
    'POST /api/admin/introduce': ({ body, user }) => {
      requireRole(user, 'admin');
      const id = integer(body,'id',Number.MAX_SAFE_INTEGER);
      transaction(() => {
        const requirement = get('SELECT * FROM requirements WHERE id=?', id);
        const profile = withAreas(db, all('SELECT * FROM professionals WHERE user_id=?', integer(body,'professional',Number.MAX_SAFE_INTEGER)))[0];
        if (!requirement || !active.has(requirement.status)) fail(409, 'This request cannot receive a new introduction.');
        if (!profile?.approved || !profile.visible || profile.category !== requirement.category ||
            !profileMatches(profile, requirement)) {
          fail(409, 'Choose an approved, available profile in the same service and locality, with overlapping availability.');
        }
        const result = run('INSERT INTO enquiries(requirement_id,professional_id) VALUES (?,?)', id, profile.user_id);
        run("UPDATE requirements SET status='requested' WHERE id=?", id);
        audit(user.id,'introduction_requested',result.lastInsertRowid);
        notices.notify(profile.user_id, 'introduction_requested', Number(result.lastInsertRowid));
      });
    },

    'POST /api/enquiries/respond': ctx => advance(ctx, false),

    'POST /api/family/respond': ({ body, user }) => {
      requireRole(user, 'family');
      const id = integer(body,'id',Number.MAX_SAFE_INTEGER);
      if (!['accepted','declined'].includes(body.status)) fail(400, 'Choose whether to continue with this introduction.');
      transaction(() => {
        const enquiry = get(`SELECT e.* FROM enquiries e JOIN requirements r ON r.id=e.requirement_id
          WHERE e.id=? AND r.family_id=?`, id, user.id);
        if (!enquiry || enquiry.status !== 'accepted') fail(409, 'This introduction is no longer awaiting your decision.');
        const next = body.status === 'accepted' ? 'family_accepted' : 'declined';
        run('UPDATE enquiries SET status=? WHERE id=?', next, id);
        run('UPDATE requirements SET status=? WHERE id=?', next, enquiry.requirement_id);
        audit(user.id, 'introduction_family_' + body.status, id);
        if (next === 'family_accepted') {
          notices.admins('family_accepted', id);
          notices.notify(enquiry.professional_id, 'family_accepted_professional', id);
        } else notices.notify(enquiry.professional_id, 'family_declined', id);
      });
    },

    'POST /api/admin/connect': ctx => advance(ctx, true)
  };
}
