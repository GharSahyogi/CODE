// Links for people who don't use email. The team makes one and sends it, usually on WhatsApp. It works once.
// The person agrees to our terms themselves when they open it, and then stays signed in on that phone.
// Someone who loses their phone gets a new link, which signs the old phone out.
import { randomBytes } from 'node:crypto';
import { digest, passwordHash, requireRole, startSession } from '../auth.mjs';
import { fail, limitAuth, limitInvitations } from '../http.mjs';
import { field, phoneNumber, recordId, validEmail } from '../validation.mjs';
import { acceptPolicies } from './policies.mjs';

const hour = 3_600_000;
export const joinDays = 7;
export const signInHours = 24;
const pageSize = 25;
const open = 'l.used_at IS NULL AND l.revoked_at IS NULL AND l.expires>?';

export function peopleRoutes(deps) {
  const { get, all, run, transaction, audit, now = Date.now, origin = process.env.PUBLIC_ORIGIN || 'https://gharsahyogi.in' } = deps;
  const link = (token, language) => new URL(`/${language === 'hi' ? '?lang=hi' : ''}#join=${token}`, origin).href;
  function make({ role, name, phone, language, user_id = null }, expires, admin) {
    const token = randomBytes(32).toString('hex');
    const { lastInsertRowid } = run('INSERT INTO people_links(token_hash,role,name,phone,language,user_id,expires,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?)',
      digest(token), role, name, phone, language, user_id, expires, admin.id, now());
    return { id:Number(lastInsertRowid), token };
  }
  const find = body => {
    const token = typeof body.token === 'string' && /^[a-f0-9]{64}$/.test(body.token) ? digest(body.token) : '';
    const row = get(`SELECT l.* FROM people_links l WHERE l.token_hash=? AND ${open}`, token, now());
    if (!row) fail(404, 'This link has expired or was already used. Ask our team for a new one.');
    return row;
  };
  const use = (row, person) => { if (!run('UPDATE people_links SET used_at=?,used_by=? WHERE id=? AND used_at IS NULL', now(), person, row.id).changes) fail(404, 'This link has expired or was already used. Ask our team for a new one.'); };

  return {
    'POST /api/admin/people': ({ body, user }) => {
      requireRole(user, 'admin');
      const search = field(body, 'search', 80, true).toLocaleLowerCase('en-IN');
      const pattern = '%' + search.replace(/[\\%_]/g, match => '\\' + match) + '%';
      const people = all(`SELECT u.id,u.name,u.role,u.phone,u.language,(SELECT max(coalesce(s.last_seen_at,s.created_at)) FROM sessions s WHERE s.user_id=u.id) AS last_seen_at
        FROM users u WHERE u.link_only=1 AND u.deleted_at IS NULL AND (lower(u.name) LIKE ? ESCAPE '\\' OR coalesce(u.phone,'') LIKE ? ESCAPE '\\') ORDER BY u.id DESC LIMIT ?`,
        pattern, search ? pattern.replace(/\s/g, '') : '%', pageSize + 1);
      return { search, people:people.slice(0, pageSize), more:people.length > pageSize,
        waiting:all(`SELECT l.id,l.role,l.name,l.phone,l.expires,l.user_id IS NOT NULL AS sign_in,u.name AS made_by FROM people_links l JOIN users u ON u.id=l.created_by WHERE ${open} ORDER BY l.id DESC LIMIT 100`, now()) };
    },

    // The link is shown once to copy and send. Only its hash is stored.
    'POST /api/admin/people/invite': ({ body, user }) => {
      requireRole(user, 'admin');
      if (!['family', 'professional'].includes(body.role)) fail(400, 'Choose an account type.');
      const person = { role:body.role, name:field(body, 'name', 80), phone:phoneNumber(body.phone, { required:true }), language:body.language === 'hi' ? 'hi' : 'en' };
      return transaction(() => {
        // Sending a second link to the same person replaces the first.
        run('UPDATE people_links SET revoked_at=? WHERE phone=? AND role=? AND user_id IS NULL AND used_at IS NULL AND revoked_at IS NULL', now(), person.phone, person.role);
        const { id, token } = make(person, now() + joinDays * 24 * hour, user);
        audit(user.id, 'person_invited', id);
        return { ok:true, link:link(token, person.language), name:person.name, language:person.language, days:joinDays };
      });
    },

    // Only for accounts without an email. Everyone else can reset their own password.
    'POST /api/admin/people/sign-in-link': ({ body, user }) => {
      requireRole(user, 'admin');
      const id = recordId(body);
      return transaction(() => {
        const person = get('SELECT id AS user_id,role,name,phone,language FROM users WHERE id=? AND link_only=1 AND deleted_at IS NULL', id);
        if (!person) fail(404, 'This person signs in with their own email and password.');
        run('UPDATE people_links SET revoked_at=? WHERE user_id=? AND used_at IS NULL AND revoked_at IS NULL', now(), id);
        const { token } = make({ ...person, phone:person.phone ?? '', language:person.language ?? 'en' }, now() + signInHours * hour, user);
        audit(user.id, 'sign_in_link_made', id);
        return { ok:true, link:link(token, person.language), name:person.name, language:person.language ?? 'en', hours:signInHours };
      });
    },

    'POST /api/admin/people/revoke': ({ body, user }) => {
      requireRole(user, 'admin');
      const id = recordId(body);
      transaction(() => {
        if (!run('UPDATE people_links SET revoked_at=? WHERE id=? AND used_at IS NULL AND revoked_at IS NULL AND expires>?', now(), id, now()).changes) fail(409, 'This link is no longer open.');
        audit(user.id, 'person_link_cancelled', id);
      });
    },

    // What the link is for. Nothing changes until the person agrees.
    'POST /api/people/open': ({ req, body }) => {
      limitInvitations(req);
      const { role, name, user_id } = find(body);
      return { kind:user_id ? 'sign_in' : 'join', role, name };
    },

    'POST /api/people/join': async ctx => {
      const { req, body } = ctx;
      limitInvitations(req);
      if (find(body).user_id) fail(400, 'Use this link to sign in.');
      const name = field(body, 'name', 80);
      if (body.consent !== true) fail(400, 'Please agree before we create your account.');
      // Nobody knows this password. The account is reached only through links until its owner adds an email.
      const unusable = await passwordHash(randomBytes(32).toString('hex'));
      return startSession(deps, ctx, null, () => {
        const row = find(body);
        const id = Number(run('INSERT INTO users(email,name,password,role,phone,language,link_only) VALUES (?,?,?,?,?,?,1)',
          `${randomBytes(16).toString('hex')}@no-email.invalid`, name, unusable, row.role, row.phone, row.language).lastInsertRowid);
        use(row, id);
        acceptPolicies(deps, id, body.policies, now());
        audit(id, 'person_joined', id);
        return get('SELECT * FROM users WHERE id=?', id);
      });
    },

    'POST /api/people/sign-in': ctx => {
      limitInvitations(ctx.req);
      return startSession(deps, ctx, null, () => {
        const row = find(ctx.body);
        const account = row.user_id && get('SELECT * FROM users WHERE id=? AND link_only=1 AND deleted_at IS NULL', row.user_id);
        if (!account) fail(400, 'This link has expired or was already used. Ask our team for a new one.');
        use(row, account.id);
        // The old phone may be lost.
        run('DELETE FROM sessions WHERE user_id=?', account.id);
        audit(account.id, 'signed_in_with_link', account.id);
        return account;
      });
    },

    // Lets someone who joined with a link sign in for themselves from now on.
    'POST /api/account/email/add': async ({ req, body, user, session }) => {
      if (!user) fail(401, 'Sign in to manage your account.');
      limitAuth(req, user.id);
      const email = field(body, 'email', 254).toLowerCase();
      const password = typeof body.password === 'string' ? body.password : '';
      if (!validEmail(email) || password.length < 12 || password.length > 128) fail(400, 'Use a valid email and a password of 12–128 characters.');
      const hash = await passwordHash(password);
      transaction(() => {
        if (get('SELECT 1 FROM users WHERE email=?', email)) fail(409, 'An account already exists for this email.');
        if (!run('UPDATE users SET email=?,password=?,password_set=1,link_only=0 WHERE id=? AND link_only=1 AND deleted_at IS NULL', email, hash, user.id).changes) fail(409, 'Your account already has an email.');
        run('UPDATE people_links SET revoked_at=? WHERE user_id=? AND used_at IS NULL AND revoked_at IS NULL', now(), user.id);
        run('DELETE FROM sessions WHERE user_id=? AND token<>?', user.id, session);
        audit(user.id, 'account_email_added', user.id);
      });
    }
  };
}
// Invitations hold a name and number, so they are not kept once they are of no use.
export const prunePeopleLinks = ({ run }, now = Date.now()) => run('DELETE FROM people_links WHERE expires<?', now - 30 * 24 * hour);
