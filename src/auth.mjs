import { createHash, randomBytes, scrypt } from 'node:crypto';
import { promisify } from 'node:util';
import { fail } from './http.mjs';
import { validEmail } from './validation.mjs';

const derive = promisify(scrypt);
export async function passwordHash(password, salt = randomBytes(16).toString('hex')) {
  return salt + ':' + (await derive(password, salt, 64)).toString('hex');
}
export const digest = value => createHash('sha256').update(value).digest('hex');

// Resolves the bearer token (native clients) or session cookie (web) to a user.
export function authenticate(req, { get }) {
  const authorization = req.headers.authorization;
  if (authorization && !/^Bearer [a-f0-9]{64}$/.test(authorization)) fail(401, 'Invalid session token.');
  const token = authorization ? authorization.slice(7) : req.headers.cookie?.match(/(?:^|;\s*)gs_session=([a-f0-9]{64})(?:;|$)/)?.[1];
  const session = token && digest(token);
  const user = session && get(`SELECT u.id,u.name,u.email,u.role,u.email_verified_at IS NOT NULL AS email_verified FROM users u
    JOIN sessions s ON s.user_id=u.id WHERE s.token=? AND s.expires>?`, session, Date.now());
  return { session, user };
}

export function requireRole(user, role) {
  if (!user) fail(401, 'Sign in to continue.');
  if (user.role !== role) fail(403, 'This action is unavailable for your account.');
}

export async function bootstrapAdmin({ get, run }, env = process.env) {
  const adminEmail = env.ADMIN_EMAIL?.trim().toLowerCase();
  if (adminEmail && !get("SELECT id FROM users WHERE role='admin'")) {
    if (!validEmail(adminEmail) || (env.ADMIN_PASSWORD?.length ?? 0) < 12) {
      throw new Error('Set a valid ADMIN_EMAIL and an ADMIN_PASSWORD of at least 12 characters.');
    }
    run("INSERT INTO users(email,name,password,role) VALUES (?,'Pilot administrator',?,'admin')",
      adminEmail, await passwordHash(env.ADMIN_PASSWORD));
  }
}
