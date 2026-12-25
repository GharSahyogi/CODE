import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { fail, setCookie } from './http.mjs';
import { validEmail } from './validation.mjs';

const derive = promisify(scrypt);
export async function passwordHash(password, salt = randomBytes(16).toString('hex')) {
  return salt + ':' + (await derive(password, salt, 64)).toString('hex');
}
// Stops unless this is the signed-in person's own password.
export async function verifyPassword(get, id, value) {
  const password = typeof value === 'string' ? value : '';
  if (!password || password.length > 128) fail(400, 'Enter your password.');
  const account = get('SELECT password FROM users WHERE id=? AND deleted_at IS NULL', id);
  const candidate = await passwordHash(password, account?.password.split(':')[0]);
  if (!account || !timingSafeEqual(Buffer.from(candidate), Buffer.from(account.password))) fail(403, 'Password is incorrect.');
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

// The email to show for an account. People who joined with a link have none.
export const emailOf = alias => `CASE WHEN ${alias}.link_only=1 THEN '' ELSE ${alias}.email END`;

// Signs an account in on this device. prepare runs in the same transaction, for new accounts.
const day = 86_400_000;
const sessionSeconds = 604800;
// Someone who joined with a link can't sign in again by themselves, so their phone stays signed in for longer.
const lasts = account => account.link_only ? 90 * 86_400 : sessionSeconds;
export function startSession({ run, transaction }, { req, res, session, mobileAuth }, account, prepare) {
  const token = randomBytes(32).toString('hex');
  transaction(() => {
    account = prepare?.() ?? account;
    const now = Date.now();
    run('DELETE FROM sessions WHERE expires<=? OR token=?', now, session ?? '');
    run('INSERT INTO sessions(token,user_id,expires,created_at,last_seen_at,client,device,public_id) VALUES (?,?,?,?,?,?,?,lower(hex(randomblob(8))))',
      digest(token), account.id, now + lasts(account) * 1000, now, now, mobileAuth ? 'mobile' : 'web', deviceLabel(req.headers['user-agent']));
  });
  if (mobileAuth) return { ok: true, accessToken: token, tokenType: 'Bearer', expiresIn: lasts(account) };
  setCookie(res, token, lasts(account));
  return { ok: true };
}

// Keeps families and professionals signed in while they use the site at least once a week, for up to 90 days.
// Administrators still sign in every week.
export function renewSession({ get, run }, { req, res, user, session }, now = Date.now()) {
  const token = req.headers.cookie?.match(/(?:^|;\s*)gs_session=([a-f0-9]{64})(?:;|$)/)?.[1];
  if (!user || user.role === 'admin' || req.headers.authorization || !token) return;
  const { expires, created_at: created } = get('SELECT expires,created_at FROM sessions WHERE token=?', session);
  const until = Math.min(now + lasts(user) * 1000, (created ?? 0) + (user.link_only ? 365 : 90) * day);
  if (until - expires < day) return;
  run('UPDATE sessions SET expires=? WHERE token=?', until, session);
  setCookie(res, token, Math.floor((until - now) / 1000));
}

const seenInterval = 5 * 60_000;
export function authenticate(req, { get, run }) {
  const authorization = req.headers.authorization;
  if (authorization && !/^Bearer [a-f0-9]{64}$/.test(authorization)) fail(401, 'Invalid session token.');
  const token = authorization ? authorization.slice(7) : req.headers.cookie?.match(/(?:^|;\s*)gs_session=([a-f0-9]{64})(?:;|$)/)?.[1];
  const session = token && digest(token);
  const now = Date.now();
  const row = session && get(`SELECT u.id,u.name,${emailOf('u')} AS email,u.role,u.email_verified_at IS NOT NULL AS email_verified, u.email_notifications,
    u.sign_in_code, u.language, u.phone, u.link_only, u.password_set, s.last_seen_at FROM users u JOIN sessions s ON s.user_id=u.id WHERE s.token=? AND s.expires>?`, session, now);
  if (!row) return { session, user: undefined };
  const { last_seen_at: seen, ...user } = row;
  // Recorded at most every few minutes so ordinary requests stay read-only.
  if (run && !(seen > now - seenInterval)) {
    run('UPDATE sessions SET last_seen_at=? WHERE token=?', now, session);
    // Shows that a number used for signing in is still theirs.
    run('UPDATE users SET phone_active_at=? WHERE id=? AND phone_verified_at IS NOT NULL', now, user.id);
  }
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

// The way back in when email isn't working. Whoever runs the server sets ADMIN_RESET to any new word, and at the next
// start the ADMIN_EMAIL administrator gets ADMIN_PASSWORD (README: Locked out). Each word works once, so a restart
// never repeats it. Returns what to write in the log. It never stops the site from starting.
export async function resetAdmin({ get, run, transaction, audit }, env = process.env, now = Date.now) {
  const word = env.ADMIN_RESET?.trim();
  if (!word) return null;
  const done = get("SELECT value FROM settings WHERE key='admin_reset'");
  if (done && JSON.parse(done.value).word === digest(word)) return 'ADMIN_RESET was already used. Remove it, or set a new word to reset again.';
  const email = env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = env.ADMIN_PASSWORD ?? '';
  if (!validEmail(email) || password.length < 12 || password.length > 128) return 'ADMIN_RESET did nothing: set a valid ADMIN_EMAIL and an ADMIN_PASSWORD of 12–128 characters.';
  const hash = await passwordHash(password);
  return transaction(() => {
    const account = get('SELECT id,role FROM users WHERE email=?', email);
    if (account && account.role !== 'admin') return 'ADMIN_RESET did nothing: ADMIN_EMAIL belongs to a family or professional. Use a different email.';
    if (account) run('UPDATE users SET password=?,password_set=1,sign_in_code=0 WHERE id=?', hash, account.id);
    else run("INSERT INTO users(email,name,password,role) VALUES (?,'Administrator',?,'admin')", email, hash);
    const { id } = get('SELECT id FROM users WHERE email=?', email);
    // Anyone signed in with the old password is signed out, and old codes stop working.
    for (const table of ['sessions', 'verification_codes', 'recovery_codes', 'sign_in_challenges']) run(`DELETE FROM ${table} WHERE user_id=?`, id);
    run(`INSERT INTO settings(key,value,updated_at,updated_by) VALUES ('admin_reset',?,?,?)
      ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at,updated_by=excluded.updated_by`, JSON.stringify({ word:digest(word) }), now(), id);
    audit(id, 'admin_reset_from_server', id);
    return `Administrator sign-in ${account ? 'reset' : 'created'}. Now remove ADMIN_RESET.`;
  });
}
