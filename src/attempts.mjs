// Saving something once, however often it is sent. A form gives each thing it saves its own number (attempt) and sends the
// same number when it tries again, for example after the connection dropped before the answer came back.
import { createHash } from 'node:crypto';
import { fail } from './http.mjs';

const keptFor = 7 * 86_400_000;
export const askFirst = message => { throw Object.assign(new Error(message), { status:409, code:'repeat' }); };
export const pruneAttempts = ({ run }, now = Date.now()) => run('DELETE FROM attempts WHERE created_at<?', now - keptFor);

const digest = ({ attempt, again, ...body }) => createHash('sha256').update(JSON.stringify(Object.entries(body).sort(([a], [b]) => a < b ? -1 : 1))).digest('base64url');

// Clients that send no attempt work as before, and still get the questions about lookalikes.
export function attempts({ get, run, now = Date.now }) {
  const number = body => {
    if (body.attempt === undefined || body.attempt === '') return null;
    if (typeof body.attempt !== 'string' || !/^[a-zA-Z0-9-]{16,64}$/.test(body.attempt)) fail(400, 'Refresh the page and try again.');
    return body.attempt;
  };
  return {
    // True when exactly this was already saved, so the answer is the same as the first time.
    done(user, kind, body) {
      const saved = number(body) && get('SELECT digest FROM attempts WHERE user_id=? AND attempt=? AND kind=?', user.id, body.attempt, kind);
      if (!saved) return false;
      if (saved.digest !== digest(body)) fail(409, 'What you sent first was saved. Refresh the page to see it before you send anything else.');
      return true;
    },
    // Call inside the transaction that saves it, so both happen or neither does.
    keep(user, kind, body) {
      if (number(body)) run('INSERT INTO attempts(user_id,attempt,kind,digest,created_at) VALUES (?,?,?,?,?)', user.id, body.attempt, kind, digest(body), now());
    }
  };
}
// The person has seen that it looks like a second one, and wants it.
export const wantsAnother = body => body.again === true || body.again === 'true';
