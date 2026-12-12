// Persistent in-app notifications. Each row stores a kind and the id it refers
// to; the text is chosen when it is read, so wording can change without a
// migration. Email, SMS and push delivery can later fan out from notify().
const messages = {
  requirement_submitted: 'A family submitted a new support request.',
  introduction_requested: 'You have a new introduction request. Review it on your dashboard.',
  introduction_accepted: 'A professional accepted your introduction. Decide whether to continue.',
  introduction_declined: 'The professional declined this introduction. Our team will look for someone else.',
  family_accepted: 'A family agreed to continue with an introduction. It is ready to connect.',
  family_accepted_professional: 'The family agreed to continue. Our team will connect you shortly.',
  family_declined: 'The family decided not to continue with this introduction.',
  introduction_connected: 'Your introduction is now connected.',
  request_cancelled: 'A family cancelled a request you were introduced to.',
  introduction_withdrawn: 'An introduction was withdrawn. Our team will look for another professional.',
  profile_approved: 'Our team approved your profile.'
};
export const notificationKinds = Object.keys(messages);

export function notifier({ get, all, run }) {
  function notify(userId, kind, subject) {
    if (!Object.hasOwn(messages, kind)) throw new Error('Unknown notification kind ' + kind);
    run('INSERT INTO notifications(user_id,kind,subject,created_at) VALUES (?,?,?,?)', userId, kind, subject, Date.now());
  }
  return {
    notify,
    admins(kind, subject) {
      for (const { id } of all("SELECT id FROM users WHERE role='admin'")) notify(id, kind, subject);
    },
    // The family and professional on an introduction.
    parties(enquiryId) {
      return get(`SELECT r.family_id AS family, e.professional_id AS professional FROM enquiries e
        JOIN requirements r ON r.id=e.requirement_id WHERE e.id=?`, enquiryId);
    },
    list(userId, limit = 30) {
      const items = all(`SELECT id,kind,subject,created_at,read_at FROM notifications WHERE user_id=?
        ORDER BY id DESC LIMIT ?`, userId, limit).map(item => ({ ...item, message: messages[item.kind] ?? 'You have an update.' }));
      const { unread } = get('SELECT count(*) AS unread FROM notifications WHERE user_id=? AND read_at IS NULL', userId);
      return { notifications: items, unread };
    }
  };
}
