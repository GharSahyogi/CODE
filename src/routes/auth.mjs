import { timingSafeEqual } from 'node:crypto';
import { fail, limitAuth, limitInvitations, setCookie } from '../http.mjs';
import { passwordHash, startSession } from '../auth.mjs';
import { field, validEmail } from '../validation.mjs';
import { acceptPolicies } from '../business/policies.mjs';

export function authRoutes(deps) {
  const { get, run, founding, codes } = deps;
  async function signIn(ctx, { register, foundingRegistration = false }) {
    const { req, body, mobileAuth } = ctx;
    limitAuth(req, body.email);
    if (foundingRegistration) limitInvitations(req);
    const email = field(body, 'email', 254).toLowerCase();
    const password = typeof body.password === 'string' ? body.password : '';
    if (!validEmail(email) || password.length > 128 || password.length < 12) fail(400, 'Use a valid email and a password of 12–128 characters.');
    let account = get('SELECT * FROM users WHERE email=?', email);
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
        acceptPolicies(deps, account.id, body.policies, Date.now());
        return account;
      };
    } else {
      const hash = await passwordHash(password, account?.password.split(':')[0] ?? 'unknown-account');
      if (!account || !timingSafeEqual(Buffer.from(hash), Buffer.from(account.password))) fail(401, 'Email or password is incorrect.');
      if (account.sign_in_code) {
        if (mobileAuth) fail(403, 'This account uses sign-in codes. Sign in on the website.');
        return codes.challenge(account);
      }
    }
    return { ...startSession(deps, ctx, account, registration), ...enrollment };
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
