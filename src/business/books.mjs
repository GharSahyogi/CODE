// Who owes money and since when, reminders to pay, and what professionals have been paid.
// Everything here is a record. Nothing on this site moves money.
import { indiaDate } from '../../public/agreement-terms.js';
import { requireRole } from '../auth.mjs';
import { alreadyPaid, askFirst, paymentNumber, sameDay, wantsAnother } from '../attempts.mjs';
import { fail } from '../http.mjs';
import { paise } from '../money.mjs';
import { notifier } from '../notifications.mjs';
import { daytime } from '../nudges.mjs';
import { dateOf, field, recordId } from '../validation.mjs';
import { everyAgreement, methods } from './agreements.mjs';
import { monthOf, statement } from './reports.mjs';
import { settingsStore } from './settings.mjs';

const epochDay = date => Date.parse(date + 'T00:00:00Z') / 86_400_000;
const reminderKinds = "('payment_due','payment_overdue','payment_reminder')";

// Families with something left to pay, the longest first. Payments they have told us about are taken into account.
export function owing(all, now = Date.now()) {
  const today = indiaDate(now);
  return everyAgreement(all, today).filter(item => item.totals.balance > 0).map(item => ({
    id:item.id, title:item.title, status:item.status, family_id:item.family_id, family_name:item.family_name, family_phone:item.family_phone, professional_name:item.professional_name,
    balance:item.totals.balance, since:item.owed_since, days:Math.max(0, epochDay(today) - epochDay(item.owed_since ?? today)),
    reported:item.payments.filter(payment => payment.status === 'reported').reduce((sum, payment) => sum + payment.amount_paise, 0)
  })).sort((a, b) => b.days - a.days || b.balance - a.balance);
}
export const lateDays = 7;
export const lateCount = (all, now) => owing(all, now).filter(item => item.days >= lateDays && item.balance > item.reported).length;

// Reminders the founder has switched on, once each for every payment that falls due, in the daytime.
// A reminder that was missed by more than a few days is not sent late.
const stages = [{ key:'due', from:0, until:3, kind:'payment_due' }, { key:'three', from:3, until:7, kind:'payment_overdue' }, { key:'seven', from:7, until:14, kind:'payment_overdue' }];
export function remindPayments(deps, now = Date.now()) {
  if (!daytime(now)) return 0;
  const { all, run, transaction } = deps;
  const wanted = settingsStore(deps).read('reminders');
  const notices = notifier(deps);
  let sent = 0;
  transaction(() => {
    const once = (kind, subject, round) => run('INSERT OR IGNORE INTO nudges(kind,subject,round,sent_at) VALUES (?,?,?,?)', kind, subject, round, now).changes;
    for (const item of owing(all, now)) {
      if (item.balance <= item.reported || !item.since) continue;
      const round = epochDay(item.since) * 10;
      const index = stages.findIndex(stage => item.days >= stage.from && item.days < stage.until);
      if (index >= 0 && wanted[stages[index].key] && once(stages[index].kind, item.id, round + index)) { notices.notify(item.family_id, stages[index].kind, item.id); sent++; }
      // The team always hears, whatever the family is sent.
      if (item.days >= lateDays && once('team_payment_overdue', item.id, round)) notices.admins('team_payment_overdue', item.id);
    }
  });
  return sent;
}

// Payments to a professional for one month. Cancelled entries stay visible to the team.
export const payoutsFor = (all, professional, month, forTeam = false) => all(`SELECT id,month,amount_paise,method,reference,paid_on,status,void_reason${forTeam ? ',(SELECT name FROM users WHERE id=created_by) AS recorded_by' : ''}
  FROM payouts WHERE professional_id=? AND month=? ${forTeam ? '' : "AND status='recorded'"} ORDER BY id DESC`, professional, month);

export function bookRoutes(deps) {
  const { get, all, run, transaction, audit, settings, now = Date.now } = deps;
  const notices = notifier(deps);
  return {
    'POST /api/admin/money': ({ body, user }) => {
      requireRole(user, 'admin');
      const period = monthOf({ month:body.month ?? indiaDate(now()).slice(0, 7) });
      const reminded = new Map(all(`SELECT subject,max(sent_at) AS sent_at FROM nudges WHERE kind IN ${reminderKinds} GROUP BY subject`).map(row => [row.subject, row.sent_at]));
      const families = owing(all, now()).map(({ family_id, ...item }) => ({ ...item, reminded_at:reminded.get(item.id) ?? null }));
      const professionals = all(`SELECT DISTINCT u.id,u.name,u.phone FROM users u WHERE u.role='professional' AND (u.id IN (SELECT professional_id FROM enquiries WHERE status='connected') OR u.id IN (SELECT professional_id FROM payouts WHERE month=?)) ORDER BY u.name,u.id`, period.month).map(person => {
        const { visits, monthly, minutes, total, unpriced, paid } = statement(all, person.id, period);
        return { ...person, visits:visits.length, minutes, total, paid, unpriced, monthly:monthly.length > 0, payouts:payoutsFor(all, person.id, period.month, true) };
      }).filter(person => person.visits || person.total || person.payouts.length);
      return { month:period.month, families, owed:families.reduce((sum, item) => sum + item.balance, 0), professionals, reminders:settings.read('reminders') };
    },

    'POST /api/admin/money/remind': ({ body, user }) => {
      requireRole(user, 'admin');
      const id = recordId(body, 'agreement');
      transaction(() => {
        const item = owing(all, now()).find(row => row.id === id);
        if (!item) fail(409, 'This family has nothing left to pay.');
        if (!run('INSERT OR IGNORE INTO nudges(kind,subject,round,sent_at) VALUES (?,?,?,?)', 'payment_reminder', id, epochDay(indiaDate(now())), now()).changes) fail(409, 'You already reminded this family today.');
        notices.notify(item.family_id, 'payment_overdue', id);
        audit(user.id, 'payment_reminder_sent', id);
      });
    },

    // Written down after the money has been sent some other way.
    'POST /api/admin/payouts/record': ({ body, user }) => {
      requireRole(user, 'admin');
      const { month } = monthOf(body);
      if (!methods.includes(body.method)) fail(400, 'Choose UPI, bank transfer or cash.');
      const amount = paise(body, 'amount');
      if (amount < 100) fail(400, 'Enter an amount of at least ₹1.');
      const paid_on = dateOf(body, 'paid_on', 'Date paid');
      if (paid_on > indiaDate(now())) fail(400, 'The date paid cannot be in the future.');
      if (month > indiaDate(now()).slice(0, 7)) fail(400, 'Choose a month that has started.');
      const reference = field(body, 'reference', 80, true);
      if (body.method !== 'cash' && !reference) fail(400, 'Enter the transaction reference.');
      const attempt = paymentNumber(body);
      if (alreadyPaid(get('SELECT * FROM payouts WHERE created_by=? AND attempt=?', user.id, attempt),
        { professional_id:recordId(body, 'professional'), month, method:body.method, amount_paise:amount, paid_on, reference })) return;
      transaction(() => {
        const person = get("SELECT id,name FROM users WHERE id=? AND role='professional' AND deleted_at IS NULL", recordId(body, 'professional'));
        if (!person) fail(404, 'Professional unavailable.');
        if (reference && get("SELECT 1 FROM payouts WHERE method=? AND reference=? COLLATE NOCASE AND status<>'void'", body.method, reference)) fail(409, 'A payment with this reference is already recorded.');
        const twin = body.method === 'cash' && !wantsAnother(body) && all(`SELECT o.*,u.name AS by_name FROM payouts o JOIN users u ON u.id=o.created_by
          WHERE o.professional_id=? AND o.month=? AND o.method='cash' AND o.amount_paise=? AND o.status<>'void' ORDER BY o.id DESC`, person.id, month, amount).find(row => sameDay(row, paid_on, now()));
        if (twin) askFirst('You already recorded a cash payment of this amount to them. Is this a second one?',
          { amount_paise:twin.amount_paise, paid_on:twin.paid_on, entered_at:twin.created_at, receipt_number:null, status:twin.status, by:twin.by_name, by_family:false });
        const id = Number(run('INSERT INTO payouts(professional_id,month,amount_paise,method,reference,paid_on,paid_to,created_by,created_at,attempt) VALUES (?,?,?,?,?,?,?,?,?,?)',
          person.id, month, amount, body.method, reference, paid_on, person.name, user.id, now(), attempt).lastInsertRowid);
        audit(user.id, 'payout_recorded', id);
        notices.notify(person.id, 'payout_recorded', id);
      });
    },
    'POST /api/admin/payouts/void': ({ body, user }) => {
      requireRole(user, 'admin');
      const id = recordId(body);
      const reason = field(body, 'reason', 300);
      transaction(() => {
        const item = get('SELECT * FROM payouts WHERE id=?', id);
        if (!item) fail(404, 'Payment unavailable.');
        if (item.status === 'void') fail(409, 'This entry is already cancelled.');
        run("UPDATE payouts SET status='void',void_reason=?,voided_by=?,voided_at=? WHERE id=?", reason, user.id, now(), id);
        audit(user.id, 'payout_cancelled', id);
        notices.notify(item.professional_id, 'payout_cancelled', id);
      });
    }
  };
}
