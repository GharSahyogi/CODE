// An agreement fixes what a family pays for a connected professional. The team offers it, and it starts only
// when the family accepts. Payments are recorded against it, never edited: a mistake is cancelled with a reason.
import QRCode from 'qrcode';
import { agreementTotals, coveredUntil, indiaDate, lastDayAfterNotice, leftToPay, periodStart, settledTotals, takenOff, unitsPaid } from '../../public/agreement-terms.js';
import { requireRole } from '../auth.mjs';
import { alreadyPaid, askFirst, attempts, paymentNumber, sameDay, wantsAnother } from '../attempts.mjs';
import { fail } from '../http.mjs';
import { paise } from '../money.mjs';
import { notifier } from '../notifications.mjs';
import { dateOf, field, recordId } from '../validation.mjs';
import { limitRoutines, stopEverything, stopRoutines } from '../routines.mjs';
import { discounted, memberDiscount } from './founding-discount.mjs';
import { readTerms } from './plans.mjs';
import { policiesToAccept } from './policies.mjs';

export const pageSize = 20;
export const methods = ['upi', 'bank', 'cash'];
const payUnits = ['visit', 'hour', 'month'];

// The completed visits for a request, including any that a replacement did. CROSS JOIN makes SQLite start from the
// request instead of reading every visit: this runs for every agreement whenever the team looks at what is owed.
const workFor = request => `SELECT v.id,v.starts_at,date((v.starts_at+19800000)/1000,'unixepoch') AS day FROM enquiries e CROSS JOIN visits v ON v.enquiry_id=e.id WHERE e.requirement_id=${request} AND v.status='completed'
  UNION SELECT v.id,v.starts_at,date((v.starts_at+19800000)/1000,'unixepoch') FROM enquiries e CROSS JOIN visits o ON o.enquiry_id=e.id CROSS JOIN visit_replacements x ON x.visit_id=o.id CROSS JOIN visits v ON v.id=x.new_visit_id WHERE e.requirement_id=${request} AND o.status='moved' AND v.status='completed'`;
const columns = `a.id,a.enquiry_id,i.requirement_id,a.family_id,a.professional_id,a.plan_id,a.category,a.title,a.includes,a.visits,a.visit_minutes,a.price_paise,a.full_price_paise,a.discount_percent,a.period,a.months,a.monthly_price_paise,
  a.notice_days,a.starts_on,a.ends_on,a.status,a.revision,a.end_reason,a.created_at,a.answered_at,p.name AS professional_name,
  (SELECT count(*) FROM (${workFor('i.requirement_id')}) w WHERE w.day>=a.starts_on AND (a.ends_on IS NULL OR w.day<=a.ends_on)) AS completed_visits`;
const from = `FROM agreements a JOIN enquiries i ON i.id=a.enquiry_id JOIN users p ON p.id=a.professional_id JOIN users f ON f.id=a.family_id`;

const reductionsOf = (all, id, forTeam = false) => all(`SELECT id,amount_paise,reason,created_at,voided_at,void_reason${forTeam ? ',(SELECT name FROM users WHERE id=created_by) AS recorded_by' : ''} FROM charge_reductions WHERE agreement_id=? ORDER BY id DESC`, id);
function withPayments(all, items, forTeam = false, today = indiaDate()) {
  return items.map(item => {
    const payments = all(`SELECT id,kind,status,method,amount_paise,taken_off_paise,extra_paise,reference,paid_on,receipt_number,created_at,void_reason
      ${forTeam ? ',(SELECT name FROM users WHERE id=recorded_by) AS recorded_by' : ''} FROM payments WHERE agreement_id=? ORDER BY id DESC`, item.id);
    const reductions = reductionsOf(all, item.id, forTeam);
    const totals = agreementTotals({ ...item, reductions }, payments, today);
    return { ...item, payments, reductions, totals, ...dueDates(all, item, totals) };
  });
}
// Since when a family has owed, or when the next week or month falls due. A price for each visit is due when the visit is complete.
function dueDates(all, item, totals) {
  if (!['active', 'ended'].includes(item.status)) return { owed_since:null, next_due:null };
  const paid = unitsPaid(item, totals);
  if (totals.balance > 0) return { owed_since:item.period !== 'visit' ? periodStart(item, paid) : all(`SELECT day FROM (${workFor('?')}) WHERE day>=? AND day<=? ORDER BY starts_at LIMIT 1 OFFSET ?`,
    item.requirement_id, item.requirement_id, item.starts_on, item.ends_on ?? '9999', paid)[0]?.day ?? item.starts_on, next_due:null };
  const next = item.period === 'visit' || (item.months && paid) ? null : periodStart(item, paid);
  return { owed_since:null, next_due:next && item.status === 'active' && !(item.ends_on && item.ends_on < next) ? next : null };
}
// Every agreement that has ever charged something, for the team's lists of what is owed.
export const everyAgreement = (all, today = indiaDate()) => withPayments(all, all(`SELECT ${columns},f.name AS family_name,f.phone AS family_phone ${from} WHERE a.status IN ('active','ended')`), true, today);
export const familyAgreements = (all, id, today = indiaDate()) => withPayments(all, all(`SELECT ${columns} ${from} WHERE a.family_id=? AND a.status<>'withdrawn' ORDER BY a.status='offered' DESC,a.status='active' DESC,a.id DESC LIMIT 50`, id), false, today);
// Professionals see what they are paid, never what the family pays.
export const professionalAgreements = (all, id) => all(`SELECT a.id,a.enquiry_id,a.category,a.title,a.includes,a.visits,a.visit_minutes,a.starts_on,a.ends_on,a.status,a.pay_paise,a.pay_unit
  FROM agreements a WHERE a.professional_id=? AND a.status IN ('active','ended') ORDER BY a.status='active' DESC,a.id DESC LIMIT 50`, id);

// A package is charged once and doesn't renew, so it ends by itself the day after its last day. Ones accepted before the
// site set a last day get theirs here.
export function endPackages(deps, now = Date.now()) {
  const { all, run, transaction } = deps;
  let ended = 0;
  transaction(() => {
    for (const item of all("SELECT * FROM agreements WHERE status='active' AND months IS NOT NULL")) {
      const last = coveredUntil(item);
      if (last >= indiaDate(now)) {
        if (item.ends_on !== last) { run('UPDATE agreements SET ends_on=? WHERE id=?', last, item.id); limitRoutines(deps, item.enquiry_id, last, now); }
        continue;
      }
      run("UPDATE agreements SET status='ended',ends_on=?,end_reason='The package is complete',revision=revision+1 WHERE id=?", last, item.id);
      stopRoutines(deps, item.enquiry_id, last, now);
      const notices = notifier(deps);
      for (const person of [item.family_id, item.professional_id]) notices.notify(person, 'package_ended', item.id);
      notices.admins('team_package_ended', item.id);
      ended++;
    }
  });
  return ended;
}

// Used when an account closes. The records stay; the arrangement stops today.
export function endAgreements({ all, run, notify }, user, reason) {
  const mine = user.role === 'family' ? 'family_id' : 'professional_id';
  const other = user.role === 'family' ? 'professional_id' : 'family_id';
  for (const item of all(`SELECT id,status,${other} AS other FROM agreements WHERE ${mine}=? AND status IN ('offered','active')`, user.id)) {
    run(`UPDATE agreements SET status=?,ends_on=?,end_reason=?,revision=revision+1 WHERE id=?`, item.status === 'active' ? 'ended' : 'withdrawn', indiaDate(), reason, item.id);
    if (item.status === 'active') notify(item.other, 'agreement_ended', item.id);
  }
}

// GS/26-27/0001. India's financial year starts on 1 April. Numbers are never reused or skipped.
function nextNumber({ get, run }, kind, time) {
  const [year, month] = indiaDate(time).split('-').map(Number);
  const first = month >= 4 ? year : year - 1;
  const series = `${kind === 'refund' ? 'GSR' : 'GS'}/${String(first).slice(2)}-${String(first + 1).slice(2)}`;
  run(`INSERT INTO receipt_series(series,last) VALUES (?,1) ON CONFLICT(series) DO UPDATE SET last=last+1`, series);
  return `${series}/${String(get('SELECT last FROM receipt_series WHERE series=?', series).last).padStart(4, '0')}`;
}

// Turns a payment into a numbered receipt that keeps the business and family details of the day.
export function issueReceipt(deps, id, user, time) {
  const { get, run, settings } = deps;
  const payment = get(`SELECT p.*,f.name AS family FROM payments p JOIN agreements a ON a.id=p.agreement_id JOIN users f ON f.id=a.family_id WHERE p.id=?`, id);
  run(`UPDATE payments SET status='recorded',receipt_number=?,issued_by=?,issued_to=?,recorded_by=?,recorded_at=? WHERE id=?`,
    nextNumber(deps, payment.kind, time), JSON.stringify(settings.read('business')), payment.family, user?.id ?? null, time, id);
}

export function agreementRoutes(deps) {
  const { get, all, run, transaction, audit, settings, now = Date.now } = deps;
  const notices = notifier(deps);
  const sent = attempts({ get, run, now });
  const find = id => get('SELECT * FROM agreements WHERE id=?', id) ?? fail(404, 'Agreement unavailable.');
  function payment(body) {
    if (!methods.includes(body.method)) fail(400, 'Choose UPI, bank transfer or cash.');
    const amount = paise(body, 'amount');
    if (amount < 100) fail(400, 'Enter an amount of at least ₹1.');
    const paid_on = dateOf(body, 'paid_on', 'Date paid');
    if (paid_on > indiaDate(now())) fail(400, 'The date paid cannot be in the future.');
    const reference = field(body, 'reference', 80, true);
    if (body.method !== 'cash' && !reference) fail(400, 'Enter the transaction reference.');
    return { method:body.method, amount, paid_on, reference };
  }
  const insert = (agreement, kind, status, item, user, attempt) => Number(run(`INSERT INTO payments(agreement_id,kind,status,method,amount_paise,reference,paid_on,created_by,created_at,attempt,taken_off_paise,extra_paise)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`, agreement.id, kind, status, item.method, item.amount, item.reference, item.paid_on, user.id, now(), attempt, item.taken_off ?? 0, item.extra ?? 0).lastInsertRowid);
  // What is recorded on an agreement, worked out the way every screen does it.
  function sums(id) {
    const agreement = { ...all(`SELECT ${columns} ${from} WHERE a.id=?`, id)[0], reductions:reductionsOf(all, id) };
    const payments = all('SELECT kind,status,amount_paise,taken_off_paise,extra_paise FROM payments WHERE agreement_id=?', id);
    return { agreement, totals:settledTotals(agreement, payments, indiaDate(now())) };
  }
  // Splits a refund into what comes off the charge, what was paid ahead and what is extra. A refund never leaves a family owing more.
  const extraPart = body => body.kind !== 'refund' || body.extra === undefined || body.extra === '' ? 0 : paise(body, 'extra');
  function refundParts(body, id, amount) {
    const { agreement, totals } = sums(id);
    const extra = extraPart(body);
    if (extra > amount) fail(400, 'The extra part cannot be more than the refund.');
    const back = amount - extra;
    if (back > totals.paid) fail(409, 'That is more than this family has paid. If part of it is extra from us, enter that part under “Extra”.');
    if (back && agreement.status === 'active' && !['visits', 'ahead'].includes(body.refund_for)) fail(400, 'Choose what this refund is for.');
    if (body.refund_for === 'ahead' && agreement.status === 'active' && back > Math.max(0, -totals.balance)) fail(409, 'They haven’t paid that much ahead, so this would leave them owing it. If they don’t have to pay for some visits, choose that instead.');
    const taken_off = takenOff(agreement, totals, back, body.refund_for);
    if (taken_off > totals.due) fail(409, 'That is more than we have charged them. Record what they paid ahead as its own refund.');
    return { taken_off, extra };
  }
  const saved = (user, attempt, agreement, kind, item, extra = 0) => alreadyPaid(get('SELECT * FROM payments WHERE created_by=? AND attempt=?', user.id, attempt),
    { agreement_id:agreement, kind, method:item.method, amount_paise:item.amount, paid_on:item.paid_on, reference:item.reference, extra_paise:extra });
  // The same UPI or bank reference twice is almost always a mistake.
  function requireNew(item, except = 0) {
    if (item.reference && get(`SELECT 1 FROM payments WHERE method=? AND reference=? COLLATE NOCASE AND status<>'void' AND id<>?`, item.method, item.reference, except)) {
      fail(409, 'A payment with this reference is already recorded.');
    }
  }
  // Cash has no reference, so the same amount on the same day needs a second look.
  function askAboutCash(body, user, { agreement, kind, method, amount, paid_on }, only = ['reported', 'recorded'], except = 0) {
    if (method !== 'cash' || wantsAnother(body)) return;
    const twin = all(`SELECT p.*,u.name AS by_name,u.role AS by_role FROM payments p JOIN users u ON u.id=coalesce(p.recorded_by,p.created_by)
      WHERE p.agreement_id=? AND p.kind=? AND p.method='cash' AND p.amount_paise=? AND p.status<>'void' AND p.id<>? ORDER BY p.id DESC`, agreement, kind, amount, except)
      .find(row => only.includes(row.status) && sameDay(row, paid_on, now()));
    if (!twin) return;
    askFirst(kind === 'refund' ? 'A cash refund of this amount is already here. Is this a second one?' : 'A cash payment of this amount is already here. Is this a second one?',
      { amount_paise:twin.amount_paise, paid_on:twin.paid_on, entered_at:twin.recorded_at ?? twin.created_at, receipt_number:twin.receipt_number ?? null, status:twin.status,
        // Families are not told which person on the team it was.
        by:user.role === 'admin' ? twin.by_name : null, by_family:twin.by_role === 'family' });
  }

  return {
    'POST /api/admin/agreements': ({ body, user }) => {
      requireRole(user, 'admin');
      const filter = body.filter ?? 'open';
      const where = { open:`a.status IN ('offered','active')`, closed:`a.status IN ('ended','declined','withdrawn')` }[filter];
      if (!where) fail(400, 'Choose a valid filter.');
      const before = body.before === undefined ? Number.MAX_SAFE_INTEGER : recordId(body, 'before');
      const rows = all(`SELECT ${columns},a.pay_paise,a.pay_unit,f.name AS family_name ${from} WHERE ${where} AND a.id<? ORDER BY a.id DESC LIMIT ?`, before, pageSize + 1);
      const items = withPayments(all, rows.slice(0, pageSize), true);
      return { items, filter, nextBefore:rows.length > pageSize ? items.at(-1).id : null,
        plans: all(`SELECT id,category,name,includes,visits,visit_minutes,price_paise,period,months,notice_days FROM plans WHERE status<>'retired' ORDER BY category,name`),
        // Connected introductions that still need an agreement.
        ready: all(`SELECT e.id,r.id AS request_id,r.category,r.schedule,r.plan_id,r.plan_terms,f.name AS family_name,p.name AS professional_name
          ,r.family_id FROM enquiries e JOIN requirements r ON r.id=e.requirement_id JOIN users f ON f.id=r.family_id JOIN users p ON p.id=e.professional_id
          WHERE e.status='connected' AND e.relief_for IS NULL AND f.deleted_at IS NULL AND p.deleted_at IS NULL
          AND NOT EXISTS (SELECT 1 FROM visit_replacements x JOIN visits v ON v.id=x.new_visit_id WHERE v.enquiry_id=e.id)
          AND NOT EXISTS (SELECT 1 FROM agreements a WHERE a.enquiry_id=e.id AND a.status IN ('offered','active')) ORDER BY e.id DESC LIMIT 50`).map(({ plan_terms, family_id, ...item }) => ({ ...item, discount:memberDiscount(deps, family_id), chosen:plan_terms ? JSON.parse(plan_terms) : null })) };
    },

    'POST /api/admin/agreements/offer': ({ body, user }) => {
      requireRole(user, 'admin');
      const enquiry = recordId(body, 'enquiry');
      const title = field(body, 'title', 80);
      const terms = readTerms(body);
      const starts_on = dateOf(body, 'starts_on', 'Start date');
      const plan = body.plan === undefined || body.plan === '' ? null : recordId(body, 'plan');
      const pay = body.pay === undefined || body.pay === '' ? null : paise(body, 'pay');
      if (pay !== null && !payUnits.includes(body.pay_unit)) fail(400, 'Choose whether the professional is paid per visit, hour or month.');
      // The rules charge a package that stops early at the monthly price, so the family has to see it before it accepts.
      if (terms.months && !String(body.monthly_price ?? '').trim()) fail(400, 'Enter the monthly price for the same care. The family pays by it if they stop the package early.');
      const monthly = terms.months ? paise(body, 'monthly_price') : null;
      if (monthly !== null && monthly * terms.months < terms.price_paise) fail(400, 'The monthly price can’t be less than a month of the package costs.');
      transaction(() => {
        const pair = get(`SELECT e.id,e.professional_id,r.family_id,r.category FROM enquiries e JOIN requirements r ON r.id=e.requirement_id
          JOIN users f ON f.id=r.family_id JOIN users p ON p.id=e.professional_id
          WHERE e.id=? AND e.status='connected' AND e.relief_for IS NULL AND f.deleted_at IS NULL AND p.deleted_at IS NULL`, enquiry);
        if (!pair) fail(404, 'Choose a connected family and professional.');
        if (get("SELECT 1 FROM agreements WHERE enquiry_id=? AND status IN ('offered','active')", enquiry)) fail(409, 'There is already an agreement here. End or withdraw it first.');
        if (plan && !get('SELECT 1 FROM plans WHERE id=? AND category=?', plan, pair.category)) fail(400, 'Choose a plan for this service.');
        // The team sends the discount it was shown, so a change in between is never applied unseen.
        const percent = body.discount === true ? Number(body.discount_percent) : 0;
        if (percent !== 0 && percent !== memberDiscount(deps, pair.family_id)) fail(409, 'The Founding 100 discount for this family changed. Refresh and check the price.');
        const price = discounted(terms.price_paise, percent);
        if (price < 100) fail(400, 'Enter a price of at least ₹1.');
        const id = Number(run(`INSERT INTO agreements(enquiry_id,family_id,professional_id,plan_id,category,title,includes,visits,visit_minutes,price_paise,period,months,notice_days,
          starts_on,status,revision,pay_paise,pay_unit,created_by,created_at,full_price_paise,discount_percent,monthly_price_paise) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,'offered',1,?,?,?,?,?,?,?)`,
          enquiry, pair.family_id, pair.professional_id, plan, pair.category, title, terms.includes, terms.visits, terms.visit_minutes, price, terms.period, terms.months, terms.notice_days,
          starts_on, pay, pay === null ? null : body.pay_unit, user.id, now(), percent ? terms.price_paise : null, percent || null, monthly === null ? null : discounted(monthly, percent)).lastInsertRowid);
        audit(user.id, 'agreement_offered', id);
        notices.notify(pair.family_id, 'agreement_offered', id);
      });
    },

    'POST /api/admin/agreements/withdraw': ({ body, user }) => {
      requireRole(user, 'admin');
      const id = recordId(body);
      transaction(() => {
        const item = find(id);
        if (item.status !== 'offered') fail(409, 'Only an offer that is waiting for an answer can be withdrawn.');
        run("UPDATE agreements SET status='withdrawn',revision=revision+1 WHERE id=?", id);
        audit(user.id, 'agreement_withdrawn', id);
        notices.notify(item.family_id, 'agreement_withdrawn', id);
      });
    },

    'POST /api/agreements/answer': ({ body, user }) => {
      requireRole(user, 'family');
      const id = recordId(body);
      if (!['accept', 'decline'].includes(body.answer)) fail(400, 'Choose accept or decline.');
      transaction(() => {
        const item = find(id);
        if (item.family_id !== user.id) fail(404, 'Agreement unavailable.');
        if (item.status !== 'offered' || item.revision !== recordId(body, 'revision')) fail(409, 'This agreement changed. Refresh and read it again.');
        const accept = body.answer === 'accept';
        if (accept && policiesToAccept(all, user.id).length) fail(409, 'Please read and accept our terms first. They are at the top of your dashboard.');
        // A package has its last day from the start.
        const last = accept && item.months ? coveredUntil(item) : null;
        run('UPDATE agreements SET status=?,answered_at=?,ends_on=?,revision=revision+1 WHERE id=?', accept ? 'active' : 'declined', now(), last, id);
        if (last) limitRoutines(deps, item.enquiry_id, last, now());
        audit(user.id, accept ? 'agreement_accepted' : 'agreement_declined', id);
        notices.admins(accept ? 'agreement_accepted' : 'agreement_declined', id);
        if (accept) notices.notify(item.professional_id, 'agreement_started', id);
      });
    },

    // A family can always stop by itself. The last day follows the notice in the terms it accepted.
    'POST /api/agreements/cancel': ({ body, user }) => {
      requireRole(user, 'family');
      const id = recordId(body);
      transaction(() => {
        const item = find(id);
        if (item.family_id !== user.id) fail(404, 'Agreement unavailable.');
        if (item.status !== 'active' || item.revision !== recordId(body, 'revision')) fail(409, 'This subscription changed. Refresh and read it again.');
        // Before the first day there is nothing to give notice on, so it stops at once and nothing is owed.
        const today = indiaDate(now());
        const early = today < item.starts_on;
        const ends_on = early ? today : lastDayAfterNotice(item, today);
        run("UPDATE agreements SET status='ended',ends_on=?,end_reason=?,revision=revision+1 WHERE id=?", ends_on, 'Cancelled by the family', id);
        if (early) stopEverything(deps, item.enquiry_id, now()); else stopRoutines(deps, item.enquiry_id, ends_on, now());
        audit(user.id, 'agreement_cancelled', id);
        notices.admins('agreement_cancelled', id);
        notices.notify(item.family_id, 'agreement_ended', id);
        notices.notify(item.professional_id, 'agreement_ended', id);
      });
    },

    'POST /api/admin/agreements/end': ({ body, user }) => {
      requireRole(user, 'admin');
      const id = recordId(body);
      const chosen = dateOf(body, 'ends_on', 'Last day');
      const reason = field(body, 'reason', 300);
      transaction(() => {
        const item = find(id);
        if (item.status !== 'active') fail(409, 'Only an active agreement can be ended.');
        // The same rule as when a family cancels before the first day.
        const today = indiaDate(now());
        const early = chosen < item.starts_on && today < item.starts_on;
        if (chosen < item.starts_on && !early) fail(400, 'The last day cannot be before the start.');
        if (item.months && chosen > coveredUntil(item)) fail(400, 'The package ends before that. Choose an earlier day.');
        const ends_on = early ? today : chosen;
        run("UPDATE agreements SET status='ended',ends_on=?,end_reason=?,revision=revision+1 WHERE id=?", ends_on, reason, id);
        if (early) stopEverything(deps, item.enquiry_id, now());
        else if (body.stopVisits === true) stopRoutines(deps, item.enquiry_id, ends_on, now());
        audit(user.id, 'agreement_ended', id);
        notices.notify(item.family_id, 'agreement_ended', id);
        notices.notify(item.professional_id, 'agreement_ended', id);
      });
    },

    'POST /api/admin/payments/record': ({ body, user }) => {
      requireRole(user, 'admin');
      const kind = body.kind ?? 'payment';
      if (!['payment', 'refund'].includes(kind)) fail(400, 'Choose a payment or a refund.');
      const item = payment(body);
      const attempt = paymentNumber(body);
      if (saved(user, attempt, recordId(body, 'agreement'), kind, item, extraPart(body))) return;
      transaction(() => {
        const agreement = find(recordId(body, 'agreement'));
        if (!['active', 'ended'].includes(agreement.status)) fail(409, 'Record payments once the family has accepted the agreement.');
        requireNew(item);
        askAboutCash(body, user, { ...item, agreement:agreement.id, kind });
        if (kind === 'refund') Object.assign(item, refundParts(body, agreement.id, item.amount));
        const id = insert(agreement, kind, 'reported', item, user, attempt);
        issueReceipt(deps, id, user, now());
        audit(user.id, kind + '_recorded', id);
        notices.notify(agreement.family_id, kind + '_recorded', id);
      });
    },

    // Takes an amount off what a family owes, when no money goes back: a visit they don't pay for and haven't paid yet.
    'POST /api/admin/charges/reduce': ({ body, user }) => {
      requireRole(user, 'admin');
      if (sent.done(user, 'charges/reduce', body)) return;
      const id = recordId(body, 'agreement');
      const amount = paise(body, 'amount');
      if (amount < 100) fail(400, 'Enter an amount of at least ₹1.');
      const reason = field(body, 'reason', 300);
      transaction(() => {
        const agreement = find(id);
        if (!['active', 'ended'].includes(agreement.status)) fail(409, 'Take an amount off once the family has accepted the agreement.');
        if (amount > sums(id).totals.due) fail(409, 'That is more than we have charged them.');
        const saved = Number(run('INSERT INTO charge_reductions(agreement_id,amount_paise,reason,created_by,created_at) VALUES (?,?,?,?,?)', id, amount, reason, user.id, now()).lastInsertRowid);
        sent.keep(user, 'charges/reduce', body);
        audit(user.id, 'charge_reduced', saved);
        notices.notify(agreement.family_id, 'charge_reduced', id);
      });
    },
    'POST /api/admin/charges/restore': ({ body, user }) => {
      requireRole(user, 'admin');
      const id = recordId(body);
      const reason = field(body, 'reason', 300);
      transaction(() => {
        const item = get('SELECT c.*,a.family_id FROM charge_reductions c JOIN agreements a ON a.id=c.agreement_id WHERE c.id=?', id);
        if (!item) fail(404, 'Entry unavailable.');
        if (item.voided_at) fail(409, 'This entry is already cancelled.');
        run('UPDATE charge_reductions SET void_reason=?,voided_by=?,voided_at=? WHERE id=?', reason, user.id, now(), id);
        audit(user.id, 'charge_restored', id);
        notices.notify(item.family_id, 'payment_cancelled', item.agreement_id);
      });
    },

    // A link and code that open the family's own UPI app with the amount filled in. Nothing passes through this site.
    'POST /api/payments/upi': async ({ body, user }) => {
      requireRole(user, 'family');
      const id = recordId(body, 'agreement');
      const { upi_id } = settings.read('payments');
      if (!upi_id) fail(409, 'Paying by UPI isn’t set up yet. See “How to pay” on your agreement.');
      const item = familyAgreements(all, user.id, indiaDate(now())).find(agreement => agreement.id === id && ['active', 'ended'].includes(agreement.status));
      if (!item) fail(404, 'Agreement unavailable.');
      if (item.totals.balance <= 0) fail(409, 'There is nothing to pay on this agreement now.');
      const amount = leftToPay(item.totals.balance, item.payments);
      if (!amount) fail(409, 'We’re already checking a payment for this.');
      const payee = settings.read('business').legal_name || 'GharSahyogi';
      const note = `GharSahyogi ${id}`;
      const link = `upi://pay?pa=${upi_id}&pn=${encodeURIComponent(payee)}&am=${(amount / 100).toFixed(2)}&cu=INR&tn=${encodeURIComponent(note)}`;
      const svg = await QRCode.toString(link, { type:'svg', errorCorrectionLevel:'M', margin:2, width:260 });
      return { agreement:id, title:item.title, amount_paise:amount, upi_id, payee, note, link, qr:'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64') };
    },

    // A family says they have paid. The team checks the account before it counts.
    'POST /api/payments/tell': ({ body, user }) => {
      requireRole(user, 'family');
      const item = payment(body);
      const attempt = paymentNumber(body);
      if (saved(user, attempt, recordId(body, 'agreement'), 'payment', item)) return;
      transaction(() => {
        const agreement = find(recordId(body, 'agreement'));
        if (agreement.family_id !== user.id || !['active', 'ended'].includes(agreement.status)) fail(404, 'Agreement unavailable.');
        requireNew(item);
        if (get("SELECT count(*) AS n FROM payments WHERE agreement_id=? AND status='reported'", agreement.id).n >= 5) fail(409, 'We’re still checking your earlier payments. Write to Support if something is wrong.');
        askAboutCash(body, user, { ...item, agreement:agreement.id, kind:'payment' });
        const id = insert(agreement, 'payment', 'reported', item, user, attempt);
        notices.admins('payment_reported', id);
      });
    },

    'POST /api/admin/payments/confirm': ({ body, user }) => {
      requireRole(user, 'admin');
      const id = recordId(body);
      transaction(() => {
        const item = get('SELECT p.*,a.family_id FROM payments p JOIN agreements a ON a.id=p.agreement_id WHERE p.id=?', id);
        if (!item) fail(404, 'Payment unavailable.');
        if (item.status !== 'reported') fail(409, 'This payment has already been dealt with.');
        requireNew(item, id);
        // The team may have recorded the same cash that the family told us about.
        askAboutCash(body, user, { agreement:item.agreement_id, kind:item.kind, method:item.method, amount:item.amount_paise, paid_on:item.paid_on }, ['recorded'], id);
        issueReceipt(deps, id, user, now());
        audit(user.id, 'payment_recorded', id);
        notices.notify(item.family_id, 'payment_recorded', id);
      });
    },

    // Cancels a wrong entry. Its receipt number stays in the books, marked as cancelled.
    'POST /api/admin/payments/void': ({ body, user }) => {
      requireRole(user, 'admin');
      const id = recordId(body);
      const reason = field(body, 'reason', 300);
      transaction(() => {
        const item = get('SELECT p.*,a.family_id FROM payments p JOIN agreements a ON a.id=p.agreement_id WHERE p.id=?', id);
        if (!item) fail(404, 'Payment unavailable.');
        if (item.status === 'void') fail(409, 'This entry is already cancelled.');
        if (item.status === 'recorded' && item.kind === 'payment' && sums(item.agreement_id).totals.paid - item.amount_paise < 0) fail(409, 'Cancel the refund for this agreement first.');
        run("UPDATE payments SET status='void',void_reason=?,voided_by=?,voided_at=? WHERE id=?", reason, user.id, now(), id);
        audit(user.id, 'payment_cancelled', id);
        notices.notify(item.family_id, 'payment_cancelled', id);
      });
    },

    'POST /api/payments/receipt': ({ body, user }) => {
      if (!user) fail(401, 'Sign in to see this receipt.');
      const item = get(`SELECT p.id,p.kind,p.status,p.method,p.amount_paise,p.reference,p.paid_on,p.receipt_number,p.recorded_at,p.void_reason,p.issued_by,p.issued_to,
        a.family_id,a.title,a.category,a.period,a.months,a.price_paise FROM payments p JOIN agreements a ON a.id=p.agreement_id WHERE p.id=? AND p.receipt_number IS NOT NULL`, recordId(body));
      if (!item || (user.role !== 'admin' && item.family_id !== user.id)) fail(404, 'Receipt unavailable.');
      const { family_id, issued_by, ...receipt } = item;
      return { receipt:{ ...receipt, business:JSON.parse(issued_by) } };
    }
  };
}
