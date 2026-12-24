// Administrator accounts: invitations, removal, and the optional emailed code at sign-in.
import { randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { digest, passwordHash, requireRole, startSession, verifyPassword } from '../auth.mjs';
import { fail, limitAuth, limitInvitations } from '../http.mjs';
import { field, integer, validEmail } from '../validation.mjs';

const hour = 3_600_000;
export const invitationHours = 48;
export const codeMinutes = 10;
export const wrongCodesPerDay = 20;
const recoveryCodes = 8;
const sendsPerHour = 10;
const badCode = 'That code is incorrect or has expired. Sign in again to get a new one.';

export function signInCodes({ get, run, transaction, audit, delivery, now = Date.now, report = () => {} }) {
  // In memory: one instance serves the site. Recovery codes keep working when either limit is reached.
  const events = new Map();
  function allow(key, limit, period) {
    const recent = (events.get(key) ?? []).filter(time => time > now() - period);
    events.set(key, recent);
    return recent.length < limit;
  }
  const record = key => events.get(key)?.push(now()) ?? events.set(key, [now()]);

  return {
    // Called once the password is known to be right. The code is only stored if it was delivered.
    async challenge(account) {
      const token = randomBytes(32).toString('hex');
      const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
      let delivered = false;
      if (allow('send ' + account.id, sendsPerHour, hour)) {
        record('send ' + account.id);
        try {
          await delivery.send({ channel:'email', to:account.email, purpose:'sign_in', code, minutes:codeMinutes });
          delivered = true;
        } catch (error) { void report(error, 'sign-in code email'); }
      }
      transaction(() => {
        run('DELETE FROM sign_in_challenges WHERE expires<=?', now());
        run('INSERT INTO sign_in_challenges(token_hash,user_id,code_hash,expires) VALUES (?,?,?,?)',
          digest(token), account.id, delivered ? digest(token + code) : null, now() + codeMinutes * 60_000);
      });
      return { ok:true, codeRequired:true, challenge:token, delivered };
    },
    // Returns the account, or stops with the same message whatever was wrong.
    redeem(body) {
      const token = typeof body.challenge === 'string' ? body.challenge : '';
      const code = typeof body.code === 'string' ? body.code.replace(/[\s-]/g, '').toLowerCase() : '';
      const account = transaction(() => {
        const row = get(`SELECT c.*, u.id AS account FROM sign_in_challenges c JOIN users u ON u.id=c.user_id
          WHERE c.token_hash=? AND c.expires>? AND u.deleted_at IS NULL`, digest(token), now());
        if (!row) return null;
        const key = 'wrong ' + row.user_id;
        let valid = false;
        if (/^\d{6}$/.test(code)) {
          valid = Boolean(row.code_hash) && row.attempts < 5 && allow(key, wrongCodesPerDay, 24 * hour) &&
            timingSafeEqual(Buffer.from(row.code_hash), Buffer.from(digest(token + code)));
          if (!valid) {
            record(key);
            run('UPDATE sign_in_challenges SET attempts=attempts+1 WHERE token_hash=?', row.token_hash);
          }
        } else if (/^[a-z2-7]{10}$/.test(code)) {
          valid = run('DELETE FROM recovery_codes WHERE user_id=? AND code_hash=?', row.user_id, digest(code)).changes === 1;
          if (valid) audit(row.user_id, 'recovery_code_used', row.user_id);
        }
        if (!valid) return null;
        run('DELETE FROM sign_in_challenges WHERE user_id=?', row.user_id);
        return get('SELECT * FROM users WHERE id=?', row.user_id);
      });
      if (!account) fail(401, badCode);
      return account;
    }
  };
}

const letters = 'abcdefghijklmnopqrstuvwxyz234567';
const recoveryCode = () => Array.from(randomBytes(10), byte => letters[byte % 32]).join('');

export function teamRoutes(deps) {
  const { get, all, run, transaction, audit, codes, now = Date.now, origin = process.env.PUBLIC_ORIGIN || 'https://gharsahyogi.in' } = deps;
  const pending = 'used_by IS NULL AND revoked_at IS NULL AND expires>?';
  function removeCodes(id) {
    run('UPDATE users SET sign_in_code=0 WHERE id=?', id);
    run('DELETE FROM recovery_codes WHERE user_id=?', id);
    run('DELETE FROM sign_in_challenges WHERE user_id=?', id);
  }

  return {
    'POST /api/login/code': ctx => {
      limitAuth(ctx.req, 'code');
      const account = codes.redeem(ctx.body);
      return startSession(deps, ctx, account);
    },

    'POST /api/account/sign-in-code': async ({ req, body, user }) => {
      requireRole(user, 'admin');
      limitAuth(req, user.id);
      if (typeof body.enabled !== 'boolean') fail(400, 'Choose whether to use sign-in codes.');
      await verifyPassword(get, user.id, body.password);
      if (body.enabled && !user.email_verified) fail(409, 'Verify your email first, so the codes reach you.');
      const fresh = body.enabled ? Array.from({ length:recoveryCodes }, recoveryCode) : [];
      transaction(() => {
        removeCodes(user.id);
        if (body.enabled) run('UPDATE users SET sign_in_code=1 WHERE id=?', user.id);
        for (const code of fresh) run('INSERT INTO recovery_codes(user_id,code_hash) VALUES (?,?)', user.id, digest(code));
        audit(user.id, body.enabled ? 'sign_in_code_on' : 'sign_in_code_off', user.id);
      });
      return body.enabled ? { ok:true, recoveryCodes:fresh.map(code => code.slice(0, 5) + '-' + code.slice(5)) } : { ok:true };
    },

    'POST /api/admin/team': ({ user }) => {
      requireRole(user, 'admin');
      return {
        members: all(`SELECT u.id,u.name,u.email,u.sign_in_code,u.email_verified_at IS NOT NULL AS email_verified,
          (SELECT max(coalesce(s.last_seen_at,s.created_at)) FROM sessions s WHERE s.user_id=u.id) AS last_seen_at
          FROM users u WHERE u.role='admin' AND u.deleted_at IS NULL ORDER BY u.id`).map(item => ({ ...item, you:item.id === user.id })),
        invitations: all(`SELECT i.id,i.email,i.expires,u.name AS invited_by FROM team_invitations i JOIN users u ON u.id=i.created_by
          WHERE ${pending} ORDER BY i.id DESC`, now())
      };
    },

    // The link is shown once to copy and send. Only its hash is stored.
    'POST /api/admin/team/invite': ({ body, user }) => {
      requireRole(user, 'admin');
      const email = field(body, 'email', 254).toLowerCase();
      if (!validEmail(email)) fail(400, 'Enter a valid email.');
      const token = randomBytes(32).toString('hex');
      transaction(() => {
        if (get('SELECT 1 FROM users WHERE email=?', email)) fail(409, 'An account already uses this email. Invite a different address for team work.');
        run('UPDATE team_invitations SET revoked_at=? WHERE email=? AND used_by IS NULL AND revoked_at IS NULL', now(), email);
        const { lastInsertRowid } = run('INSERT INTO team_invitations(token_hash,email,expires,created_by) VALUES (?,?,?,?)',
          digest(token), email, now() + invitationHours * hour, user.id);
        audit(user.id, 'team_invited', Number(lastInsertRowid));
      });
      return { ok:true, link:new URL('/#team=' + token, origin).href, hours:invitationHours };
    },

    'POST /api/admin/team/revoke': ({ body, user }) => {
      requireRole(user, 'admin');
      const id = integer(body, 'id', Number.MAX_SAFE_INTEGER);
      transaction(() => {
        if (!run(`UPDATE team_invitations SET revoked_at=? WHERE id=? AND ${pending}`, now(), id, now()).changes) fail(409, 'This invitation is no longer open.');
        audit(user.id, 'team_invitation_revoked', id);
      });
    },

    'POST /api/team/join': async ({ req, body }) => {
      limitInvitations(req);
      const token = typeof body.token === 'string' && /^[a-f0-9]{64}$/.test(body.token) ? digest(body.token) : '';
      const name = field(body, 'name', 80);
      const password = typeof body.password === 'string' ? body.password : '';
      if (password.length < 12 || password.length > 128) fail(400, 'Choose a password of 12–128 characters.');
      const hash = await passwordHash(password);
      transaction(() => {
        const invitation = get(`SELECT * FROM team_invitations WHERE token_hash=? AND ${pending}`, token, now());
        if (!invitation) fail(404, 'This invitation has expired or was already used. Ask for a new one.');
        if (get('SELECT 1 FROM users WHERE email=?', invitation.email)) fail(409, 'An account already uses this email.');
        const id = Number(run("INSERT INTO users(email,name,password,role) VALUES (?,?,?,'admin')", invitation.email, name, hash).lastInsertRowid);
        run('UPDATE team_invitations SET used_by=? WHERE id=?', id, invitation.id);
        audit(id, 'team_joined', id);
      });
    },

    // Keeps the name, so the history of who did what still reads correctly.
    'POST /api/admin/team/remove': async ({ body, user }) => {
      requireRole(user, 'admin');
      const id = integer(body, 'id', Number.MAX_SAFE_INTEGER);
      if (id === user.id) fail(400, 'Ask another administrator to remove you.');
      const unusable = await passwordHash(randomBytes(32).toString('hex'));
      transaction(() => {
        if (!run(`UPDATE users SET email=?,password=?,deleted_at=?,email_verified_at=NULL WHERE id=? AND role='admin' AND deleted_at IS NULL`,
          `removed-${id}@deleted.invalid`, unusable, new Date(now()).toISOString(), id).changes) fail(404, 'Administrator unavailable.');
        removeCodes(id);
        // Links they sent out stop working too.
        run('UPDATE team_invitations SET revoked_at=? WHERE created_by=? AND used_by IS NULL AND revoked_at IS NULL', now(), id);
        for (const table of ['sessions', 'verification_codes', 'notifications']) run(`DELETE FROM ${table} WHERE user_id=?`, id);
        audit(user.id, 'team_removed', id);
      });
    },

    // For a colleague who has lost both their email and their recovery codes.
    'POST /api/admin/team/reset-code': ({ body, user }) => {
      requireRole(user, 'admin');
      const id = integer(body, 'id', Number.MAX_SAFE_INTEGER);
      if (id === user.id) fail(400, 'Change your own sign-in code in Account settings.');
      transaction(() => {
        if (!get("SELECT 1 FROM users WHERE id=? AND role='admin' AND deleted_at IS NULL AND sign_in_code=1", id)) fail(409, 'Sign-in codes are already off for this person.');
        removeCodes(id);
        audit(user.id, 'team_sign_in_code_off', id);
      });
    }
  };
}
