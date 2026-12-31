// What an agreement has come to so far. Shared by the server and every screen, so the sums always agree.
const day = 86_400_000;
const parts = date => date.split('-').map(Number);
const daysBetween = (from, to) => Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / day);

// Today's date in India, as YYYY-MM-DD.
export const indiaDate = (time = Date.now()) => new Date(time + 330 * 60_000).toISOString().slice(0, 10);

// The last day if a family cancels today: today itself, plus any notice it agreed to. A package is over on its own last day at the latest.
export function lastDayAfterNotice(agreement, today = indiaDate()) {
  const last = new Date(Date.parse(today + 'T00:00:00Z') + (agreement.notice_days ?? 0) * day).toISOString().slice(0, 10);
  return agreement.months && coveredUntil(agreement) < last ? coveredUntil(agreement) : last;
}

// Cancelled before its first day: nothing was ever owed and no notice applies. Its last day is the day it was cancelled,
// which is before it was due to start, so no week, month or visit falls inside it.
export const neverStarted = ({ status, starts_on, ends_on }) => status === 'ended' && Boolean(ends_on) && ends_on < starts_on;

// How many weeks or months have started, counting the first day. A price for several months is charged once, on the first day. A month that starts on the 31st renews on
// the last day of a shorter month.
export function periodsStarted({ period, months, starts_on, ends_on }, today = indiaDate()) {
  const until = ends_on && ends_on < today ? ends_on : today;
  if (until < starts_on) return 0;
  if (months) return 1;
  if (period === 'week') return Math.floor(daysBetween(starts_on, until) / 7) + 1;
  const [fromYear, fromMonth, fromDay] = parts(starts_on);
  const [year, month, date] = parts(until);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return (year - fromYear) * 12 + month - fromMonth + (date >= Math.min(fromDay, lastDay) ? 1 : 0);
}

// A price for each visit is owed once the visit is marked complete.
// A refund can have three parts, and each changes the sums in its own way:
//   taken off   for visits or days the family doesn't pay for. The charge comes down by as much, so nothing is left owing.
//   paid ahead  the rest: money that was paid early, twice or by mistake. The charge stays as it was.
//   extra       on top of what they paid, such as the 50% we add when we cancel late. It is a gift, so it settles nothing.
// An amount can also be taken off without any money going back (agreement.reductions), for a family that hasn't paid yet.
export function agreementTotals(agreement, payments, today = indiaDate()) {
  const count = agreement.period === 'visit' ? agreement.completed_visits ?? 0 : periodsStarted(agreement, today);
  const recorded = payments.filter(item => item.status === 'recorded');
  const sum = (kind, part = 'amount_paise') => recorded.filter(item => item.kind === kind).reduce((total, item) => total + (item[part] ?? 0), 0);
  const charged = ['active', 'ended'].includes(agreement.status) ? count * agreement.price_paise : 0;
  const taken_off = (agreement.reductions ?? []).filter(item => !item.voided_at).reduce((total, item) => total + item.amount_paise, sum('refund', 'taken_off_paise'));
  const extra = sum('refund', 'extra_paise'), refunded = sum('refund') - extra;
  const due = charged - taken_off, paid = sum('payment') - refunded;
  return { count, charged, taken_off, due, received:sum('payment'), refunded, extra, paid, balance:due - paid };
}

// What one visit is worth, by the rules at /cancellation: the price divided by the visits it covers.
export const visitWorth = ({ price_paise, period, visits, months }) => period === 'visit' ? price_paise : visits ? Math.round(price_paise / (visits * (months ?? 1))) : null;

// A family that stops a package early pays for the visits it had at the monthly price, and never more than the package.
// What comes off the package price then, or null when nobody has to work it out.
export function stoppedEarly(agreement, today = indiaDate()) {
  const { status, months, monthly_price_paise, visits, ends_on, completed_visits, price_paise } = agreement;
  if (status !== 'ended' || !months || !monthly_price_paise || !visits || neverStarted(agreement) || ends_on >= today || ends_on >= coveredUntil(agreement)) return null;
  const each = Math.round(monthly_price_paise / visits);
  return { visits:completed_visits, each, charge:Math.min(price_paise, completed_visits * each), off:Math.max(0, price_paise - completed_visits * each) };
}

// What a refund has to work with: the sums as they will stand on the last day once there is one, and otherwise today's.
export const settledTotals = (agreement, payments, today = indiaDate()) =>
  agreementTotals(agreement, payments, agreement.status === 'ended' && agreement.ends_on > today ? agreement.ends_on : today);
// How much of a refund comes off the charge. Once an agreement has a last day, what was paid ahead goes back first, because
// no more will be charged. Before that the team says which it is: only they know why the money goes back.
export const takenOff = (agreement, { balance }, amount, reason) =>
  agreement.status === 'ended' ? amount - Math.min(amount, Math.max(0, -balance)) : reason === 'visits' ? amount : 0;

// What is left to pay once the payments a family has told us about are taken off, so nobody pays twice.
export const leftToPay = (balance, payments) => Math.max(0, balance - payments.filter(item => item.status === 'reported').reduce((sum, item) => sum + item.amount_paise, 0));

// The day a week or month starts, counting the first as 0.
export function periodStart({ period, starts_on }, index) {
  if (period === 'week') return new Date(Date.parse(starts_on + 'T00:00:00Z') + index * 7 * day).toISOString().slice(0, 10);
  const [year, month, date] = parts(starts_on);
  const first = new Date(Date.UTC(year, month - 1 + index, 1));
  const lastDay = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return first.toISOString().slice(0, 8) + String(Math.min(date, lastDay)).padStart(2, '0');
}
// The last day that a price for several months pays for.
export const coveredUntil = ({ period, months, starts_on }) => new Date(Date.parse(periodStart({ period, starts_on }, months) + 'T00:00:00Z') - day).toISOString().slice(0, 10);
// How many whole weeks, months or visits are settled, by paying or by being taken off. The next one is the oldest still owed.
export const unitsPaid = ({ price_paise }, { paid, taken_off = 0 }) => Math.floor(Math.max(0, paid + taken_off) / price_paise);
