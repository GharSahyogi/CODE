// Records for running the business: spreadsheets, a professional's month, and a summary for the founder.
import { indiaDate } from '../../public/agreement-terms.js';
import { areaText } from '../../public/areas.js';
import { emailOf, requireRole } from '../auth.mjs';
import { fail } from '../http.mjs';
import { dateOf, recordId } from '../validation.mjs';
import { everyAgreement } from './agreements.mjs';

const india = 330 * 60_000;
const startOf = date => Date.parse(date + 'T00:00:00+05:30');
const local = time => time ? new Date(time + india).toISOString().slice(0, 16).replace('T', ' ') : '';
const rupees = value => value == null ? '' : Number((value / 100).toFixed(2));
// A cell that starts like a formula would run when the file is opened, so it is marked as text.
export const cell = value => {
  let text = value == null ? '' : String(value);
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = "'" + text;
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};
// The mark at the start tells spreadsheet programs that the file holds Unicode text.
export const csv = (head, rows) => '\ufeff' + [head, ...rows].map(row => row.map(cell).join(',')).join('\r\n') + '\r\n';

export function monthOf(body) {
  if (typeof body.month !== 'string' || !/^20\d{2}-(0[1-9]|1[0-2])$/.test(body.month)) fail(400, 'Choose a month.');
  const [year, month] = body.month.split('-').map(Number);
  const next = month === 12 ? `${year + 1}-01` : `${year}-${String(month + 1).padStart(2, '0')}`;
  return { month:body.month, first:body.month + '-01', next:next + '-01', from:startOf(body.month + '-01'), to:startOf(next + '-01') };
}

// Completed visits in a month with the pay agreed for them, in the agreement or for sharing someone's visits. A visit moved from someone else by a replacement
// has no agreement of its own, so its pay is left for the team to settle. CROSS JOIN starts from the professional, which
// is far quicker than reading every visit.
export function statement(all, professional, { month, from, to, first, next }) {
  const visits = all(`SELECT v.id,v.starts_at,v.ends_at,r.category,a.title,coalesce(a.pay_paise,s.pay_paise) AS pay_paise,coalesce(a.pay_unit,s.pay_unit) AS pay_unit FROM enquiries e CROSS JOIN visits v ON v.enquiry_id=e.id JOIN requirements r ON r.id=e.requirement_id LEFT JOIN relief_pay s ON s.enquiry_id=e.id
    LEFT JOIN agreements a ON a.id=(SELECT max(x.id) FROM agreements x WHERE x.enquiry_id=e.id AND x.status IN ('active','ended')
      AND x.starts_on<=date((v.starts_at+19800000)/1000,'unixepoch') AND (x.ends_on IS NULL OR x.ends_on>=date((v.starts_at+19800000)/1000,'unixepoch')))
    WHERE e.professional_id=? AND v.status='completed' AND v.starts_at>=? AND v.starts_at<? ORDER BY v.starts_at`, professional, from, to).map(visit => {
    const minutes = Math.round((visit.ends_at - visit.starts_at) / 60_000);
    const pay = visit.pay_unit === 'visit' ? visit.pay_paise : visit.pay_unit === 'hour' ? Math.round(visit.pay_paise * minutes / 60) : null;
    return { ...visit, minutes, pay };
  });
  const monthly = all(`SELECT title,pay_paise,starts_on,ends_on FROM agreements WHERE professional_id=? AND pay_unit='month' AND status IN ('active','ended') AND starts_on<? AND (ends_on IS NULL OR (ends_on>=? AND ends_on>=starts_on))`, professional, next, first);
  // What has been paid for this month's work. Monthly pay is counted in full.
  const payouts = all("SELECT id,amount_paise,method,reference,paid_on FROM payouts WHERE professional_id=? AND month=? AND status='recorded' ORDER BY id DESC", professional, month);
  const pay = visits.reduce((sum, visit) => sum + (visit.pay ?? 0), 0);
  return { month, visits, monthly, payouts, total:pay + monthly.reduce((sum, work) => sum + work.pay_paise, 0), paid:payouts.reduce((sum, item) => sum + item.amount_paise, 0), minutes:visits.reduce((sum, visit) => sum + visit.minutes, 0), pay,
    unpriced:visits.filter(visit => visit.pay === null && visit.pay_unit !== 'month').length };
}

const exports = {
  requests: { name:'requests', head:['Request', 'Sent (IST)', 'Family', 'Email', 'Mobile', 'Service', 'Area', 'Hours', 'Budget (₹)', 'Budget period', 'Asked for', 'Status'],
    rows:(all, from, to) => all(`SELECT r.*,u.name AS family,${emailOf('u')} AS email,u.phone,(SELECT name FROM users WHERE id=r.requested_professional_id) AS asked FROM requirements r JOIN users u ON u.id=r.family_id
      WHERE unixepoch(r.created_at)*1000>=? AND unixepoch(r.created_at)*1000<? ORDER BY r.id`, from, to)
      .map(r => [r.id, local(Date.parse(r.created_at.replace(' ', 'T') + 'Z')), r.family, r.email, r.phone ?? '', r.category, areaText(r), r.schedule, r.plan_terms ? rupees(JSON.parse(r.plan_terms).price_paise) : r.budget, r.budget_unit, r.asked, r.status]) },
  visits: { name:'visits', head:['Visit', 'Starts (IST)', 'Ends (IST)', 'Service', 'Family', 'Professional', 'Status', 'Started (IST)', 'Marked complete (IST)', 'Family confirmed (IST)', 'Corrected'],
    rows:(all, from, to) => all(`SELECT v.*,r.category,f.name AS family,p.name AS professional,(SELECT count(*) FROM attendance_corrections c WHERE c.visit_id=v.id) AS corrected
      FROM visits v JOIN enquiries e ON e.id=v.enquiry_id JOIN requirements r ON r.id=e.requirement_id JOIN users f ON f.id=r.family_id JOIN users p ON p.id=e.professional_id
      WHERE v.status<>'offered' AND v.starts_at>=? AND v.starts_at<? ORDER BY v.starts_at,v.id`, from, to)
      .map(v => [v.id, local(v.starts_at), local(v.ends_at), v.category, v.family, v.professional, v.status, local(v.checked_in_at), local(v.completed_at), local(v.family_confirmed_at), v.corrected ? 'Yes' : 'No']) },
  payments: { name:'payments', head:['Receipt', 'Date paid', 'Type', 'Amount (₹)', 'Method', 'Reference', 'Issued to', 'Agreement', 'Service', 'Status', 'Reason cancelled', 'Recorded by', 'Recorded (IST)'],
    rows:(all, from, to, first, last) => all(`SELECT p.*,a.title,a.category,(SELECT name FROM users WHERE id=p.recorded_by) AS by_name FROM payments p JOIN agreements a ON a.id=p.agreement_id
      WHERE p.receipt_number IS NOT NULL AND p.paid_on>=? AND p.paid_on<=? ORDER BY p.paid_on,p.id`, first, last)
      .map(p => [p.receipt_number, p.paid_on, p.kind, rupees(p.kind === 'refund' ? -p.amount_paise : p.amount_paise), p.method, p.reference, p.issued_to, p.title, p.category, p.status === 'void' ? 'cancelled' : 'recorded', p.void_reason, p.by_name, local(p.recorded_at)]) },
  payouts: { name:'paid-to-professionals', head:['Entry', 'Date paid', 'For month', 'Paid to', 'Amount (₹)', 'Method', 'Reference', 'Status', 'Reason cancelled', 'Recorded by'],
    rows:(all, from, to, first, last) => all('SELECT p.*,(SELECT name FROM users WHERE id=p.created_by) AS by_name FROM payouts p WHERE p.paid_on>=? AND p.paid_on<=? ORDER BY p.paid_on,p.id', first, last)
      .map(p => [p.id, p.paid_on, p.month, p.paid_to, rupees(p.amount_paise), p.method, p.reference, p.status === 'void' ? 'cancelled' : 'recorded', p.void_reason, p.by_name]) },
  agreements: { name:'agreements', head:['Agreement', 'Name', 'Service', 'Family', 'Professional', 'Price (₹)', 'Per', 'Starts', 'Last day', 'Status', 'Professional is paid (₹)', 'Per'],
    rows:(all, from, to, first, last) => all(`SELECT a.*,f.name AS family,p.name AS professional FROM agreements a JOIN users f ON f.id=a.family_id JOIN users p ON p.id=a.professional_id WHERE a.starts_on>=? AND a.starts_on<=? ORDER BY a.id`, first, last)
      .map(a => [a.id, a.title, a.category, a.family, a.professional, rupees(a.price_paise), a.months ? `${a.months} months` : a.period, a.starts_on, a.ends_on, a.status, rupees(a.pay_paise), a.pay_unit]) }
};

export function reportRoutes({ get, all, audit, now = Date.now }) {
  function summary(period) {
    const count = (sql, ...args) => get(sql, ...args).n;
    const money = kind => count(`SELECT coalesce(sum(amount_paise),0) AS n FROM payments WHERE kind=? AND status='recorded' AND paid_on>=? AND paid_on<?`, kind, period.first, period.next);
    const owed = everyAgreement(all, indiaDate(now())).reduce((sum, item) => sum + Math.max(0, item.totals.balance), 0);
    return { month:period.month, received:money('payment'), refunded:money('refund'), paid_out:count("SELECT coalesce(sum(amount_paise),0) AS n FROM payouts WHERE status='recorded' AND paid_on>=? AND paid_on<?", period.first, period.next), owed_now:owed,
      requests:count('SELECT count(*) AS n FROM requirements WHERE unixepoch(created_at)*1000>=? AND unixepoch(created_at)*1000<?', period.from, period.to),
      agreements:count('SELECT count(*) AS n FROM agreements WHERE answered_at>=? AND answered_at<? AND status IN (\'active\',\'ended\')', period.from, period.to),
      visits:count("SELECT count(*) AS n FROM visits WHERE status='completed' AND starts_at>=? AND starts_at<?", period.from, period.to),
      missed:count("SELECT count(*) AS n FROM visits WHERE status='confirmed' AND ends_at>=? AND ends_at<? AND ends_at<?", period.from, period.to, now()),
      safety:count('SELECT count(*) AS n FROM incidents WHERE created_at>=? AND created_at<?', period.from, period.to) };
  }
  return {
    'POST /api/admin/reports': ({ body, user }) => {
      requireRole(user, 'admin');
      return { summary:summary(monthOf({ month:body.month ?? indiaDate(now()).slice(0, 7) })),
        professionals:all(`SELECT DISTINCT u.id,u.name FROM enquiries e JOIN users u ON u.id=e.professional_id WHERE e.status='connected' ORDER BY u.name`) };
    },
    'POST /api/admin/reports/export': ({ body, user }) => {
      requireRole(user, 'admin');
      if (!Object.hasOwn(exports, body.report)) fail(400, 'Choose a listed report.');
      const first = dateOf(body, 'from', 'From');
      const last = dateOf(body, 'to', 'To');
      if (last < first) fail(400, 'The end cannot be before the start.');
      const { name, head, rows } = exports[body.report];
      const content = csv(head, rows(all, startOf(first), startOf(last) + 86_400_000, first, last));
      audit(user.id, 'report_exported', user.id);
      return { filename:`gharsahyogi-${name}-${first}-to-${last}.csv`, content };
    },
    'POST /api/admin/statements': ({ body, user }) => {
      requireRole(user, 'admin');
      const id = recordId(body, 'professional');
      const person = get("SELECT id,name FROM users WHERE id=? AND role='professional'", id);
      if (!person) fail(404, 'Professional unavailable.');
      return { statement:{ ...statement(all, id, monthOf(body)), name:person.name } };
    },
    'POST /api/statements/mine': ({ body, user }) => {
      requireRole(user, 'professional');
      return { statement:{ ...statement(all, user.id, monthOf(body)), name:user.name } };
    }
  };
}
