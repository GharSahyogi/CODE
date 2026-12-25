// Saving something once, however often it is sent. A form gives each thing it saves its own number (attempt) and sends the
// same number when it tries again, for example after the connection dropped before the answer came back.
import { createHash } from 'node:crypto';
import { indiaDate } from '../public/agreement-terms.js';
import { fail } from './http.mjs';

const keptFor = 7 * 86_400_000;
// like: the earlier one, for the person to compare with.
export const askFirst = (message, like) => { throw Object.assign(new Error(message), { status:409, code:'repeat', like }); };
export const pruneAttempts = ({ run }, now = Date.now()) => run('DELETE FROM attempts WHERE created_at<?', now - keptFor);

const digest = ({ attempt, again, ...body }) => createHash('sha256').update(JSON.stringify(Object.entries(body).sort(([a], [b]) => a < b ? -1 : 1))).digest('base64url');

function number(body) {
  if (body.attempt === undefined || body.attempt === '') return null;
  if (typeof body.attempt !== 'string' || !/^[a-zA-Z0-9-]{16,64}$/.test(body.attempt)) fail(400, 'Refresh the page and try again.');
  return body.attempt;
}
const changed = () => fail(409, 'What you sent first was saved. Refresh the page to see it before you send anything else.');

// Payments always need a number, and it is kept with the payment for good.
export const paymentNumber = body => number(body) ?? fail(400, 'Refresh the page and try again.');
// True when this payment was already saved. row: what was saved with this number, if anything. sent: what was sent now.
export function alreadyPaid(row, sent) {
  if (!row) return false;
  if (Object.entries(sent).some(([key, value]) => row[key] !== value)) changed();
  if (row.status === 'void') fail(409, 'This was cancelled after you sent it, so it was not recorded again. To record it again, refresh the page first.');
  return true;
}
// A lookalike has no reference to tell it apart: the same cash on the same day. Around midnight a refreshed page fills in the
// new day, so one entered as "today" a few hours ago, before the date changed, counts as well.
const lateHours = 6;
export function sameDay(row, paid_on, time) {
  return row.paid_on === paid_on || (paid_on === indiaDate(time) && row.paid_on < paid_on && row.paid_on === indiaDate(row.created_at) && time - row.created_at < lateHours * 3_600_000);
}

// Other forms may leave the number out. They work as before, and still get the questions about lookalikes.
export function attempts({ get, run, now = Date.now }) {
  return {
    // True when exactly this was already saved, so the answer is the same as the first time.
    done(user, kind, body) {
      const saved = number(body) && get('SELECT digest FROM attempts WHERE user_id=? AND attempt=? AND kind=?', user.id, body.attempt, kind);
      if (!saved) return false;
      if (saved.digest !== digest(body)) changed();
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
