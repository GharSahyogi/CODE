import { gzipSync } from 'node:zlib';
import { publicPage, publicPaths } from './public-pages.mjs';
import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { services, normalizeLocality, rateUnits } from './public/services.js';
import { foundingCampaign } from './founding.mjs';
import * as areas from './areas.mjs';

const databasePath = process.env.DB_PATH || 'data/pilot.sqlite';
if (databasePath !== ':memory:') mkdirSync(dirname(databasePath), { recursive: true });
const db = new DatabaseSync(databasePath);
db.function('normalize_locality', { deterministic: true }, normalizeLocality);
db.exec(`
  PRAGMA foreign_keys = ON;
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
    password TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('family','professional','admin'))
  );
  CREATE TABLE IF NOT EXISTS family_profiles (
    user_id INTEGER PRIMARY KEY REFERENCES users(id),
    birthday TEXT NOT NULL DEFAULT '',
    language TEXT NOT NULL DEFAULT '',
    favorite_service TEXT NOT NULL DEFAULT '',
    photo TEXT NOT NULL DEFAULT ''
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS professionals (
    user_id INTEGER PRIMARY KEY REFERENCES users(id), category TEXT NOT NULL, locality TEXT NOT NULL,
    experience INTEGER NOT NULL, skills TEXT NOT NULL, availability TEXT NOT NULL, charges INTEGER NOT NULL,
    consent_at TEXT NOT NULL, visible INTEGER NOT NULL, approved INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS requirements (
    id INTEGER PRIMARY KEY, family_id INTEGER NOT NULL REFERENCES users(id), category TEXT NOT NULL,
    locality TEXT NOT NULL, schedule TEXT NOT NULL, budget INTEGER NOT NULL, details TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'submitted', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS enquiries (
    id INTEGER PRIMARY KEY, requirement_id INTEGER NOT NULL REFERENCES requirements(id),
    professional_id INTEGER NOT NULL REFERENCES professionals(user_id), status TEXT NOT NULL DEFAULT 'requested'
  );
  DROP INDEX IF EXISTS active_enquiry;
  CREATE UNIQUE INDEX active_enquiry ON enquiries(requirement_id)
    WHERE status IN ('requested','accepted','family_accepted','connected');
  CREATE TABLE IF NOT EXISTS audit (
    id INTEGER PRIMARY KEY, actor INTEGER NOT NULL REFERENCES users(id), action TEXT NOT NULL,
    subject INTEGER NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
`);
// Existing profiles remain private until their owner explicitly opts in.
if (!db.prepare('PRAGMA table_info(professionals)').all().some(column => column.name === 'directory_consent_at')) {
  db.exec('ALTER TABLE professionals ADD COLUMN directory_consent_at TEXT');
}
// Leave legacy amounts unqualified until the owner supplies a period.
for (const [table, column, type] of [
  ['requirements', 'budget_unit', 'TEXT'],
  ['requirements', 'duration_minutes', 'INTEGER'],
  ['professionals', 'charges_unit', 'TEXT']
]) {
  if (!db.prepare(`PRAGMA table_info(${table})`).all().some(item => item.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
  }
}
areas.migrateAreas(db);
const categories = services.map(service => service.name);
const get = (sql, ...args) => db.prepare(sql).get(...args);
const all = (sql, ...args) => db.prepare(sql).all(...args);
const run = (sql, ...args) => db.prepare(sql).run(...args);
const audit = (actor, action, subject) => run('INSERT INTO audit(actor,action,subject) VALUES (?,?,?)', actor, action, subject);
function transaction(fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const result = fn(); db.exec('COMMIT'); return result; }
  catch (error) { db.exec('ROLLBACK'); throw error; }
}
const founding = foundingCampaign(db,transaction);
const derive = promisify(scrypt);
async function passwordHash(password, salt = randomBytes(16).toString('hex')) {
  return salt + ':' + (await derive(password, salt, 64)).toString('hex');
}
const digest = value => createHash('sha256').update(value).digest('hex');
const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
if (adminEmail && !get("SELECT id FROM users WHERE role='admin'")) {
  if (!validEmail(adminEmail) || (process.env.ADMIN_PASSWORD?.length ?? 0) < 12) {
    throw new Error('Set a valid ADMIN_EMAIL and an ADMIN_PASSWORD of at least 12 characters.');
  }
  run("INSERT INTO users(email,name,password,role) VALUES (?,'Pilot administrator',?,'admin')",
    adminEmail, await passwordHash(process.env.ADMIN_PASSWORD));
}
const assets = new Map([
  ['/favicon.png', ['favicon.png','image/png']],
  ['/brand-mark.svg', ['brand-mark.svg','image/svg+xml']],
  ['/components.js', ['components.js','text/javascript; charset=utf-8']],
  ['/catalogue-view.js', ['catalogue-view.js','text/javascript; charset=utf-8']],
  ['/location.js', ['location.js','text/javascript; charset=utf-8']],
  ['/areas.js', ['areas.js','text/javascript; charset=utf-8']],
  ['/family-view.js', ['family-view.js','text/javascript; charset=utf-8']],
  ['/operations-view.js', ['operations-view.js','text/javascript; charset=utf-8']],
  ['/logo.webp', ['logo.webp','image/webp']],
  ['/icons/baby.svg', ['icons/baby.svg','image/svg+xml']],
  ['/icons/users.svg', ['icons/users.svg','image/svg+xml']],
  ['/icons/cooking-pot.svg', ['icons/cooking-pot.svg','image/svg+xml']],
  ['/icons/heart-handshake.svg', ['icons/heart-handshake.svg','image/svg+xml']],
  ['/icons/map-pin.svg', ['icons/map-pin.svg','image/svg+xml']],
  ['/icons/search.svg', ['icons/search.svg','image/svg+xml']],
  ['/icons/smartphone.svg', ['icons/smartphone.svg','image/svg+xml']],

  ...['team','childcare','cooking','companionship','face0','face1','face2','face3'].map(name => [`/care/${name}.webp`, [`care/${name}.webp`, 'image/webp']]),
  ['/care/jakarta.ttf', ['care/jakarta.ttf','font/ttf']],
  ['/care/flower.svg', ['care/flower.svg','image/svg+xml']],
  ['/homepage.css', ['homepage.css','text/css; charset=utf-8']],
  ['/homepage.js', ['homepage.js','text/javascript; charset=utf-8']],
  ['/design-system.css', ['design-system.css','text/css; charset=utf-8']],
  ['/', ['index.html','text/html; charset=utf-8']],
  ['/app.js', ['app.js','text/javascript; charset=utf-8']],
  ['/style.css', ['style.css','text/css; charset=utf-8']],
  ['/logo.png', ['logo.png','image/png']],
  ['/marketplace/home.jpg', ['marketplace/home.jpg','image/jpeg']],
  ['/metadata.js', ['metadata.js','text/javascript; charset=utf-8']],
  ['/services.js', ['services.js','text/javascript; charset=utf-8']],
  ['/founding-100', ['founding.html','text/html; charset=utf-8']],
  ['/founding.js', ['founding.js','text/javascript; charset=utf-8']],
  ['/founding-admin.js', ['founding-admin.js','text/javascript; charset=utf-8']],
  ['/founding.css', ['founding.css','text/css; charset=utf-8']],
  ['/founding-welcome.webp', ['founding-welcome.webp','image/webp']],
  ['/founding-closing.webp', ['founding-closing.webp','image/webp']],
  ['/founding-hamper.webp', ['founding-hamper.webp','image/webp']],
  ['/founding-family-reference.png', ['founding-family-reference.png','image/png']],
  ['/api-client.js', ['api-client.js','text/javascript; charset=utf-8']],
]);
const active = new Set(['submitted', 'declined']);
function fail(status, message) { throw Object.assign(new Error(message), { status }); }
function field(body, name, max, optional = false) {
  const raw = body[name];
  const value = typeof raw === 'string' ? raw.trim() : '';
  if ((!optional && !value) || value.length > max) fail(400, 'Check the ' + name + ' field.');
  return value;
}
function integer(body, name, max) {
  if (body[name] === '' || body[name] == null) fail(400, 'Enter a number for ' + name + '.');
  const value = Number(body[name]);
  if (!Number.isSafeInteger(value) || value < 0 || value > max) fail(400, 'Check the ' + name + ' field.');
  return value;
}
function rateUnit(body, key) {
  if (!(key in body)) return null;
  if (!rateUnits.includes(body[key])) fail(400, 'Choose a valid rate period.');
  return body[key];
}
function visitDuration({duration_minutes: value}) {
  if (value === undefined || value === '') return null;
  if (!['number','string'].includes(typeof value) || !/^\d{1,4}$/.test(String(value)) ||
      Number(value) < 1 || Number(value) > 1440) fail(400, 'Enter a visit length between 1 and 1440 minutes.');
  return Number(value);
}
function category(body) {
  if (!categories.includes(body.category)) fail(400, 'Choose a service category.');
  return body.category;
}
function validEmail(email) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email); }
async function jsonBody(req) {
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) fail(415, 'Send a JSON request.');
  let bytes = 0;
  const chunks = [];
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > 16384) fail(413, 'Request is too large.');
    chunks.push(chunk);
  }
  let value;
  try { value = JSON.parse(Buffer.concat(chunks).toString()); }
  catch { fail(400, 'Invalid JSON request.'); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(400, 'Invalid request.');
  return value;
}
function requireRole(user, role) {
  if (!user) fail(401, 'Sign in to continue.');
  if (user.role !== role) fail(403, 'This action is unavailable for your account.');
}
const attempts = new Map();
function limitAuth(req) {
  const now = Date.now();
  for (const [address, attempt] of attempts) if (attempt.until <= now) attempts.delete(address);
  const address = req.socket.remoteAddress;
  const attempt = attempts.get(address) ?? { count: 0, until: now + 60_000 };
  attempts.set(address, attempt);
  if (++attempt.count > 20) fail(429, 'Too many attempts. Try again in a minute.');
}
function setCookie(res, token, maxAge) {
  const secure = process.env.COOKIE_SECURE === '1' ? '; Secure' : '';
  res.setHeader('Set-Cookie', 'gs_session=' + token + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' + maxAge + secure);
}
async function api(req, res, path) {
  const mobileAuth = ['/api/v1/mobile/login','/api/v1/mobile/register'].includes(path);
  path = path.replace(/^\/api\/v1\/mobile\/(login|register)$/, '/api/$1').replace(/^\/api\/v1\//, '/api/');
  const authorization = req.headers.authorization;
  if (authorization && !/^Bearer [a-f0-9]{64}$/.test(authorization)) fail(401, 'Invalid session token.');
  const token = authorization ? authorization.slice(7) : req.headers.cookie?.match(/(?:^|;\s*)gs_session=([a-f0-9]{64})(?:;|$)/)?.[1];
  const session = token && digest(token);
  const user = session && get(`SELECT u.id,u.name,u.email,u.role FROM users u
    JOIN sessions s ON s.user_id=u.id WHERE s.token=? AND s.expires>?`, session, Date.now());
  if (req.method === 'GET' && path === '/api/catalog') return {services};
  if (req.method === 'GET' && path === '/api/session') return { user: user || null, categories };
  if (req.method === 'GET' && path === '/api/account/profile') {
    requireRole(user, 'family');
    return { profile: get('SELECT birthday, language, favorite_service, photo FROM family_profiles WHERE user_id=?', user.id) || {} };
  }
  if (req.method === 'GET' && path.startsWith('/api/localities/')) {
    if (!user) fail(401, 'Sign in to continue.');
    return { localities: areas.knownLocalities(db, path.slice(16)) };
  }
  if (req.method === 'GET' && path === '/api/dashboard') {
    if (!user) fail(401, 'Sign in to view your dashboard.');
    const requirements = `SELECT r.*, u.name AS family_name FROM requirements r JOIN users u ON u.id=r.family_id`;
    const enquiries = `SELECT e.*,r.category,r.city,r.locality,r.avail_days,r.avail_periods,r.schedule,r.budget,r.budget_unit,r.duration_minutes,u.name AS professional_name
      FROM enquiries e JOIN requirements r ON r.id=e.requirement_id JOIN users u ON u.id=e.professional_id`;
    const decorate = rows => rows.map(row => ({...row, ...areas.decoded(row)}));
    if (user.role === 'family') return {
      requirements: decorate(all(requirements + ' WHERE r.family_id=? ORDER BY r.id DESC', user.id)),
      enquiries: all(enquiries + ' WHERE r.family_id=? ORDER BY e.id DESC', user.id)
    };
    if (user.role === 'professional') return {
      profile: areas.withAreas(db, all('SELECT * FROM professionals WHERE user_id=?', user.id))[0] || null,
      enquiries: all(enquiries + " WHERE e.professional_id=? AND e.status NOT IN ('cancelled') ORDER BY e.id DESC", user.id)
    };
    return {
      requirements: decorate(all(requirements.replace('u.name AS family_name','u.name AS family_name, u.email AS family_email') + ' ORDER BY r.id DESC')),
      professionals: areas.withAreas(db, all('SELECT p.*,u.name,u.email FROM professionals p JOIN users u ON u.id=p.user_id ORDER BY p.user_id DESC')),
      enquiries: all(enquiries + ' ORDER BY e.id DESC'),
      activity: all(`SELECT a.action,a.subject,a.created_at,u.name AS actor_name
        FROM audit a JOIN users u ON u.id=a.actor ORDER BY a.id DESC LIMIT 50`),
      founding: await founding('/api/admin/founding/summary', {}, user)
    };
  }
  if (req.method !== 'POST') fail(404, 'Page unavailable.');
  const body = await jsonBody(req);
  if (path === '/api/founding/claim') limitAuth(req);
  if (path !== '/api/founding/register' && (path.startsWith('/api/founding/') || path.startsWith('/api/admin/founding/'))) return founding(path,body,user);
  if (path === '/api/directory/search') {
    requireRole(user, 'family');
    const service = field(body,'category',80,true);
    if (service && !categories.includes(service)) fail(400, 'Choose a service category.');
    const wanted = areas.searchFilter(body);
    const offset = integer(body,'offset',1000000);
    // Area and availability rules live in areas.mjs; pilot volumes allow filtering after the SQL query.
    const matches = areas.withAreas(db, all(`SELECT p.user_id AS id,u.name,p.category,p.city,p.locality,p.experience,p.skills,
      p.availability,p.avail_days,p.avail_periods FROM professionals p JOIN users u ON u.id=p.user_id
      WHERE p.approved=1 AND p.visible=1 AND p.directory_consent_at IS NOT NULL AND (?='' OR p.category=?)
      ORDER BY p.user_id DESC`, service, service), 'id').filter(profile => areas.profileMatches(profile, wanted));
    const professionals = matches.slice(offset, offset + 12).map(({avail_days, avail_periods, ...profile}) => profile);
    return {professionals,total:matches.length,offset,hasMore:offset + professionals.length < matches.length};
  }
  if (path === '/api/account/profile') {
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
  }
  if (['/api/account/name','/api/account/password','/api/account/revoke-sessions'].includes(path)) {
    if (!user) fail(401, 'Sign in to manage your account.');
    if (path === '/api/account/name') {
      const name = field(body, 'name', 80);
      transaction(() => {
        run('UPDATE users SET name=? WHERE id=?', name, user.id);
        audit(user.id, 'account_name_updated', user.id);
      });
    } else if (path === '/api/account/password') {
      limitAuth(req);
      const account = get('SELECT password FROM users WHERE id=?', user.id);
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
        audit(user.id, 'account_password_changed', user.id);
      });
    } else {
      transaction(() => {
        run('DELETE FROM sessions WHERE user_id=? AND token<>?', user.id, session);
        audit(user.id, 'account_sessions_revoked', user.id);
      });
    }
    return { ok: true };
  }
  const foundingRegistration = path === '/api/founding/register';
  if (foundingRegistration || path === '/api/register' || path === '/api/login') {
    limitAuth(req);
    const email = field(body, 'email', 254).toLowerCase();
    const password = typeof body.password === 'string' ? body.password : '';
    if (!validEmail(email) || password.length > 128 || password.length < 12) fail(400, 'Use a valid email and a password of 12–128 characters.');
    let account = get('SELECT * FROM users WHERE email=?', email);
    const newToken = randomBytes(32).toString('hex');
    const register = foundingRegistration || path === '/api/register';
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
      run('INSERT INTO sessions VALUES (?,?,?)', digest(newToken), account.id, Date.now() + 604800000);
    });
    if (mobileAuth) return { ok: true, accessToken: newToken, tokenType: 'Bearer', expiresIn: 604800 };
    setCookie(res, newToken, 604800);
    return { ok: true, ...enrollment };
  }
  if (path === '/api/logout') {
    if (session) run('DELETE FROM sessions WHERE token=?', session);
    setCookie(res, '', 0);
    return { ok: true };
  }
  if (path === '/api/requirements') {
    requireRole(user, 'family');
    const area = areas.requestArea(body);
    transaction(() => {
      const result = run(`INSERT INTO requirements(family_id,category,city,locality,avail_days,avail_periods,schedule,budget,details,budget_unit,duration_minutes)
        VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
        user.id, category(body), area.city, area.locality, area.avail_days, area.avail_periods, field(body,'schedule',180),
        integer(body,'budget',1000000), field(body,'details',1200,true),
        rateUnit(body,'budget_unit'), visitDuration(body));
      audit(user.id,'requirement_submitted',result.lastInsertRowid);
    });
  } else if (path === '/api/profile') {
    requireRole(user, 'professional');
    if (body.consent !== true) fail(400, 'Consent is required to save your profile.');
    const area = areas.profileArea(body);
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
      areas.storeProfileArea(db, user.id, area);
      audit(user.id,'professional_profile_saved',user.id);
    });
  } else if (path === '/api/admin/review') {
    requireRole(user, 'admin');
    const id = integer(body,'id',Number.MAX_SAFE_INTEGER);
    transaction(() => {
      if (!run('UPDATE professionals SET approved=? WHERE user_id=?', body.approved === true ? 1 : 0, id).changes) fail(404, 'Profile unavailable.');
      audit(user.id, body.approved === true ? 'profile_approved' : 'profile_unapproved', id);
    });
  } else if (path === '/api/admin/introduce') {
    requireRole(user, 'admin');
    const id = integer(body,'id',Number.MAX_SAFE_INTEGER);
    transaction(() => {
      const requirement = get('SELECT * FROM requirements WHERE id=?', id);
      const profile = areas.withAreas(db, all('SELECT * FROM professionals WHERE user_id=?', integer(body,'professional',Number.MAX_SAFE_INTEGER)))[0];
      if (!requirement || !active.has(requirement.status)) fail(409, 'This request cannot receive a new introduction.');
      if (!profile?.approved || !profile.visible || profile.category !== requirement.category ||
          !areas.profileMatches(profile, requirement)) {
        fail(409, 'Choose an approved, available profile in the same service and locality, with overlapping availability.');
      }
      const result = run('INSERT INTO enquiries(requirement_id,professional_id) VALUES (?,?)', id, profile.user_id);
      run("UPDATE requirements SET status='requested' WHERE id=?", id);
      audit(user.id,'introduction_requested',result.lastInsertRowid);
    });
  } else if (path === '/api/family/respond') {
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
    });
  } else if (path === '/api/enquiries/respond' || path === '/api/admin/connect') {
    const connecting = path === '/api/admin/connect';
    requireRole(user, connecting ? 'admin' : 'professional');
    const id = integer(body,'id',Number.MAX_SAFE_INTEGER);
    const next = connecting ? 'connected' : body.status;
    if (!connecting && !['accepted','declined'].includes(next)) fail(400, 'Choose accept or decline.');
    transaction(() => {
      const enquiry = get('SELECT * FROM enquiries WHERE id=?', id);
      if (!enquiry || (!connecting && enquiry.professional_id !== user.id)) fail(404, 'Introduction unavailable.');
      if (enquiry.status !== (connecting ? 'family_accepted' : 'requested')) fail(409, 'This introduction has already changed.');
      run('UPDATE enquiries SET status=? WHERE id=?', next, id);
      run('UPDATE requirements SET status=? WHERE id=?', next, enquiry.requirement_id);
      audit(user.id, 'introduction_' + next, id);
    });
  } else if (path === '/api/requirements/cancel') {
    requireRole(user, 'family');
    const id = integer(body,'id',Number.MAX_SAFE_INTEGER);
    transaction(() => {
      if (!run("UPDATE requirements SET status='cancelled' WHERE id=? AND family_id=? AND status NOT IN ('connected','cancelled')", id, user.id).changes) {
        fail(409, 'This request cannot be cancelled.');
      }
      run("UPDATE enquiries SET status='cancelled' WHERE requirement_id=? AND status IN ('requested','accepted','family_accepted')", id);
      audit(user.id,'requirement_cancelled',id);
    });
  } else fail(404, 'Action unavailable.');
  return { ok: true };
}
// Only public, static content is eligible for compression and reuse.
const compressedAssets = new Map();
function sendPublic(req, res, content, key) {
  res.setHeader('Vary', 'Accept-Encoding');
  const gzip = (req.headers['accept-encoding'] || '').split(',').some(entry => {
    const [encoding, quality] = entry.trim().split(';');
    return encoding.trim() === 'gzip' && (!quality || Number(quality.split('=')[1]) > 0);
  });
  if (!gzip) return res.end(content());
  let bytes = compressedAssets.get(key);
  if (!bytes) {
    bytes = gzipSync(content());
    compressedAssets.set(key, bytes);
  }
  res.setHeader('Content-Encoding','gzip');
  res.end(bytes);
}

export async function handleRequest(req, res) {
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  try {
    const path = new URL(req.url, 'http://localhost').pathname;
    if (req.method === 'GET' && path === '/healthz') {
      const database = get('SELECT 1 AS healthy');
      if (database.healthy !== 1) fail(503, 'Service is not ready.');
      res.setHeader('Cache-Control','no-store');
      res.setHeader('Content-Type','application/json; charset=utf-8');
      res.end(JSON.stringify({status:'ok'}));
      return;
    }
    if (path.startsWith('/api/')) {
      res.setHeader('Cache-Control','no-store');
      res.setHeader('Content-Type','application/json; charset=utf-8');
      if (req.headers['sec-fetch-site'] === 'cross-site') fail(403, 'Cross-site requests are unavailable.');
      res.end(JSON.stringify(await api(req,res,path)));
    } else {
      if (req.method === 'GET' && path === '/robots.txt') {
        res.setHeader('Content-Type', 'text/plain');
        res.end('User-agent: *\nAllow: /\nSitemap: https://gharsahyogi.in/sitemap.xml\n');
        return;
      }
      if (req.method === 'GET' && path === '/sitemap.xml') {
        res.setHeader('Content-Type', 'application/xml');
        res.end('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + publicPaths.map(route => '<url><loc>https://gharsahyogi.in' + route + '</loc></url>').join('') + '</urlset>');
        return;
      }
      if (req.method === 'GET' && publicPaths.includes(path)) {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        sendPublic(req, res, () => publicPage(path, readFileSync(new URL('./public/index.html', import.meta.url), 'utf8')), path);
        return;
      }
      const asset = req.method === 'GET' && assets.get(path);
      if (!asset) fail(404, 'Page unavailable.');
      res.setHeader('Content-Type',asset[1]);
      const readAsset = () => readFileSync(new URL('./public/' + asset[0], import.meta.url));
      if (/^(text\/|image\/svg|font\/ttf)/.test(asset[1])) sendPublic(req, res, readAsset, path);
      else res.end(readAsset());
    }
  } catch (error) {
    res.statusCode = error.status || 500;
    res.setHeader('Content-Type','application/json; charset=utf-8');
    if (!error.status) console.error(error);
    res.end(JSON.stringify({ error: error.status ? error.message : 'Something went wrong. Please try again.' }));
  }
}
if (process.env.GHARS_TEST !== '1') {
  const server = createServer(handleRequest);
  const host = process.env.HOST || '127.0.0.1';
  server.listen(Number(process.env.PORT ?? 3000), host, () => {
    console.log('GharSahyogi listening at http://' + host + ':' + server.address().port);
  });
}
