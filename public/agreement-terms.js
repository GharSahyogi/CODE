// What an agreement has come to so far. Shared by the server and every screen, so the sums always agree.
const day = 86_400_000;
const parts = date => date.split('-').map(Number);
const daysBetween = (from, to) => Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / day);

// Today's date in India, as YYYY-MM-DD.
export const indiaDate = (time = Date.now()) => new Date(time + 330 * 60_000).toISOString().slice(0, 10);

// How many weeks or months have started, counting the first day. A month that starts on the 31st renews on
// the last day of a shorter month.
export function periodsStarted({ period, starts_on, ends_on }, today = indiaDate()) {
  const until = ends_on && ends_on < today ? ends_on : today;
  if (until < starts_on) return 0;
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
