// What an agreement has come to so far. Shared by the server and every screen, so the sums always agree.
const day = 86_400_000;
const parts = date => date.split('-').map(Number);
const daysBetween = (from, to) => Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / day);

// Today's date in India, as YYYY-MM-DD.
export const indiaDate = (time = Date.now()) => new Date(time + 330 * 60_000).toISOString().slice(0, 10);

// The last day if a family cancels today: today itself, plus any notice it agreed to.
export const lastDayAfterNotice = ({ notice_days }, today = indiaDate()) => new Date(Date.parse(today + 'T00:00:00Z') + (notice_days ?? 0) * day).toISOString().slice(0, 10);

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
export function agreementTotals(agreement, payments, today = indiaDate()) {
  const count = agreement.period === 'visit' ? agreement.completed_visits ?? 0 : periodsStarted(agreement, today);
  const recorded = payments.filter(item => item.status === 'recorded');
  const sum = kind => recorded.filter(item => item.kind === kind).reduce((total, item) => total + item.amount_paise, 0);
  const due = ['active', 'ended'].includes(agreement.status) ? count * agreement.price_paise : 0;
  const paid = sum('payment') - sum('refund');
  return { count, due, paid, balance:due - paid };
}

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
// How many whole weeks, months or visits have been paid for. The next one is the oldest still owed.
export const unitsPaid = ({ price_paise }, { paid }) => Math.floor(Math.max(0, paid) / price_paise);
