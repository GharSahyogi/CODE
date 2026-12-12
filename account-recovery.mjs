// Password recovery and email ownership checks with short-lived, single-use codes.
// Self-contained so it can move with the route modules: it owns its table and
// migration and receives shared helpers from the server.
import { randomInt, timingSafeEqual } from 'node:crypto';
import { message } from './delivery.mjs';

export const codeMinutes = 15;
export const maxAttempts = 5;
export const resendSeconds = 60;
const invalidCode = 'That code is incorrect or has expired. Request a new code.';

export function accountRecovery({db, get, run, transaction, audit, passwordHash, digest, fail, limit, delivery, now = Date.now}) {
  db.exec(`CREATE TABLE IF NOT EXISTS verification_codes (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    purpose TEXT NOT NULL CHECK(purpose IN ('password_reset','email_verification')),
    code_hash TEXT NOT NULL, expires INTEGER NOT NULL, sent_at INTEGER NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user_id, purpose)
  )`);
  // Existing accounts stay unverified until their owner proves the address.
  if (!db.prepare('PRAGMA table_info(users)').all().some(column => column.name === 'email_verified_at')) {
    db.exec('ALTER TABLE users ADD COLUMN email_verified_at TEXT');
  }
  const hashCode = (purpose, userId, code) => digest(`${purpose}:${userId}:${code}`);

  // Returns false while a recent code is still within the resend cooldown.
  async function issue(account, purpose) {
    const time = now();
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const issued = transaction(() => {
      const previous = get('SELECT sent_at FROM verification_codes WHERE user_id=? AND purpose=?', account.id, purpose);
      if (previous && previous.sent_at > time - resendSeconds * 1000) return false;
      run(`INSERT INTO verification_codes(user_id,purpose,code_hash,expires,sent_at) VALUES (?,?,?,?,?)
        ON CONFLICT(user_id,purpose) DO UPDATE SET code_hash=excluded.code_hash, expires=excluded.expires,
        sent_at=excluded.sent_at, attempts=0`,
        account.id, purpose, hashCode(purpose, account.id, code), time + codeMinutes * 60_000, time);
      audit(account.id, purpose + '_code_sent', account.id);
      return true;
    });
    if (!issued) return false;
    try {
      await delivery.send({channel:'email', to:account.email, purpose, code, minutes:codeMinutes, text:message({purpose, code, minutes:codeMinutes})});
    } catch (error) {
      // An undelivered code must not block an immediate retry.
      run('DELETE FROM verification_codes WHERE user_id=? AND purpose=? AND sent_at=?', account.id, purpose, time);
      throw error;
    }
    return true;
  }

  // Checks a code inside the caller's transaction. Wrong guesses are counted and
  // committed; a correct code is deleted so it can only be used once.
  function consume(userId, purpose, code) {
    const row = get('SELECT * FROM verification_codes WHERE user_id=? AND purpose=?', userId, purpose);
    if (!row || row.expires <= now() || row.attempts >= maxAttempts) return false;
    const expected = Buffer.from(row.code_hash);
    const actual = Buffer.from(hashCode(purpose, userId, code));
    if (!timingSafeEqual(expected, actual)) {
      run('UPDATE verification_codes SET attempts=attempts+1 WHERE user_id=? AND purpose=?', userId, purpose);
      return false;
    }
    run('DELETE FROM verification_codes WHERE user_id=? AND purpose=?', userId, purpose);
    return true;
  }
  const readCode = body => {
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    if (!/^\d{6}$/.test(code)) fail(400, 'Enter the 6-digit code.');
    return code;
  };
  const readEmail = body => {
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, 'Enter a valid email.');
    return email;
  };

  const routes = {
    // Same response whether or not the account exists, to avoid revealing accounts.
    async '/api/password/forgot'(body, {req}) {
      limit(req);
      const account = get('SELECT id,email FROM users WHERE email=?', readEmail(body));
      if (account) {
        try { await issue(account, 'password_reset'); }
        catch (error) { console.error('Password reset delivery failed.', error); }
      }
      return {ok:true};
    },
    async '/api/password/reset'(body, {req}) {
      limit(req);
      const email = readEmail(body);
      const code = readCode(body);
      const password = typeof body.newPassword === 'string' ? body.newPassword : '';
      if (password.length < 12 || password.length > 128) fail(400, 'Choose a new password of 12–128 characters.');
      const hash = await passwordHash(password);
      const account = get('SELECT id FROM users WHERE email=?', email);
      const reset = account && transaction(() => {
        if (!consume(account.id, 'password_reset', code)) return false;
        run(`UPDATE users SET password=?, email_verified_at=coalesce(email_verified_at,?) WHERE id=?`,
          hash, new Date(now()).toISOString(), account.id);
        run('DELETE FROM sessions WHERE user_id=?', account.id);
        audit(account.id, 'password_reset_completed', account.id);
        return true;
      });
      if (!reset) fail(400, invalidCode);
      return {ok:true};
    },
    async '/api/account/email/send-code'(body, {user}) {
      if (!user) fail(401, 'Sign in to verify your email.');
      if (get('SELECT email_verified_at FROM users WHERE id=?', user.id).email_verified_at) fail(409, 'Your email is already verified.');
      try {
        if (!await issue(user, 'email_verification')) fail(429, `Wait ${resendSeconds} seconds before requesting another code.`);
      } catch (error) {
        if (error.status) throw error;
        console.error('Email verification delivery failed.', error);
        fail(503, 'We could not send a code right now. Please try again later.');
      }
      return {ok:true};
    },
    async '/api/account/email/verify'(body, {user, req}) {
      if (!user) fail(401, 'Sign in to verify your email.');
      limit(req);
      const code = readCode(body);
      const verified = transaction(() => {
        if (!consume(user.id, 'email_verification', code)) return false;
        run('UPDATE users SET email_verified_at=coalesce(email_verified_at,?) WHERE id=?', new Date(now()).toISOString(), user.id);
        audit(user.id, 'email_verified', user.id);
        return true;
      });
      if (!verified) fail(400, invalidCode);
      return {ok:true};
    }
  };
  return {
    handles: path => Object.hasOwn(routes, path),
    handle: (path, body, context) => routes[path](body, context)
  };
}
