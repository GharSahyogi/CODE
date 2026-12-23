import { randomBytes, timingSafeEqual } from 'node:crypto';
import { fail, limitAuth, limitInvitations, setCookie } from '../http.mjs';
import { deviceLabel, digest, passwordHash } from '../auth.mjs';
import { field, validEmail } from '../validation.mjs';

export function authRoutes({ get, run, transaction, founding }) {
  async function signIn({ req, res, body, session, mobileAuth }, { register, foundingRegistration = false }) {
    limitAuth(req, body.email);
    if (foundingRegistration) limitInvitations(req);
    const email = field(body, 'email', 254).toLowerCase();
    const password = typeof body.password === 'string' ? body.password : '';
    if (!validEmail(email) || password.length > 128 || password.length < 12) fail(400, 'Use a valid email and a password of 12–128 characters.');
    let account = get('SELECT * FROM users WHERE email=?', email);
    const newToken = randomBytes(32).toString('hex');
    let enrollment;
    let registration;
    if (register) {
      const name = field(body, 'name', 80);
      if (!['family','professional'].includes(body.role)) fail(400, 'Choose an account type.');
      const hash = await passwordHash(password);
      registration = () => {
        if (!run('INSERT OR IGNORE INTO users(email,name,password,role) VALUES (?,?,?,?)', email, name, hash, body.role).changes) {
          fail(409, 'An account already exists for this email.');
        }
        account = get('SELECT * FROM users WHERE email=?', email);
        if (foundingRegistration) enrollment = founding.claim(body, account);
      };
    } else {
      const hash = await passwordHash(password, account?.password.split(':')[0] ?? 'unknown-account');
      if (!account || !timingSafeEqual(Buffer.from(hash), Buffer.from(account.password))) fail(401, 'Email or password is incorrect.');
    }
    transaction(() => {
      registration?.();
      run('DELETE FROM sessions WHERE expires<=? OR token=?', Date.now(), session ?? '');
      const now = Date.now();
      run('INSERT INTO sessions(token,user_id,expires,created_at,last_seen_at,client,device,public_id) VALUES (?,?,?,?,?,?,?,lower(hex(randomblob(8))))',
        digest(newToken), account.id, now + 604800000, now, now, mobileAuth ? 'mobile' : 'web', deviceLabel(req.headers['user-agent']));
    });
    if (mobileAuth) return { ok: true, accessToken: newToken, tokenType: 'Bearer', expiresIn: 604800 };
    setCookie(res, newToken, 604800);
    return { ok: true, ...enrollment };
  }

  return {
    'POST /api/register': ctx => signIn(ctx, { register: true }),
    'POST /api/login': ctx => signIn(ctx, { register: false }),
    // Creates the account and claims the Founding 100 invitation in one transaction.
    'POST /api/founding/register': ctx => signIn(ctx, { register: true, foundingRegistration: true }),
    'POST /api/logout': ({ res, session }) => {
      if (session) run('DELETE FROM sessions WHERE token=?', session);
      setCookie(res, '', 0);
      return { ok: true };
    }
  };
}
