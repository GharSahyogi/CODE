import { closeVisits } from './visits.mjs';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { fail, limitAuth, setCookie } from '../http.mjs';
import { passwordHash, requireRole } from '../auth.mjs';
import { categories, field, phoneNumber } from '../validation.mjs';
import { notifier } from '../notifications.mjs';
import { endAgreements } from '../business/agreements.mjs';
import { stopSharing } from '../routines.mjs';
import { indiaDate } from '../../public/agreement-terms.js';

export function accountRoutes({ db, get, all, run, audit, transaction }) {
  const signedIn = user => { if (!user) fail(401, 'Sign in to manage your account.'); };
  const notices = notifier({ get, all, run });
  const open = "('requested','accepted','family_accepted')";

  // Anonymises the account in place. Sign-in details, contact details, profile,
  // photo, sessions, codes and notifications go; requests and introductions stay
  // with the name replaced, and unfinished ones are closed.
  function anonymise(account, password) {
    const id = account.id;
    closeVisits({get,all,run}, account, true);
    // Whoever shared this professional's visits worked under the agreement that ends now.
    if (account.role === 'professional') for (const { id:enquiry } of all("SELECT id FROM enquiries WHERE professional_id=? AND status='connected' AND relief_for IS NULL", id)) stopSharing({db,get,all,run}, enquiry, indiaDate());
    endAgreements({all, run, notify:notices.notify}, account, 'The account was closed.');
    run(`UPDATE users SET email=?, name='Deleted account', password=?, email_verified_at=NULL, language=NULL, phone=NULL, phone_verified_at=NULL, link_only=0, deleted_at=? WHERE id=?`,
      `deleted-${id}@deleted.invalid`, password, new Date().toISOString(), id);
    run("UPDATE support_messages SET message='Removed after account deletion' WHERE author_id=? OR request_id IN (SELECT id FROM support_requests WHERE reporter_id=?)",id,id);
    run("UPDATE support_requests SET status='resolved',version=version+1 WHERE reporter_id=?",id);
    run('DELETE FROM professional_time_off WHERE professional_id=?', id);
    run('DELETE FROM professional_checks WHERE professional_id=?', id);
    run('DELETE FROM family_profiles WHERE user_id=?', id);
    run('DELETE FROM identities WHERE user_id=?', id);
    run('DELETE FROM attempts WHERE user_id=?', id);
    run('DELETE FROM sessions WHERE user_id=?', id);
    run('DELETE FROM verification_codes WHERE user_id=?', id);
    run('DELETE FROM notifications WHERE user_id=?', id);
    run('DELETE FROM waiting_list WHERE user_id=?', id);
    run("UPDATE feedback SET comment='' WHERE enquiry_id IN (SELECT e.id FROM enquiries e JOIN requirements r ON r.id=e.requirement_id WHERE r.family_id=?)", id);
    run('DELETE FROM people_links WHERE user_id=? OR used_by=?', id, id);
    run('DELETE FROM visit_places WHERE requirement_id IN (SELECT id FROM requirements WHERE family_id=?)', id);
    run('UPDATE founding_invitations SET mobile=NULL, locality=NULL, added_name=NULL, added_email=NULL, address=NULL, household_reference=\'\' WHERE family_id=?', id);
    if (account.role === 'family') {
      for (const item of all(`SELECT e.professional_id, e.requirement_id FROM enquiries e JOIN requirements r ON r.id=e.requirement_id
        WHERE r.family_id=? AND e.status IN ${open}`, id)) notices.notify(item.professional_id, 'request_cancelled', item.requirement_id);
      run(`UPDATE enquiries SET status='cancelled' WHERE status IN ${open} AND requirement_id IN (SELECT id FROM requirements WHERE family_id=?)`, id);
      run("UPDATE requirements SET status='cancelled' WHERE family_id=? AND status NOT IN ('connected','cancelled')", id);
      // Free-text details may hold personal information.
      run("UPDATE requirements SET details='' WHERE family_id=?", id);
    } else if (account.role === 'professional') {
      for (const item of all(`SELECT e.id, r.family_id FROM enquiries e JOIN requirements r ON r.id=e.requirement_id
        WHERE e.professional_id=? AND e.status IN ('accepted','family_accepted')`, id)) notices.notify(item.family_id, 'introduction_withdrawn', item.id);
      run(`UPDATE requirements SET status='submitted' WHERE id IN (SELECT requirement_id FROM enquiries WHERE professional_id=? AND relief_for IS NULL AND status IN ${open})`, id);
      run(`UPDATE enquiries SET status='cancelled' WHERE professional_id=? AND status IN ${open}`, id);
      run(`UPDATE professionals SET visible=0, approved=0, directory_consent_at=NULL, openings_consent_at=NULL, phone_consent_at=NULL, skills='', availability='' WHERE user_id=?`, id);
      run('DELETE FROM professional_localities WHERE professional_id=?', id);
      run('UPDATE requirements SET requested_professional_id=NULL WHERE requested_professional_id=?', id);
    }
    audit(id, 'account_deleted', id);
  }
  return {
    'GET /api/account/profile': ({ user }) => {
      requireRole(user, 'family');
      return { profile: get('SELECT birthday, language, favorite_service, photo FROM family_profiles WHERE user_id=?', user.id) || {} };
    },

    'POST /api/account/profile': ({ body, user }) => {
      requireRole(user, 'family');
      const name = field(body, 'name', 80);
      const birthday = field(body, 'birthday', 10, true);
      const language = field(body, 'language', 60, true);
      const favorite = field(body, 'favorite_service', 80, true);
      if (birthday) {
        const date = new Date(birthday + 'T00:00:00Z');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(birthday) || !Number.isFinite(date.getTime()) ||
            date.toISOString().slice(0,10) !== birthday || birthday < '1900-01-01' || date > new Date()) {
          fail(400, 'Enter a valid birthday.');
        }
      }
      if (favorite && !categories.includes(favorite)) fail(400, 'Choose a listed service.');
      const photo = body.photo;
      if (photo !== undefined && photo !== '') {
        if (typeof photo !== 'string' || photo.length > 13200 || !/^[A-Za-z0-9+/]+={0,2}$/.test(photo)) {
          fail(400, 'Choose a supported profile photo.');
        }
        const bytes = Buffer.from(photo, 'base64');
        if (bytes.length < 4 || bytes.readUInt16BE(0) !== 0xffd8 || bytes.readUInt16BE(bytes.length - 2) !== 0xffd9) {
          fail(400, 'Choose a supported profile photo.');
        }
      }
      transaction(() => {
        run('UPDATE users SET name=? WHERE id=?', name, user.id);
        run(`INSERT INTO family_profiles(user_id,birthday,language,favorite_service,photo) VALUES (?,?,?,?,coalesce(?, ''))
          ON CONFLICT(user_id) DO UPDATE SET birthday=excluded.birthday, language=excluded.language,
          favorite_service=excluded.favorite_service, photo=coalesce(?,family_profiles.photo)`,
          user.id, birthday, language, favorite, photo ?? null, photo ?? null);
        audit(user.id, 'account_profile_updated', user.id);
      });
      return { ok: true };
    },

    'POST /api/account/name': ({ body, user }) => {
      signedIn(user);
      const name = field(body, 'name', 80);
      transaction(() => {
        const renamed = get('SELECT name FROM users WHERE id=?', user.id).name !== name;
        run('UPDATE users SET name=? WHERE id=?', name, user.id);
        // These documents were matched to the old name, so the team must see them again.
        if (renamed && user.role === 'professional' &&
            run("DELETE FROM professional_checks WHERE professional_id=? AND kind IN ('identity','police') AND outcome='passed'", user.id).changes) {
          run('UPDATE professionals SET approved=0 WHERE user_id=?', user.id);
          closeVisits({get,all,run}, user);
          notices.notify(user.id, 'checks_needed', user.id);
        }
        audit(user.id, 'account_name_updated', user.id);
      });
      return { ok: true };
    },

    'POST /api/account/password': async ({ req, body, user, session }) => {
      signedIn(user);
      limitAuth(req, user.id);
      const account = get('SELECT password FROM users WHERE id=?', user.id);
      if (user.link_only) fail(409, 'Add an email first.');
      if (!user.password_set) fail(409, 'You don’t have a password yet. Ask for a code to choose one.');
      const current = typeof body.currentPassword === 'string' ? body.currentPassword : '';
      const next = typeof body.newPassword === 'string' ? body.newPassword : '';
      if (current.length > 128 || !current || next.length < 12 || next.length > 128) fail(400, 'Enter your current password and a new password of 12–128 characters.');
      const candidate = await passwordHash(current, account.password.split(':')[0]);
      if (!timingSafeEqual(Buffer.from(candidate), Buffer.from(account.password))) fail(403, 'Current password is incorrect.');
      if (current === next) fail(400, 'Choose a different new password.');
      const hash = await passwordHash(next);
      transaction(() => {
        // Recheck after asynchronous hashing so a concurrent change or logout wins.
        if (!get('SELECT token FROM sessions WHERE token=? AND expires>?', session, Date.now()) ||
            !run('UPDATE users SET password=? WHERE id=? AND password=?', hash, user.id, account.password).changes) {
          fail(409, 'Your account changed. Sign in again before retrying.');
        }
        run('DELETE FROM sessions WHERE user_id=? AND token<>?', user.id, session);
        run("DELETE FROM verification_codes WHERE user_id=? AND purpose='password_reset'", user.id);
        audit(user.id, 'account_password_changed', user.id);
      });
      return { ok: true };
    },

    'GET /api/account/sessions': ({ user, session }) => {
      signedIn(user);
      return { sessions: all(`SELECT public_id AS id, expires, created_at, last_seen_at, client, device, token=? AS current
        FROM sessions WHERE user_id=? AND expires>? ORDER BY token=? DESC, coalesce(last_seen_at,0) DESC`,
        session, user.id, Date.now(), session).map(item => ({...item, current: item.current === 1})) };
    },

    'POST /api/account/sessions/revoke': ({ body, user, session }) => {
      signedIn(user);
      const id = typeof body.id === 'string' ? body.id : '';
      if (!/^[a-f0-9]{16}$/.test(id)) fail(400, 'Choose a session.');
      transaction(() => {
        // The current session signs out with /api/logout instead.
        if (!run('DELETE FROM sessions WHERE user_id=? AND public_id=? AND token<>? AND expires>?', user.id, id, session, Date.now()).changes) {
          fail(404, 'That session has already ended.');
        }
        audit(user.id, 'account_session_revoked', user.id);
      });
      return { ok: true };
    },

    'POST /api/account/delete': async ({ req, res, body, user }) => {
      signedIn(user);
      limitAuth(req, user.id);
      if (user.role === 'admin') fail(403, 'Administrator accounts cannot be deleted here.');
      if (body.confirm !== 'DELETE') fail(400, 'Type DELETE to confirm.');
      const account = get('SELECT id, role, password FROM users WHERE id=?', user.id);
      // People who joined with a link, a number, Google or Apple may have no password to enter.
      if (!user.link_only && user.password_set) {
        const current = typeof body.password === 'string' ? body.password : '';
        if (!current || current.length > 128) fail(400, 'Enter your password.');
        const candidate = await passwordHash(current, account.password.split(':')[0]);
        if (!timingSafeEqual(Buffer.from(candidate), Buffer.from(account.password))) fail(403, 'Password is incorrect.');
      }
      // A random password nobody knows; the account can never sign in again.
      const unusable = await passwordHash(randomBytes(32).toString('hex'));
      transaction(() => {
        if (!run('UPDATE users SET id=id WHERE id=? AND password=? AND deleted_at IS NULL', account.id, account.password).changes) {
          fail(409, 'Your account changed. Sign in again before retrying.');
        }
        anonymise(account, unusable);
      });
      setCookie(res, '', 0);
      return { ok: true };
    },

    // For the team to call. An empty number removes it, and stops showing it to anyone else.
    'POST /api/account/phone': ({ body, user }) => {
      signedIn(user);
      const phone = phoneNumber(body.phone);
      transaction(() => {
        if (!phone && user.link_only && get('SELECT phone_verified_at FROM users WHERE id=?', user.id).phone_verified_at && !get('SELECT 1 FROM identities WHERE user_id=?', user.id)) {
          fail(409, 'You sign in with this number. Add an email first, or you couldn’t get back in.');
        }
        run('UPDATE users SET phone=? WHERE id=?', phone || null, user.id);
        if (!phone) {
          run('UPDATE professionals SET phone_consent_at=NULL WHERE user_id=?', user.id);
          run('UPDATE visit_places SET share_phone=0 WHERE requirement_id IN (SELECT id FROM requirements WHERE family_id=?)', user.id);
        }
        audit(user.id, phone ? 'account_phone_saved' : 'account_phone_removed', user.id);
      });
      return { ok: true };
    },

    // The language for screens, emails and notifications. Administrators work in English.
    'POST /api/account/language': ({ body, user }) => {
      signedIn(user);
      if (user.role === 'admin') fail(403, 'This action is unavailable for your account.');
      if (!['en', 'hi'].includes(body.language)) fail(400, 'Choose Hindi or English.');
      transaction(() => {
        run('UPDATE users SET language=? WHERE id=?', body.language, user.id);
        audit(user.id, 'account_language_updated', user.id);
      });
      return { ok: true };
    },

    'POST /api/account/email-notifications': ({ body, user }) => {
      signedIn(user);
      if (typeof body.enabled !== 'boolean') fail(400, 'Choose whether to receive update emails.');
      transaction(() => {
        run('UPDATE users SET email_notifications=? WHERE id=?', body.enabled ? 1 : 0, user.id);
        // Turning emails off also stops any that are still waiting to be sent.
        if (!body.enabled) run(`UPDATE email_outbox SET failed_at=?, last_error='Recipient opted out.' WHERE sent_at IS NULL AND failed_at IS NULL
          AND notification_id IN (SELECT id FROM notifications WHERE user_id=?)`, Date.now(), user.id);
        audit(user.id, body.enabled ? 'account_update_emails_on' : 'account_update_emails_off', user.id);
      });
      return { ok: true };
    },

    'POST /api/account/revoke-sessions': ({ user, session }) => {
      signedIn(user);
      transaction(() => {
        run('DELETE FROM sessions WHERE user_id=? AND token<>?', user.id, session);
        audit(user.id, 'account_sessions_revoked', user.id);
      });
      return { ok: true };
    }
  };
}
