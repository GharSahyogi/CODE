// Password recovery and email ownership checks with short-lived, single-use codes.
// The verification_codes table and users.email_verified_at come from src/migrations.mjs.
import { randomInt, timingSafeEqual } from 'node:crypto';
import { message } from '../delivery.mjs';
import { fail, limitAuth } from '../http.mjs';
import { passwordHash, digest } from '../auth.mjs';

export const codeMinutes = 15;
export const maxAttempts = 5;
export const resendSeconds = 60;
// Caps codes per account and purpose in a rolling day, so the resend cooldown
// cannot be used to keep guessing (5 guesses per code) or to flood an inbox.
export const maxCodesPerDay = 8;
const day = 86_400_000;
const invalidCode = 'That code is incorrect or has expired. Request a new code.';

export function recoveryRoutes({get, run, transaction, audit, delivery, limit = limitAuth, now = Date.now, report = (error, where) => console.error(where, error)}) {
  const hashCode = (purpose, userId, code) => digest(`${purpose}:${userId}:${code}`);
  // In memory: SQLite already limits the service to one instance (PRODUCT_PLAN.md).
  const sends = new Map();
  function allowSend(key, time) {
    for (const [entry, times] of sends) if (times.at(-1) <= time - day) sends.delete(entry);
    const recent = (sends.get(key) ?? []).filter(sent => sent > time - day);
    if (recent.length >= maxCodesPerDay) return false;
    recent.push(time);
    sends.set(key, recent);
    return true;
  }

  // Returns 'cooldown' while a recent code is still within the resend cooldown,
  // 'capped' after the daily limit and true once a code is sent.
  async function issue(account, purpose) {
    const time = now();
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const issued = transaction(() => {
      const previous = get('SELECT sent_at FROM verification_codes WHERE user_id=? AND purpose=?', account.id, purpose);
      if (previous && previous.sent_at > time - resendSeconds * 1000) return 'cooldown';
      if (!allowSend(account.id + ':' + purpose, time)) return 'capped';
      run(`INSERT INTO verification_codes(user_id,purpose,code_hash,expires,sent_at) VALUES (?,?,?,?,?)
        ON CONFLICT(user_id,purpose) DO UPDATE SET code_hash=excluded.code_hash, expires=excluded.expires,
        sent_at=excluded.sent_at, attempts=0`,
        account.id, purpose, hashCode(purpose, account.id, code), time + codeMinutes * 60_000, time);
      return true;
    });
    if (issued !== true) return issued;
    try {
      await delivery.send({channel:'email', to:account.email, purpose, code, minutes:codeMinutes, language:account.language, text:message({purpose, code, minutes:codeMinutes, language:account.language})});
    } catch (error) {
      // An undelivered code must not block an immediate retry.
      run('DELETE FROM verification_codes WHERE user_id=? AND purpose=? AND sent_at=?', account.id, purpose, time);
      throw error;
    }
    audit(account.id, purpose + '_code_sent', account.id);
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

  return {
    // Same response whether or not the account exists, to avoid revealing accounts.
    'POST /api/password/forgot': async ({body, req}) => {
      limit(req, body.email);
      const account = get('SELECT id,email,language FROM users WHERE email=? AND deleted_at IS NULL', readEmail(body));
      if (account) {
        // Do not reveal account existence through the provider's response time.
        void issue(account, 'password_reset').catch(error => report(error, 'password reset email'));
      }
      return {ok:true};
    },
    'POST /api/password/reset': async ({body, req}) => {
      limit(req, body.email);
      const email = readEmail(body);
      const code = readCode(body);
      const password = typeof body.newPassword === 'string' ? body.newPassword : '';
      if (password.length < 12 || password.length > 128) fail(400, 'Choose a new password of 12–128 characters.');
      const hash = await passwordHash(password);
      const account = get('SELECT id FROM users WHERE email=?', email);
      const reset = account && transaction(() => {
        if (!consume(account.id, 'password_reset', code)) return false;
        // Until now anyone could have opened this account with someone else's address. Its owner is here, so any
        // other way in that was added before has to go.
        if (!get('SELECT email_verified_at FROM users WHERE id=?', account.id).email_verified_at) {
          run('DELETE FROM identities WHERE user_id=?', account.id);
          run('UPDATE users SET phone_verified_at=NULL WHERE id=?', account.id);
        }
        run(`UPDATE users SET password=?, password_set=1, email_verified_at=coalesce(email_verified_at,?) WHERE id=?`,
          hash, new Date(now()).toISOString(), account.id);
        run('DELETE FROM sessions WHERE user_id=?', account.id);
        audit(account.id, 'password_reset_completed', account.id);
        return true;
      });
      if (!reset) fail(400, invalidCode);
      return {ok:true};
    },
    'POST /api/account/email/send-code': async ({user}) => {
      if (!user) fail(401, 'Sign in to verify your email.');
      if (user.link_only) fail(409, 'Add an email first.');
      if (get('SELECT email_verified_at FROM users WHERE id=?', user.id).email_verified_at) fail(409, 'Your email is already verified.');
      try {
        const issued = await issue(user, 'email_verification');
        if (issued === 'cooldown') fail(429, `Wait ${resendSeconds} seconds before requesting another code.`);
        if (issued === 'capped') fail(429, 'You have requested too many codes today. Try again tomorrow.');
      } catch (error) {
        if (error.status) throw error;
        void report(error, 'email verification code');
        fail(503, 'We could not send a code right now. Please try again later.');
      }
      return {ok:true};
    },
    'POST /api/account/email/verify': async ({body, user, req}) => {
      if (!user) fail(401, 'Sign in to verify your email.');
      limit(req, user.id);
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
}
