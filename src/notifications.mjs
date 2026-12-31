import { inHindi } from '../public/translate.js';

// Persistent in-app notifications. Each row stores a kind and the id it refers
// to; the text is chosen when it is read, so wording can change without a
// migration. notify() also queues an email copy for verified, opted-in
// accounts; sendDueEmails() delivers the queue with retries. SMS and push can
// fan out from notify() the same way later.
const messages = {
  agreement_offered: 'Your subscription is ready to start. Read the price and terms, then decide.',
  agreement_withdrawn: 'We withdrew the terms that were waiting for your answer.',
  agreement_accepted: 'A family accepted their agreement.',
  agreement_declined: 'A family declined an agreement. Talk to them before offering another.',
  agreement_started: 'A family accepted the arrangement with you. See the details on your dashboard.',
  agreement_cancelled: 'A family cancelled their subscription. Open Agreements to see their last day.',
  agreement_ended: 'An agreement has ended or has an end date. See your dashboard for the last day.',
  package_ending: 'Your package ends in two weeks. See your dashboard for the last day, and write to us if you’d like to carry on.',
  package_ended: 'This package is complete, and its regular visits have stopped. See your dashboard.',
  team_package_ending: 'A family’s package ends in two weeks. Ask them whether they’d like to carry on.',
  team_package_ended: 'A family’s package is complete. If they’re carrying on, send them new terms.',
  payment_due: 'A payment is due. Open your dashboard to see the amount and how to pay.',
  payment_overdue: 'A payment is still waiting. Open your dashboard to see the amount, or write to us in Support if something is wrong.',
  payout_recorded: 'We recorded a payment to you. See your monthly statement.',
  payout_cancelled: 'We corrected a payment to you. See your monthly statement.',
  team_payment_overdue: 'A family has owed money for a week. Open Money to see who, and call them.',
  visits_ending: 'Regular visits now have a last day, but their agreement carries on. End the agreement too if the work is finished.',
  payment_reported: 'A family says they have paid. Check the account, then confirm the payment.',
  payment_recorded: 'We recorded your payment. Your receipt is ready.',
  refund_recorded: 'We recorded a refund to you. The receipt is ready.',
  charge_reduced: 'We took an amount off what you owe. See your agreement for the reason.',
  payment_cancelled: 'We corrected an entry in your payments. See your agreement for the reason.',
  introduction_waiting: 'A family is still waiting for your answer. Please accept or decline.',
  decision_waiting: 'A professional is ready for you and is waiting for you to decide.',
  agreement_waiting: 'Your subscription is ready to start. Read the terms, then accept or decline.',
  visit_answer_waiting: 'A proposed visit time is still waiting for your answer.',
  team_request_waiting: 'A new subscription has waited a day for a professional.',
  team_introduction_stalled: 'A professional hasn’t answered a family for two days. Consider asking someone else.',
  team_payment_waiting: 'A payment that a family reported has waited a day to be checked.',
  team_support_waiting: 'A support message has waited a day for an answer.',
  team_safety_waiting: 'URGENT: a safety concern still has nobody looking after it. Open Safety now.',
  safety_urgent: 'URGENT: someone reported a safety concern. Open Safety now.',
  safety_reported: 'Someone reported a safety concern. Open Safety to read it.',
  safety_updated: 'There is new information on a safety concern.',
  safety_progress: 'There is an update on the safety concern you reported. Open Safety on your dashboard.',
  attendance_corrected: 'Our team corrected the record of one of your visits. See your schedule for the reason.',
  direct_request: 'A family chose you from the directory. Read what they need, then accept or decline.',
  direct_connected: 'A professional accepted a family who chose them. They are now connected.',
  visit_booked: 'You’re connected, and the first visit is booked. Check your schedule.',
  area_opened: 'A service you were waiting for is now open to you. Choose your plan.',
 support_created:'A private support request needs review. Open Support in your dashboard.',
 support_updated:'A private support request has an update. Open Support in your dashboard.',
 visit_reminder:'You have a confirmed visit within the next 24 hours. Check your schedule for the time and any updates.',
 visit_started:'Your professional recorded the start of your visit. Check your schedule.',
 visit_attendance_confirmed:'The family confirmed that the completed visit took place.',

 replacement_requested:'A family requested a replacement. Review the affected visit.',
 replacement_proposed:'You have been proposed for a replacement visit. Review and accept or decline.',
 replacement_declined:'The proposed professional declined. Choose another replacement.',
 replacement_accepted:'A replacement professional accepted. Review and confirm the transfer.',
 replacement_confirmed:'A visit has been transferred to a replacement professional. Check your schedule.',
 replacement_withdrawn:'A replacement request was withdrawn. Check the original visit schedule.',

  visit_reschedule_requested: 'A family requested a new visit time. Review the visit and offer an alternative.',
  visit_time_off: 'Your professional is unavailable for an upcoming visit. Review your dashboard to arrange another time.',
  visit_availability_restored: 'Your professional is available again for an affected visit. Review your schedule.',
  time_off_conflict: 'Professional time off overlaps confirmed visits. Review the visits needing attention.',
  time_off_saved: 'A professional added time off. Review the availability schedule.',
  time_off_withdrawn: 'A professional withdrew time off. Review the updated schedule.',
  series_offered: 'A professional proposed weekly visits. Review all dates in your dashboard.',
  series_confirmed: 'A family confirmed weekly visits. Check the dates in your schedule.',
  series_cancelled: 'Upcoming weekly visits were cancelled. Check the remaining dates in your schedule.',
  visit_offered: 'A professional offered a visit time. Review it in your dashboard.',
  visit_confirmed: 'A family confirmed a visit. Check your schedule.',
  visit_moved: 'A family changed a visit time. Check your schedule.',
  routine_offered: 'Regular visits have been suggested for you. Check the days and time, then accept or decline.',
  routine_offered_for_you: 'Our team suggested regular visits to a family for you. Check the days and time on your dashboard.',
  routine_accepted: 'A family accepted your regular visits. Check your schedule.',
  routine_declined: 'A family declined the regular visits. You can suggest other days or another time.',
  routine_ending: 'Your regular visits now have a last day. See your dashboard.',
  routine_answer_waiting: 'Regular visits are still waiting for your answer. Check the days and time, then accept or decline.',
  feedback_waiting: 'How is it going? Tell our team on your dashboard. Only we will read it.',
  sign_in_added: 'A new way to sign in was added to your account. If this wasn’t you, open Account and remove it, then change your password.',
  copy_downloaded: 'An administrator downloaded a backup of the whole site. If you didn’t expect this, talk to your team and open Activity.',
  team_copy_due: 'It’s two weeks since anyone downloaded a backup. Open Backups and keep a new one somewhere safe.',
  contact_received: 'Someone wrote to you from the Help page. Open Help messages and reply to them.',
  team_contact_waiting: 'A message from the Help page has waited a day for an answer. Open Help messages.',
  feedback_unhappy: 'A family says things could be better. Open Feedback and call them.',
  check_expiring: 'One of your checks runs out soon. Get a new document ready, so your visits can carry on. Your dashboard shows which one.',
  team_check_expiring: 'A professional’s check runs out soon. Open Professionals, Renewal due, and arrange a new one.',
  visit_finish_waiting: 'You have a finished visit that is not marked complete. Mark it on your dashboard, so it counts.',
  team_no_agreement: 'A professional has started working for a family with no agreement. Open Agreements to prepare one.',
  visit_place_saved: 'A family added or changed the address for a visit. Open your dashboard to see it.',
  visit_place_waiting: 'Your visit is booked. Add the address, so the professional knows where to come.',
  visit_cancelled: 'A scheduled visit was cancelled. Check your dashboard.',
  visit_declined: 'A family declined a proposed time. You can offer another time.',
  visit_withdrawn: 'A proposed visit time is no longer available.',
  visit_completed: 'Your professional marked a visit complete.',
  requirement_submitted: 'A family chose a plan. Find them a professional.',
  introduction_requested: 'A family needs someone with your skills. Read what they need on your dashboard, then accept or decline.',
  relief_requested: 'Our team asks whether you could share a family’s regular visits with another professional. Read what they need, then accept or decline.',
  relief_declined: 'Someone you asked to share a family’s visits won’t be doing it. Open Matches to ask another professional.',
  relief_withdrawn: 'You’re no longer needed to share a family’s regular visits. You don’t need to do anything.',
  relief_withdrawn_family: 'A professional who was going to share your visits no longer will. Your other visits stay as they are.',
  introduction_accepted: 'A professional is ready for you. See their checks and decide.',
  introduction_declined: 'That professional isn’t available. We’re looking for someone else.',
  family_accepted: 'A family approved their professional. They are ready to connect.',
  family_accepted_professional: 'The family approved you. Our team will confirm it shortly.',
  family_declined: 'The family decided not to continue.',
  introduction_connected: 'You’re matched. See your dashboard for what happens next.',
  request_cancelled: 'A family cancelled before starting. You don’t need to do anything.',
  introduction_withdrawn: 'Your professional is no longer available. Our team will look for another one.',
  profile_approved: 'Our team approved your profile.',
  checks_needed: 'Our team needs to complete your checks before offering you more work. Open your dashboard to see what is needed.'
};
export const notificationKinds = Object.keys(messages);
export const notificationMessage = kind => messages[kind] ?? 'You have an update.';
// Turns our English into the language of the account it is for.
export const sayIn = language => language === 'hi' ? inHindi : text => text;

// Minutes to wait before each retry after a failed send.
export const retryMinutes = [1, 5, 30, 120];

// Regular visits would mean two or more emails a day, so these stay in the app and on the phone.
const everyday = new Set(['visit_started', 'visit_completed', 'visit_attendance_confirmed']);

export function notifier({ get, all, run }) {
  function notify(userId, kind, subject) {
    if (!Object.hasOwn(messages, kind)) throw new Error('Unknown notification kind ' + kind);
    const now = Date.now();
    const { lastInsertRowid } = run('INSERT INTO notifications(user_id,kind,subject,created_at) VALUES (?,?,?,?)', userId, kind, subject, now);
    // Only to addresses their owner has proved, so a mistyped email never receives them.
    const quiet = everyday.has(kind) && get('SELECT 1 FROM visits WHERE id=? AND routine_id IS NOT NULL', subject);
    if (!quiet && get(`SELECT 1 FROM users WHERE id=? AND email_notifications=1 AND email_verified_at IS NOT NULL AND deleted_at IS NULL`, userId)) {
      run('INSERT INTO email_outbox(notification_id,next_attempt_at) VALUES (?,?)', lastInsertRowid, now);
    }
    // A copy for each device that asked for notifications (src/push.mjs).
    run('INSERT INTO push_outbox(notification_id,device_id,next_attempt_at) SELECT ?,id,? FROM push_devices WHERE user_id=?', lastInsertRowid, now, userId);
  }
  return {
    notify,
    admins(kind, subject) {
      for (const { id } of all("SELECT id FROM users WHERE role='admin' AND deleted_at IS NULL")) notify(id, kind, subject);
    },
    // The family and professional on an introduction.
    parties(enquiryId) {
      return get(`SELECT r.family_id AS family, e.professional_id AS professional FROM enquiries e
        JOIN requirements r ON r.id=e.requirement_id WHERE e.id=?`, enquiryId);
    },
    list(userId, before = Number.MAX_SAFE_INTEGER) {
      const limit = 30;
      const items = all(`SELECT id,kind,subject,created_at,read_at FROM notifications WHERE user_id=? AND id<? ORDER BY id DESC LIMIT ?`, userId, before, limit + 1);
      const { unread } = get('SELECT count(*) AS unread FROM notifications WHERE user_id=? AND read_at IS NULL', userId);
      const notifications = items.slice(0, limit).map(item => ({ ...item, message: notificationMessage(item.kind) }));
      return { notifications, unread, ...(items.length > limit ? {nextBefore: notifications.at(-1).id} : {}) };
    }
  };
}

// Sends queued notification emails that are due. Each row is claimed before the
// network call so an overlapping run cannot send it twice.
export async function sendDueEmails({ get, all, run }, delivery, { now = Date.now, origin = 'https://gharsahyogi.in', limit = 20, onGiveUp = () => {} } = {}) {
  const due = all(`SELECT id FROM email_outbox
    WHERE sent_at IS NULL AND failed_at IS NULL AND next_attempt_at<=? ORDER BY id LIMIT ?`, now(), limit);
  let sent = 0;
  for (const {id} of due) {
    // Another worker may have claimed this row while the previous send was in flight.
    const time = now();
    if (!run(`UPDATE email_outbox SET next_attempt_at=?
      WHERE id=? AND next_attempt_at<=? AND sent_at IS NULL AND failed_at IS NULL`,
      time + 10 * 60_000, id, time).changes) continue;
    // Read current preferences immediately before delivery, not at batch start.
    const item = get(`SELECT o.id, o.attempts, n.kind, n.subject, u.email, u.language, u.email_notifications, u.email_verified_at, u.deleted_at
      FROM email_outbox o JOIN notifications n ON n.id=o.notification_id JOIN users u ON u.id=n.user_id
      WHERE o.id=?`, id);
    if (!item) continue;
    if (!item.email_notifications || !item.email_verified_at || item.deleted_at) {
      run('UPDATE email_outbox SET failed_at=?, last_error=? WHERE id=?', now(), 'Recipient opted out or is unavailable.', item.id);
      continue;
    }
    if(item.kind==='visit_reminder' && !get(`SELECT 1 FROM visits v JOIN enquiries e ON e.id=v.enquiry_id
      WHERE v.id=? AND v.status='confirmed' AND v.starts_at>?
      AND NOT EXISTS (SELECT 1 FROM professional_time_off t WHERE t.professional_id=e.professional_id
        AND t.withdrawn_at IS NULL AND t.starts_at<v.ends_at AND t.ends_at>v.starts_at)`,item.subject,now())) {
      run('UPDATE email_outbox SET failed_at=?,last_error=? WHERE id=?',now(),'Visit reminder is no longer applicable.',item.id);
      continue;
    }
    try {
      const say = sayIn(item.language);
      await delivery.sendNotice({
        to: item.email,
        subject: say('Update from GharSahyogi'),
        text: [notificationMessage(item.kind), `Open your updates: ${new URL('/#updates', origin).href}`,
          'You can turn off these emails in Account settings.'].map(say).join('\n\n')
      });
      run('UPDATE email_outbox SET sent_at=?, attempts=attempts+1, last_error=NULL WHERE id=?', now(), item.id);
      sent++;
    } catch (error) {
      const attempts = item.attempts + 1;
      const message = String(error?.message ?? error).slice(0, 200);
      // One first try plus one retry per retryMinutes entry, then give up.
      if (attempts > retryMinutes.length) {
        run('UPDATE email_outbox SET attempts=?, failed_at=?, last_error=? WHERE id=?', attempts, now(), message, item.id);
        onGiveUp(error);
      } else {
        run('UPDATE email_outbox SET attempts=?, next_attempt_at=?, last_error=? WHERE id=?', attempts, now() + retryMinutes[attempts - 1] * 60_000, message, item.id);
      }
    }
  }
  return sent;
}
