// Signing in with Google, Apple or a mobile number, and adding those to an account. The ways that are switched on
// come from src/identity.mjs and src/sms.mjs. Administrators always use their email, password and code.
import { randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { digest, passwordHash, startSession, verifyPassword } from '../auth.mjs';
import { acceptPolicies } from '../business/policies.mjs';
import { clientAddress, fail, limitAddress, limitAuth, rawBody } from '../http.mjs';
import { askProvider, providerReady, providers, readAnswer } from '../identity.mjs';
import { notifier } from '../notifications.mjs';
import { smsProvider } from '../sms.mjs';
import { field, phoneNumber, validEmail } from '../validation.mjs';

const minute = 60_000;
const day = 1440 * minute;
export const flowMinutes = 15;
export const phoneCodeMinutes = 10;
export const codesPerDay = 5;
const wrongCodes = 5;
const codesPerAddress = 30; // Each hour. Mobile networks put many people behind one address.
export const quietDays = 90; // Networks give an unused number to someone else after about this long.
const badCode = 'That code is incorrect or has expired. Request a new code.';
const roles = ['family', 'professional'];

export const waysToSignIn = (env = process.env) => ({ google:providerReady('google', env), apple:providerReady('apple', env), phone:Boolean(smsProvider(env)) });

// Ties an attempt to the browser that started it, so nobody can finish theirs in someone else's.
// Lax, because the person comes back from another site.
const browserOf = req => req.headers.cookie?.match(/(?:^|;\s*)gs_flow=([a-f0-9]{64})(?:;|$)/)?.[1];
function markBrowser(req, res) {
  const token = browserOf(req) ?? randomBytes(32).toString('hex');
  res.setHeader('Set-Cookie', `gs_flow=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${flowMinutes * 60}${process.env.COOKIE_SECURE === '1' ? '; Secure' : ''}`);
  return digest(token);
}
export const pruneSignIns = ({ run }, now = Date.now()) => {
  run('DELETE FROM sign_in_flows WHERE expires<=?', now);
  run('DELETE FROM sign_in_pending WHERE expires<=?', now);
  run('DELETE FROM phone_codes WHERE sent_at<=?', now - day);
};

function shared({ get, run, audit, now = Date.now }) {
  const notices = notifier({ get, run, all:() => [] });
  return {
    keep(browser, person) {
      run(`INSERT OR REPLACE INTO sign_in_pending(browser_hash,kind,subject,email,vouched,name,phone,role,expires) VALUES (?,?,?,?,?,?,?,?,?)`,
        browser, person.kind, person.subject ?? null, person.email ?? '', person.vouched ? 1 : 0, (person.name ?? '').trim().slice(0, 80), person.phone ?? null, person.role ?? null, now() + flowMinutes * minute);
    },
    connect(provider, subject, email, user) {
      run('INSERT INTO identities(provider,subject,user_id,email,created_at,last_used_at) VALUES (?,?,?,?,?,?)', provider, subject, user, email, now(), now());
      audit(user, 'sign_in_added', user);
      notices.notify(user, 'sign_in_added', user);
    }
  };
}

export function signInRoutes(deps) {
  const { get, all, run, transaction, audit, now = Date.now, env = process.env, report = () => {} } = deps;
  const { keep } = shared(deps);
  const notices = notifier(deps);
  const signedIn = user => {
    if (!user) fail(401, 'Sign in to manage your account.');
    if (user.role === 'admin') fail(403, 'This action is unavailable for your account.');
  };
  const hasPassword = user => user.password_set && !user.link_only;
  // Someone holding an unlocked phone must not be able to add their own way in.
  const prove = async (user, body) => { if (hasPassword(user)) await verifyPassword(get, user.id, body.password); };

  const byAddress = new Map();
  function allowAddress(req) {
    const time = now();
    for (const [key, times] of byAddress) if (times.at(-1) <= time - 60 * minute) byAddress.delete(key);
    const key = clientAddress(req, env);
    const recent = (byAddress.get(key) ?? []).filter(sent => sent > time - 60 * minute);
    if (recent.length >= codesPerAddress) fail(429, 'Too many attempts. Try again later.');
    byAddress.set(key, [...recent, time]);
  }
  const hash = (id, purpose, phone, code) => digest([id, purpose, phone, code].join(':'));
  async function text(req, phone, purpose, user = null) {
    const sms = smsProvider(env);
    if (!sms) fail(404, 'Signing in with a mobile number isn’t available yet.');
    if (!phone.startsWith('+91')) fail(400, 'We can only text Indian mobile numbers. Sign in another way.');
    allowAddress(req);
    const time = now();
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const id = transaction(() => {
      const { sent, last } = get('SELECT count(*) AS sent,max(sent_at) AS last FROM phone_codes WHERE phone=? AND sent_at>?', phone, time - day);
      if (last > time - minute) fail(429, 'Wait 60 seconds before requesting another code.');
      if (sent >= codesPerDay) fail(429, 'You have requested too many codes today. Try again tomorrow.');
      // Each text costs money, so a flood of them stops here whoever is sending it.
      if (get('SELECT count(*) AS n FROM phone_codes WHERE sent_at>?', time - day).n >= (Number(env.SMS_DAILY_LIMIT) || 200)) {
        void report(new Error('The daily limit for texts was reached.'), 'text messages');
        fail(503, 'We could not send a code right now. Please try again later.');
      }
      const row = Number(run("INSERT INTO phone_codes(phone,purpose,user_id,code_hash,sent_at,expires) VALUES (?,?,?,'',?,?)", phone, purpose, user, time, time + phoneCodeMinutes * minute).lastInsertRowid);
      run('UPDATE phone_codes SET code_hash=? WHERE id=?', hash(row, purpose, phone, code), row);
      return row;
    });
    try { await sms.send({ phone, code, minutes:phoneCodeMinutes }); }
    catch (error) {
      // A text that was not sent must not block another try.
      run('DELETE FROM phone_codes WHERE id=?', id);
      void report(error, 'text messages');
      fail(503, 'We could not send a code right now. Please try again later.');
    }
  }
  // Only the newest code works. Wrong guesses are counted, so call this in its own transaction.
  const spend = (phone, purpose, body, user = null) => transaction(() => {
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    if (!/^\d{6}$/.test(code)) fail(400, 'Enter the 6-digit code.');
    const row = get('SELECT * FROM phone_codes WHERE phone=? AND purpose=? AND user_id IS ? ORDER BY id DESC LIMIT 1', phone, purpose, user);
    if (!row || row.used || row.expires <= now() || row.attempts >= wrongCodes) return false;
    const right = timingSafeEqual(Buffer.from(row.code_hash), Buffer.from(hash(row.id, purpose, phone, code)));
    run(right ? 'UPDATE phone_codes SET used=1 WHERE id=?' : 'UPDATE phone_codes SET attempts=attempts+1 WHERE id=?', row.id);
    return right;
  }) || fail(400, badCode);

  const waiting = req => {
    const browser = browserOf(req);
    const row = browser && get('SELECT * FROM sign_in_pending WHERE browser_hash=? AND expires>?', digest(browser), now());
    if (!row) fail(404, 'This took too long. Please start again.');
    return row;
  };

  return {
    // The page to send the browser to.
    'POST /api/sign-in/start': async ({ req, res, body, user }) => {
      limitAddress(req);
      if (!providers.includes(body.provider) || !providerReady(body.provider, env)) fail(404, 'This way of signing in isn’t available yet.');
      const connecting = body.connect === true || body.connect === 'true';
      if (connecting) { signedIn(user); limitAuth(req, user.id); await prove(user, body); }
      else if (user) fail(409, 'You are already signed in.');
      const { url, state, nonce, verifier } = askProvider(body.provider, env);
      run('INSERT INTO sign_in_flows(state_hash,browser_hash,provider,nonce,verifier,role,user_id,expires) VALUES (?,?,?,?,?,?,?,?)',
        digest(state), markBrowser(req, res), body.provider, nonce, verifier, roles.includes(body.role) ? body.role : null, connecting ? user.id : null, now() + flowMinutes * minute);
      return { url };
    },

    // Says the same whether or not the number has an account.
    'POST /api/phone/code': async ({ req, body, user }) => {
      limitAddress(req);
      if (user) fail(409, 'You are already signed in.');
      await text(req, phoneNumber(body.phone, { required:true }), 'sign_in');
    },
    'POST /api/phone/sign-in': ctx => {
      const { req, res, body } = ctx;
      const phone = phoneNumber(body.phone, { required:true });
      limitAuth(req, phone);
      if (ctx.user) fail(409, 'You are already signed in.');
      spend(phone, 'sign_in', body);
      const account = get("SELECT * FROM users WHERE phone=? AND phone_verified_at IS NOT NULL AND deleted_at IS NULL AND role<>'admin'", phone);
      if (!account) {
        keep(markBrowser(req, res), { kind:'phone', phone, role:roles.includes(body.role) ? body.role : null });
        return { ok:true, finish:true };
      }
      if ((account.phone_active_at ?? account.phone_verified_at) < now() - quietDays * day) fail(403, 'This number hasn’t been used here for a while, so we can’t be sure it’s still yours. Sign in another way, or ask our team for a link.');
      run('UPDATE users SET phone_active_at=? WHERE id=?', now(), account.id);
      return startSession(deps, ctx, account);
    },

    // A new person, after Google, Apple or a code has shown who they are.
    'POST /api/sign-in/pending': ({ req }) => {
      const { kind, name, email, phone, role } = waiting(req);
      return { kind, name, email, phone, role };
    },
    'POST /api/sign-in/finish': async ctx => {
      const { req, body } = ctx;
      limitAddress(req);
      if (ctx.user) fail(409, 'You are already signed in.');
      waiting(req);
      const name = field(body, 'name', 80);
      if (!roles.includes(body.role)) fail(400, 'Choose an account type.');
      if (body.consent !== true) fail(400, 'Please agree before we create your account.');
      // Nobody knows this password. They can choose one later with "Forgot password".
      const unusable = await passwordHash(randomBytes(32).toString('hex'));
      return startSession(deps, ctx, null, () => {
        const person = waiting(req);
        const verified = person.vouched ? new Date(now()).toISOString() : null;
        const added = run(`INSERT OR IGNORE INTO users(email,name,password,role,email_verified_at,link_only,password_set,phone,phone_verified_at,phone_active_at) VALUES (?,?,?,?,?,?,0,?,?,?)`,
          person.email || `${randomBytes(16).toString('hex')}@no-email.invalid`, name, unusable, body.role, verified, person.email ? 0 : 1, person.phone, person.phone ? now() : null, person.phone ? now() : null);
        if (!added.changes) fail(409, 'You already have an account. Sign in to it instead.');
        const id = Number(added.lastInsertRowid);
        if (person.subject && !run('INSERT OR IGNORE INTO identities(provider,subject,user_id,email,created_at,last_used_at) VALUES (?,?,?,?,?,?)', person.kind, person.subject, id, person.email, now(), now()).changes) fail(409, 'You already have an account. Sign in to it instead.');
        run('DELETE FROM sign_in_pending WHERE browser_hash=?', person.browser_hash);
        acceptPolicies(deps, id, body.policies, now());
        audit(id, 'account_created_' + person.kind, id);
        return get('SELECT * FROM users WHERE id=?', id);
      });
    },

    // The ways one person can sign in.
    'GET /api/account/sign-in': ({ user }) => {
      if (!user) fail(401, 'Sign in to manage your account.');
      const connected = Object.fromEntries(all('SELECT provider,email,last_used_at FROM identities WHERE user_id=?', user.id).map(({ provider, ...item }) => [provider, item]));
      return { available:user.role === 'admin' ? { google:false, apple:false, phone:false } : waysToSignIn(env), password:Boolean(hasPassword(user)),
        google:connected.google ?? null, apple:connected.apple ?? null, phone:Boolean(get('SELECT phone_verified_at FROM users WHERE id=?', user.id).phone_verified_at) };
    },
    'POST /api/account/sign-in/remove': ({ body, user }) => {
      signedIn(user);
      if (![...providers, 'phone'].includes(body.provider)) fail(400, 'Choose a way to sign in.');
      transaction(() => {
        const left = all('SELECT provider FROM identities WHERE user_id=? AND provider<>?', user.id, body.provider).length +
          Number(Boolean(hasPassword(user))) + Number(body.provider !== 'phone' && Boolean(get('SELECT phone_verified_at FROM users WHERE id=?', user.id).phone_verified_at));
        if (!left) fail(409, 'Add another way to sign in first, or you couldn’t get back in.');
        const removed = body.provider === 'phone' ? run('UPDATE users SET phone_verified_at=NULL WHERE id=? AND phone_verified_at IS NOT NULL', user.id) : run('DELETE FROM identities WHERE user_id=? AND provider=?', user.id, body.provider);
        if (!removed.changes) fail(409, 'This has already been removed.');
        audit(user.id, 'sign_in_removed', user.id);
      });
    },
    'POST /api/account/phone/send-code': async ({ req, body, user }) => {
      signedIn(user);
      limitAuth(req, user.id);
      if (!user.phone) fail(400, 'Save your mobile number first.');
      await prove(user, body);
      await text(req, user.phone, 'confirm', user.id);
    },
    'POST /api/account/phone/confirm': ({ req, body, user }) => {
      signedIn(user);
      limitAuth(req, user.id);
      if (!user.phone) fail(400, 'Save your mobile number first.');
      spend(user.phone, 'confirm', body, user.id);
      transaction(() => {
        if (get('SELECT 1 FROM users WHERE phone=? AND phone_verified_at IS NOT NULL AND id<>?', user.phone, user.id)) fail(409, 'Another account already signs in with this number.');
        if (!run('UPDATE users SET phone_verified_at=?,phone_active_at=? WHERE id=? AND phone=?', now(), now(), user.id, user.phone).changes) fail(409, 'Your number changed. Ask for a new code.');
        audit(user.id, 'sign_in_added', user.id);
        notices.notify(user.id, 'sign_in_added', user.id);
      });
    }
  };
}

// Where Google and Apple send people back to: /sign-in/<provider>/return. Always ends on our own page, with a word
// after the # that the page knows how to explain.
export function signInReturn(deps) {
  const { get, run, transaction, audit, now = Date.now, env = process.env, report = () => {} } = deps;
  const { keep, connect } = shared(deps);
  async function outcome(req, res, provider, url) {
    const state = url.searchParams.get('state') ?? '';
    const browser = browserOf(req);
    const flow = transaction(() => {
      const row = get('SELECT * FROM sign_in_flows WHERE state_hash=? AND browser_hash=? AND provider=? AND expires>?', digest(state), browser ? digest(browser) : '', provider, now());
      if (row) run('DELETE FROM sign_in_flows WHERE state_hash=?', row.state_hash); // Once only.
      return row;
    });
    if (!flow) return 'expired';
    const answer = flow.answer ? JSON.parse(flow.answer) : { code:url.searchParams.get('code'), error:url.searchParams.get('error') };
    if (['access_denied', 'user_cancelled_authorize'].includes(answer.error)) return 'cancelled';
    if (!answer.code || answer.code.length > 4096) return 'failed';
    let person;
    try { person = await readAnswer(provider, { code:answer.code, nonce:flow.nonce, verifier:flow.verifier }, { env, request:deps.request, now }); }
    catch (error) { void report(error, provider + ' sign-in'); return 'failed'; }
    if (!person) return 'failed';
    if (!validEmail(person.email) || person.email.length > 254) person.email = '';

    const known = get('SELECT u.*,i.id AS identity FROM identities i JOIN users u ON u.id=i.user_id WHERE i.provider=? AND i.subject=? AND u.deleted_at IS NULL', provider, person.subject);
    if (flow.user_id) return transaction(() => {
      if (known) return known.id === flow.user_id ? 'connected' : 'taken';
      if (!get("SELECT 1 FROM users WHERE id=? AND deleted_at IS NULL AND role<>'admin'", flow.user_id)) return 'failed';
      if (get('SELECT 1 FROM identities WHERE provider=? AND user_id=?', provider, flow.user_id)) return 'other';
      connect(provider, person.subject, person.email, flow.user_id);
      return 'connected';
    });
    const enter = account => { startSession(deps, { req, res, mobileAuth:false }, account); return 'done'; };
    if (known) {
      if (known.role === 'admin') return 'team';
      run('UPDATE identities SET last_used_at=? WHERE id=?', now(), known.identity);
      return enter(known);
    }
    const same = person.email && get('SELECT * FROM users WHERE email=? AND deleted_at IS NULL', person.email);
    if (same) {
      if (same.role === 'admin') return 'team';
      // Someone may have opened an account with this address before its owner came. Unless the owner already confirmed
      // it here, and the provider really runs that mailbox, the password decides.
      if (!same.email_verified_at || !person.vouched || get('SELECT 1 FROM identities WHERE provider=? AND user_id=?', provider, same.id)) return 'exists';
      transaction(() => connect(provider, person.subject, person.email, same.id));
      return enter(same);
    }
    keep(digest(browser), { kind:provider, ...person, name:answer.name || person.name, role:flow.role });
    return 'finish';
  }
  return async function handle(req, res, url) {
    const provider = url.pathname.split('/')[2];
    const go = place => { res.statusCode = 303; res.setHeader('Cache-Control', 'no-store'); res.setHeader('Location', place); res.end(); };
    if (!providerReady(provider, env)) return go('/');
    if (req.method === 'POST' && provider === 'apple') {
      // Apple posts from its own site, so our cookies are missing. Keep the answer, then come back with a plain
      // visit that has them. The answer is useless to any browser but the one that asked.
      limitAddress(req);
      const form = new URLSearchParams(await rawBody(req));
      const state = form.get('state') ?? '';
      let name = '';
      try { const given = JSON.parse(form.get('user')).name; name = [given.firstName, given.lastName].filter(item => typeof item === 'string').join(' ').trim().slice(0, 80); } catch { /* Only sent the first time. */ }
      run('UPDATE sign_in_flows SET answer=? WHERE state_hash=? AND provider=? AND answer IS NULL AND expires>?', JSON.stringify({ code:form.get('code'), error:form.get('error'), name }), digest(state), 'apple', now());
      return go('/sign-in/apple/return?state=' + encodeURIComponent(state));
    }
    if (req.method !== 'GET') fail(405, 'Page unavailable.');
    limitAddress(req);
    go('/#sign-in=' + await outcome(req, res, provider, url));
  };
}
