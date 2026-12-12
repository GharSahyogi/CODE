import { fail } from '../http.mjs';
import { notifier } from '../notifications.mjs';

export function notificationRoutes({ get, all, run }) {
  const notices = notifier({ get, all, run });
  const signedIn = user => { if (!user) fail(401, 'Sign in to see your notifications.'); };
  return {
    'GET /api/notifications': ({ user }) => {
      signedIn(user);
      return notices.list(user.id);
    },
    // { id } marks one notification read; {} marks them all.
    'POST /api/notifications/read': ({ body, user }) => {
      signedIn(user);
      if (body.id !== undefined && !(Number.isSafeInteger(body.id) && body.id > 0)) fail(400, 'Choose a notification.');
      if (body.id === undefined) run('UPDATE notifications SET read_at=? WHERE user_id=? AND read_at IS NULL', Date.now(), user.id);
      else if (!run('UPDATE notifications SET read_at=coalesce(read_at,?) WHERE id=? AND user_id=?', Date.now(), body.id, user.id).changes) {
        fail(404, 'Notification unavailable.');
      }
      return { ok: true, unread: get('SELECT count(*) AS unread FROM notifications WHERE user_id=? AND read_at IS NULL', user.id).unread };
    }
  };
}
