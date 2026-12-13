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
// A coarse label such as "Chrome on Android". The raw user agent is not stored.
export function deviceLabel(agent) {
  const ua = typeof agent === 'string' ? agent.slice(0, 512) : '';
  const browser = [['Edg/','Edge'],['OPR/','Opera'],['SamsungBrowser','Samsung Internet'],['Firefox/','Firefox'],
    ['Chrome/','Chrome'],['Safari/','Safari']].find(([token]) => ua.includes(token))?.[1];
  const system = [['Android','Android'],['iPhone','iPhone'],['iPad','iPad'],['Windows','Windows'],
    ['Mac OS X','Mac'],['CrOS','ChromeOS'],['Linux','Linux']].find(([token]) => ua.includes(token))?.[1];
  if (browser && system) return browser + ' on ' + system;
  return browser || system || 'Unknown device';
}

const seenInterval = 5 * 60_000;
export function authenticate(req, { get, run }) {
  const authorization = req.headers.authorization;
  if (authorization && !/^Bearer [a-f0-9]{64}$/.test(authorization)) fail(401, 'Invalid session token.');
  const token = authorization ? authorization.slice(7) : req.headers.cookie?.match(/(?:^|;\s*)gs_session=([a-f0-9]{64})(?:;|$)/)?.[1];
  const session = token && digest(token);
  const now = Date.now();
  const row = session && get(`SELECT u.id,u.name,u.email,u.role,u.email_verified_at IS NOT NULL AS email_verified, u.email_notifications,
    s.last_seen_at FROM users u JOIN sessions s ON s.user_id=u.id WHERE s.token=? AND s.expires>?`, session, now);
  if (!row) return { session, user: undefined };
  const { last_seen_at: seen, ...user } = row;
  // Recorded at most every few minutes so ordinary requests stay read-only.
  if (run && !(seen > now - seenInterval)) run('UPDATE sessions SET last_seen_at=? WHERE token=?', now, session);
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
