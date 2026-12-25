// Times a professional is really free, for those who chose to share them. Only open times are ever returned:
// never that a time is taken, or why.
import { dayParts, weekdays } from '../public/areas.js';
import { requireRole } from './auth.mjs';
import { fail } from './http.mjs';
import { dateOf, visitDuration } from './validation.mjs';
import { covers } from './routes/visits.mjs';

const hour = 3_600_000;
const india = 330 * 60_000;
export const openingDays = 14;
// A family needs time to hear back, and the professional needs time to plan.
export const noticeHours = 24;
export const localTime = time => new Date(time + india).toISOString().slice(0, 16);

const busySql = `SELECT v.starts_at,v.ends_at FROM visits v JOIN enquiries e ON e.id=v.enquiry_id WHERE e.professional_id=? AND v.ends_at>?
  AND (v.status='confirmed' OR (v.status='offered' AND coalesce((SELECT f.starts_at FROM visits f WHERE f.id=v.series_id),v.starts_at)>?))
  UNION ALL SELECT starts_at,ends_at FROM professional_time_off WHERE professional_id=? AND withdrawn_at IS NULL AND ends_at>?`;
const busyTimes = (all, id, now) => all(busySql, id, now, now, id, now);
const free = (busy, start, end) => busy.every(item => item.starts_at >= end || item.ends_at <= start);

// from: leave out days before this date in India, when a family wants to start later.
export function openTimes(all, profile, minutes, now, from = '') {
  if (!profile.avail_days || !profile.avail_periods) return [];
  const busy = busyTimes(all, profile.user_id, now);
  const length = minutes * 60_000;
  const first = Math.ceil((now + noticeHours * hour + india) / hour) * hour - india;
  const until = now + openingDays * 24 * hour;
  const days = new Map();
  for (let start = first; start < until; start += hour) {
    if (!covers(profile, start, start + length) || !free(busy, start, start + length)) continue;
    const local = localTime(start);
    if (local.slice(0, 10) < from) continue;
    if (!days.has(local.slice(0, 10))) days.set(local.slice(0, 10), []);
    days.get(local.slice(0, 10)).push(local.slice(11));
  }
  return [...days].map(([date, times]) => ({ date, times }));
}
export const isOpen = (all, profile, start, end, now) => start >= now + noticeHours * hour && start < now + openingDays * 24 * hour &&
  Boolean(profile.avail_days && profile.avail_periods) && covers(profile, start, end) && free(busyTimes(all, profile.user_id, now), start, end);

// The weekly pattern that a single visit needs, so a request for one time still matches.
export function patternOf(start, end) {
  let avail_days = 0;
  let avail_periods = 0;
  for (let time = start; time < end; time = (Math.floor((time + india) / hour) + 1) * hour - india) {
    const local = new Date(time + india);
    const clock = local.getUTCHours();
    avail_days |= 1 << (local.getUTCDay() + 6) % weekdays.length;
    avail_periods |= 1 << (clock < 6 || clock >= 21 ? dayParts.length - 1 : clock < 12 ? 0 : clock < 17 ? 1 : 2);
  }
  return { avail_days, avail_periods };
}

export function openingRoutes({ get, all, run, transaction, audit, listedPerson, now = Date.now }) {
  return {
    'POST /api/directory/openings': ({ body, user }) => {
      requireRole(user, 'family');
      const minutes = visitDuration(body) ?? 60;
      const person = listedPerson(body);
      if (!person?.openings_consent_at) fail(404, 'Open times aren’t shared for this professional.');
      const from = body.from === undefined || body.from === '' ? '' : dateOf(body, 'from', 'Start date');
      return { minutes, days:openTimes(all, person, minutes, now(), from) };
    },
    // Separate from the profile, so changing it does not send the profile back for review.
    'POST /api/profile/openings': ({ body, user }) => {
      requireRole(user, 'professional');
      if (typeof body.enabled !== 'boolean') fail(400, 'Choose whether to share your open times.');
      transaction(() => {
        const profile = get('SELECT directory_consent_at FROM professionals WHERE user_id=?', user.id);
        if (!profile) fail(409, 'Create your profile first.');
        if (body.enabled && !profile.directory_consent_at) fail(409, 'Share your profile in the directory first. You can change this in Edit profile.');
        run('UPDATE professionals SET openings_consent_at=? WHERE user_id=?', body.enabled ? new Date(now()).toISOString() : null, user.id);
        audit(user.id, body.enabled ? 'openings_shared' : 'openings_hidden', user.id);
      });
    }
  };
}
