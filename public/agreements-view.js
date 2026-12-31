// Agreements, payments and receipts, as the family, the professional and the team see them.
import { agreementTotals, coveredUntil, indiaDate, lastDayAfterNotice, leftToPay, neverStarted, stoppedEarly, visitWorth } from './agreement-terms.js';
import { at, choice, hidden, quickForm, termsFields } from './business-view.js';
import { empty, escape, own, facts, field, form, paise, panel, row } from './components.js';
import { monthlyTwin, planPrice, planTerms, siteData } from './site-data.js';

const dateText = new Intl.DateTimeFormat('en-IN', {dateStyle:'medium', timeZone:'UTC'});
export const day = date => date ? dateText.format(Date.parse(date + 'T00:00:00Z')) : '';
const methodNames = {upi:'UPI', bank:'Bank transfer', cash:'Cash', online:'Online payment'};
const statusNames = {offered:['requested', 'Waiting for an answer'], active:['active', 'Active'], ended:['used', 'Ended'], declined:['declined', 'Declined'], withdrawn:['used', 'Withdrawn']};
const badge = (status, label) => `<span class="status" data-status="${statusNames[status][0]}">${label ?? statusNames[status][1]}</span>`;
const lines = text => text ? `<ul class="inclusions" data-own>${text.split('\n').map(line => `<li>${escape(line)}</li>`).join('')}</ul>` : '';
const ending = item => item.status === 'ended' && item.ends_on && item.ends_on >= indiaDate() && !neverStarted(item) ? 'Ending' : undefined;
const runs = item => neverStarted(item) ? 'Cancelled before it started' : item.ends_on ? `${day(item.starts_on)} to ${day(item.ends_on)}` : `From ${day(item.starts_on)}`;

function totals({totals:sum, status, owed_since, next_due}) {
  if (!['active', 'ended'].includes(status)) return '';
  const balance = sum.balance > 0 ? ['To pay', paise(sum.balance)] : sum.balance < 0 ? ['Paid ahead', paise(-sum.balance)] : ['To pay', 'Nothing'];
  return facts([['Charged so far', paise(sum.charged)], ['Taken off', sum.taken_off ? paise(sum.taken_off) : ''], ['Paid', paise(sum.received)], ['Refunded', sum.refunded ? paise(sum.refunded) : ''], ['Extra from us', sum.extra ? paise(sum.extra) : ''], balance, ['Due since', sum.balance > 0 ? day(owed_since) : ''], ['Next payment', day(next_due)]]);
}
function paymentRows(item, team = false) {
  if (!item.payments.length && !item.reductions?.length) return empty(team ? 'No payments recorded.' : 'No payments yet.');
  const reduced = (item.reductions ?? []).map(entry => `<li ${entry.voided_at ? 'data-void' : ''}><div><strong>${paise(entry.amount_paise)} taken off</strong><p class="muted">${[at(entry.created_at), team && entry.recorded_by && `recorded by ${escape(entry.recorded_by)}`].filter(Boolean).join(', ')}</p>
        <p>${own(entry.reason)}</p>${entry.voided_at ? `<p>Cancelled: ${escape(entry.void_reason)}</p>` : ''}</div>
      ${team && !entry.voided_at ? `<div class="actions"><details><summary>Cancel this entry</summary>${form('admin/charges/restore', hidden({id:entry.id}) + field('Reason', 'reason', '', 'text', 'required maxlength="300"') + '<small>They will owe this amount again, and see this reason.</small>', 'Cancel entry', 'Entry cancelled.')}</details></div>` : ''}</li>`).join('');
  return `<ul class="payment-list">${reduced}${item.payments.map(entry => {
    const label = `${entry.kind === 'refund' ? 'Refund' : 'Payment'} of ${paise(entry.amount_paise)}`;
    const about = [methodNames[entry.method], day(entry.paid_on), entry.reference && `reference ${escape(entry.reference)}`, team && entry.recorded_by && `recorded by ${escape(entry.recorded_by)}`].filter(Boolean).join(', ');
    return `<li ${entry.status === 'void' ? 'data-void' : ''}><div><strong>${label}</strong><p class="muted">${about}</p>
        ${entry.taken_off_paise && entry.status === 'recorded' ? `<p>${paise(entry.taken_off_paise)} is no longer charged.</p>` : ''}${entry.extra_paise && entry.status === 'recorded' ? `<p>${paise(entry.extra_paise)} is extra from us.</p>` : ''}
        ${entry.status === 'reported' ? `<p>${team ? 'The family says they paid this. Check the account before you confirm.' : 'We’re checking this payment.'}</p>` : ''}
        ${entry.status === 'void' ? `<p>Cancelled: ${escape(entry.void_reason)}</p>` : ''}</div>
      <div class="actions">${entry.receipt_number ? `<button type="button" class="btn btn-ghost" data-action="receipt" data-id="${entry.id}">Receipt<span class="visually-hidden"> ${escape(entry.receipt_number)}</span></button>` : ''}
        ${team && entry.status === 'reported' ? quickForm('admin/payments/confirm', {id:entry.id}, 'Confirm', 'Payment confirmed.', {variant:'primary'}) : ''}
        ${team && entry.status !== 'void' ? `<details><summary>Cancel this entry</summary>${form('admin/payments/void', hidden({id:entry.id}) + field('Reason', 'reason', '', 'text', 'required maxlength="300"') + '<small>The family sees this reason. The entry and its receipt number stay in the records.</small>', 'Cancel entry', 'Entry cancelled.')}</details>` : ''}</div></li>`;
  }).join('')}</ul>`;
}
const paymentFields = (balance = 0) => `<div class="rate-fields">${field('Amount (₹)', 'amount', balance > 0 ? balance / 100 : '', 'text', 'required inputmode="decimal" maxlength="12"')}
    ${choice('How it was paid', 'method', [['upi', 'UPI'], ['bank', 'Bank transfer'], ['cash', 'Cash']])}
    ${field('Date paid', 'paid_on', indiaDate(), 'date', `required max="${indiaDate()}"`)}</div>
  ${field('Transaction reference (not needed for cash)', 'reference', '', 'text', 'maxlength="80" autocomplete="off"')}`;

// What one visit is worth, so nobody has to work it out.
const early = item => {
  const sum = stoppedEarly(item);
  if (!sum) return '';
  const left = Math.max(0, sum.off - item.totals.taken_off);
  return `<div class="pilot-note"><p><strong>They stopped the package early.</strong> ${sum.visits} completed ${sum.visits === 1 ? 'visit' : 'visits'} at the monthly price, ${paise(sum.each)} each, ${sum.visits === 1 ? 'comes' : 'come'} to ${paise(sum.charge)}.</p>
    <p>${left ? `So ${paise(left)} should still come off the charge. If they have paid it, record it as a refund. If not, take it off. Allow for any visit they cancelled late.` : 'The charge already matches this.'}</p></div>`;
};
// Not beside the sums for a package that stopped early, which use the monthly price instead.
const worth = item => visitWorth(item) && !stoppedEarly(item) ? `<p class="muted">One visit is worth ${paise(visitWorth(item))}. Half of that is ${paise(Math.round(visitWorth(item) / 2))}.</p>` : '';
const reductionFields = item => `${worth(item)}${field('Amount to take off (₹)', 'amount', '', 'text', 'required inputmode="decimal" maxlength="12"')}${field('Reason', 'reason', '', 'text', 'required maxlength="300" placeholder="Example: No visit on 5 January"')}
  <small>For visits or days they don’t have to pay for, when no money goes back. The family sees the amount and the reason. If they have already paid, it counts towards their next payment.</small>`;

// What the refund is for decides whether the charge comes down too. An agreement with a last day works it out by itself.
const refundFields = item => (item.status === 'active' ? `<fieldset><legend>What is it for?</legend>
      <label class="check"><input type="radio" name="refund_for" value="visits" required> Visits or days they don’t have to pay for</label>
      <label class="check"><input type="radio" name="refund_for" value="ahead"> Money they paid ahead, twice or by mistake</label></fieldset>`
    : '<p class="muted">What they paid ahead goes back first. The rest comes off what they were charged, so they won’t owe it.</p>') +
  worth(item) + paymentFields() + field('Extra from us, included above (₹, optional)', 'extra', '', 'text', 'inputmode="decimal" maxlength="12"') +
  '<small>Use this for money on top of what they paid, such as the 50% we add when we cancel late. This records a refund you have already sent. It does not move any money.</small>';

// An agreement can start before it is accepted, so say what that means today.
function dueOnAccepting(item) {
  const {due} = agreementTotals({...item, status:'active'}, []);
  return due ? `If you accept today, ${paise(due)} is due for the time since ${day(item.starts_on)}.` : item.months ? `The payment is due on ${day(item.starts_on)}.` : `The first payment is due ${item.period === 'visit' ? 'after your first visit' : 'on ' + day(item.starts_on)}.`;
}
export function familyAgreementPanels({agreements = [], payTo = {}}) {
  const offers = agreements.filter(item => item.status === 'offered').map(item => panel('Your subscription is ready to start', `
    <p><strong>${own(item.title)}</strong> with ${escape(item.professional_name)}</p>
    ${facts([['Price', planPrice(item)], ['Discount', discountText(item)], ['Terms', escape(planTerms(item))], ['Starts', day(item.starts_on)], ['Price covers', covers(item)], ['If you stop early', ifStopped(item), 'long']])}${lines(item.includes)}
    <p>Nothing starts, and nothing is owed, until you accept. ${dueOnAccepting(item)}${(siteData().pages ?? []).filter(page => page.path === '/cancellation').map(page => ` Read our rules on <a href="${page.path}" target="_blank" rel="noopener">cancellations and refunds</a>.`).join('')}</p>
    <div class="actions">${quickForm('agreements/answer', {id:item.id, revision:item.revision, answer:'accept'}, 'Start subscription', 'Your subscription has started.', {variant:'primary', confirm:`Start “${item.title}” at ${planPrice(item)}, starting ${day(item.starts_on)}?`})}
      ${quickForm('agreements/answer', {id:item.id, revision:item.revision, answer:'decline'}, 'Decline', 'You declined these terms.', {confirm:'Decline these terms? Nothing starts and you owe nothing.'})}</div>`, 'data-your-turn')).join('');
  const current = agreements.filter(item => ['active', 'ended'].includes(item.status));
  return offers + (current.length ? panel('Your subscription', current.map(item => row(`
    <div class="entry-header"><h3>${own(item.title)}</h3>${badge(item.status, ending(item))}</div>
    ${facts([['With', own(item.professional_name)], ['Price', planPrice(item)], ['Discount', discountText(item)], ['Dates', runs(item)], ['Terms', escape(planTerms(item))], ['If you stop early', ifStopped(item), 'long']])}
    ${totals(item)}
    ${payTo.upi_id && leftToPay(item.totals.balance, item.payments) ? `<p><button type="button" class="btn btn-primary" data-action="pay-upi" data-id="${item.id}">Pay ${paise(leftToPay(item.totals.balance, item.payments))} by UPI</button></p>` : ''}
    ${item.status === 'active' && (payTo.upi_id || payTo.instructions) ? `<div class="pilot-note"><p><strong>How to pay</strong></p>${payTo.upi_id ? `<p>UPI: ${escape(payTo.upi_id)}</p>` : ''}${payTo.instructions ? `<p>${own(payTo.instructions)}</p>` : ''}</div>` : ''}
    ${item.includes ? `<details><summary>What’s included</summary>${lines(item.includes)}</details>` : ''}
    <details ${item.payments.length || item.reductions?.length ? 'open' : ''}><summary>Payments and receipts</summary>${paymentRows(item)}</details>
    ${item.totals.balance > 0 || item.status === 'active' ? `<details><summary>Tell us you’ve paid</summary>${form('payments/tell', hidden({agreement:item.id}) + paymentFields(item.totals.balance) + '<small>We check our account before the payment counts, then your receipt appears here. Never send card numbers or a UPI PIN.</small>', 'Send to our team', 'Thank you. We’ll check and confirm it here.')}</details>` : ''}
    ${item.status === 'active' ? `<details><summary>Cancel subscription</summary>${indiaDate() < item.starts_on ? `<p>It hasn’t started yet, so it stops at once and you owe nothing. Any visits already booked are cancelled.</p>
      ${quickForm('agreements/cancel', {id:item.id, revision:item.revision}, 'Cancel subscription', 'Your subscription is cancelled.', {variant:'danger', confirm:'Cancel this subscription before it starts? You owe nothing.'})}` : `<p>${item.notice_days ? `Your plan has ${item.notice_days} days’ notice. ` : ''}If you cancel today, your last day is ${day(lastDayAfterNotice(item))}. Regular visits stop after it. ${item.monthly_price_paise ? `You then pay for the visits you had at our monthly price of ${paise(item.monthly_price_paise)}, and never more than ${paise(item.price_paise)}. We work it out and give the rest back.` : 'Anything already owed stays due.'}</p>
      ${quickForm('agreements/cancel', {id:item.id, revision:item.revision}, 'Cancel subscription', 'Your subscription is cancelled.', {variant:'danger', confirm:`Cancel this subscription? Your last day will be ${day(lastDayAfterNotice(item))}.`})}`}</details>` : ''}`)).join('')) : '');
}

// The rule for stopping a package early, wherever its price is shown.
const ifStopped = item => item.monthly_price_paise ? `Visits are charged at ${paise(item.monthly_price_paise)} a month, and never more than ${paise(item.price_paise)} in all.` : '';
// A package doesn’t renew, so say when it runs out.
const covers = item => item.months ? `Up to ${day(coveredUntil(item))}` : '';
const discountText = item => item.discount_percent ? `${paise(item.full_price_paise)} less ${item.discount_percent}% for Founding 100 members` : '';
const payText = item => item.pay_paise ? `${paise(item.pay_paise)} per ${item.pay_unit}` : '';
export function professionalAgreementPanel({agreements = []}) {
  if (!agreements.length) return '';
  return panel('Your agreed work', agreements.map(item => row(`<div class="entry-header"><h3>${own(item.title)}</h3>${badge(item.status)}</div>
    ${facts([['Service', escape(item.category)], ['Dates', runs(item)], ['Visits', item.visits ? String(item.visits) : ''], ['You’re paid', payText(item)]])}${lines(item.includes)}`)).join('') +
    quickFormStatement);
}
const quickFormStatement = `<details><summary>Monthly statement</summary>${form('statements/mine', field('Month', 'month', indiaDate().slice(0, 7), 'month', `required max="${indiaDate().slice(0, 7)}"`), 'Show statement', '')}<div data-statement></div></details>`;

export function agreementsSection({items, ready, plans, filter, nextBefore}) {
  const offer = item => {
    const own = plans.filter(plan => plan.category === item.category);
    const fill = plan => ({...plan, monthly_price_paise:monthlyTwin(plan, own)?.price_paise ?? null});
    return row(`<div class="entry-header"><h3>${escape(item.family_name)} and ${escape(item.professional_name)}</h3></div>
      <p class="muted">${escape(item.category)}, request #${item.request_id}: ${escape(item.schedule)}</p>
      <details><summary>Prepare an agreement</summary>
        ${item.chosen ? `<div class="schedule-suggestions" role="group" aria-label="What the family chose"><p>What the family chose</p><button type="button" class="btn btn-secondary" data-fill-plan="${escape(JSON.stringify(fill(item.chosen)))}">${escape(item.chosen.name)}, ${planPrice(item.chosen)}</button></div>` : ''}
        ${own.length ? `<div class="schedule-suggestions" role="group" aria-label="Start from a plan"><p>${item.chosen ? 'Plans as they are now' : 'Start from a plan'}</p>${own.map(plan => `<button type="button" class="btn btn-secondary" data-fill-plan="${escape(JSON.stringify(fill(plan)))}">${escape(plan.name)}, ${planPrice(plan)}</button>`).join('')}</div>` : ''}
        ${form('admin/agreements/offer', hidden({enquiry:item.id, plan:''}) + field('Name of the agreement', 'title', '', 'text', 'required maxlength="80" placeholder="Example: Weekday dinners"') + termsFields() +
          field('Monthly price for the same care (₹, only for a package)', 'monthly_price', '', 'text', 'inputmode="decimal" maxlength="12"') + '<small>If the family stops a package early, their visits are charged at this price. They see it before they accept.</small>' +
          (item.discount ? `<input type="hidden" name="discount_percent" value="${item.discount}"><label class="check"><input type="checkbox" name="discount" checked> Take off the Founding 100 discount of ${item.discount}%</label><small>Enter the full price above. The family sees both prices.</small>` : '') +
          field('Start date', 'starts_on', indiaDate(), 'date', 'required') +
          `<fieldset><legend>What the professional is paid (optional)</legend><p class="muted">Only your team and the professional see this. It is used for their monthly statement.</p><div class="rate-fields">${field('Amount (₹)', 'pay', '', 'text', 'inputmode="decimal" maxlength="12"')}
          ${choice('For each', 'pay_unit', [['visit', 'Visit'], ['hour', 'Hour'], ['month', 'Month']])}</div></fieldset>`, 'Send to the family', 'Agreement sent to the family.')}</details>`);
  };
  const entry = item => row(`<div class="entry-header"><h3>${escape(item.title)}</h3>${badge(item.status, ending(item))}</div>
    ${facts([['Family', escape(item.family_name)], ['Professional', escape(item.professional_name)], ['Price', planPrice(item)], ['Discount', discountText(item)], ['Dates', runs(item)], ['Terms', escape(planTerms(item))], ['Professional is paid', payText(item)], ['If they stop early', ifStopped(item), 'long'], ['Reason it ended', escape(item.end_reason)]])}
    ${totals(item)}
    ${['active', 'ended'].includes(item.status) ? `<details ${item.payments.length || item.reductions?.length ? 'open' : ''}><summary>Payments</summary>${paymentRows(item, true)}</details>
      <details><summary>Record a payment</summary>${form('admin/payments/record', hidden({agreement:item.id, kind:'payment'}) + paymentFields(item.totals.balance), 'Record payment', 'Payment recorded. The family can see the receipt.')}</details>
      ${early(item)}<details><summary>Take an amount off</summary>${form('admin/charges/reduce', hidden({agreement:item.id}) + reductionFields(item), 'Take it off', 'Taken off. The family can see it.')}</details>
      <details><summary>Record a refund</summary>${form('admin/payments/record', hidden({agreement:item.id, kind:'refund'}) + refundFields(item), 'Record refund', 'Refund recorded.')}</details>` : ''}
    ${item.status === 'offered' ? quickForm('admin/agreements/withdraw', {id:item.id}, 'Withdraw offer', 'Offer withdrawn.', {confirm:'Withdraw this offer?'}) : ''}
    ${item.status === 'active' && indiaDate() < item.starts_on ? `<details><summary>Cancel before it starts</summary>${form('admin/agreements/end', hidden({id:item.id, ends_on:indiaDate()}) + field('Reason', 'reason', '', 'text', 'required maxlength="300"') + '<small>It stops at once, nothing is owed, and any booked visits are cancelled. If they have already paid, record the refund.</small>', 'Cancel agreement', 'Agreement cancelled.')}</details>` : ''}
    ${item.status === 'active' && indiaDate() >= item.starts_on ? `<details><summary>End this agreement</summary>${form('admin/agreements/end', hidden({id:item.id}) + field('Last day', 'ends_on', indiaDate(), 'date', 'required') + field('Reason', 'reason', '', 'text', 'required maxlength="300"') + '<label class="check"><input type="checkbox" name="stopVisits" checked> Stop their regular visits after this day too</label><small>Other visits already booked are not cancelled. Cancel those in the visit schedule.</small>', 'End agreement', 'End date saved.')}</details>` : ''}`);
  return (ready.length ? panel('Ready for an agreement', `<p class="muted">These families and professionals are connected but have no agreement.</p>${ready.map(offer).join('')}`) : '') +
    panel('Agreements', `<div class="filter-chips" role="group" aria-label="Agreement status">${[['open', 'Current'], ['closed', 'Past']].map(([value, label]) =>
      `<button type="button" class="btn btn-secondary" data-business-filter="${value}" aria-pressed="${value === filter}">${label}</button>`).join('')}</div>
    ${items.map(entry).join('') || empty(filter === 'open' ? 'No agreements yet. Connect a family and a professional first, then prepare one here.' : 'No past agreements.')}
    ${nextBefore ? `<button type="button" class="btn btn-secondary" data-business-before="${nextBefore}">Older agreements</button>` : ''}`);
}

// The payment that a new one looks like, beside the question whether it is a second one. Sits inside the error line.
export const earlierPayment = like => `<span class="earlier-payment">${[['Amount', paise(like.amount_paise)], ['Date paid', day(like.paid_on)], ['Entered', at(like.entered_at)],
  ['Entered by', like.by ? own(like.by) : like.by_family ? 'You' : 'Our team'], ['Receipt', escape(like.receipt_number ?? '') || (like.status === 'reported' ? 'Waiting to be checked' : '')]]
  .filter(([, value]) => value).map(([label, value]) => `<span><span>${label}</span> <span>${value}</span></span>`).join('')}</span>`;

export function receiptView(receipt) {
  const {business} = receipt;
  const refund = receipt.kind === 'refund';
  return `<article class="receipt">
    ${receipt.status === 'void' ? `<p class="error">Cancelled: ${escape(receipt.void_reason)}</p>` : ''}
    <header><div><h2>${refund ? 'Refund' : 'Receipt'}</h2><p>${escape(receipt.receipt_number)}</p></div>
      <p>${[business.legal_name || 'GharSahyogi', business.address, [business.phone, business.email].filter(Boolean).join(', '), business.registration && 'Registration number ' + business.registration, business.tax_number && 'GST number ' + business.tax_number]
        .filter(Boolean).map(line => `<span>${escape(line)}</span>`).join('')}</p></header>
    <p class="receipt-amount">${paise(receipt.amount_paise)}</p>
    ${facts([[refund ? 'Refunded to' : 'Received from', own(receipt.issued_to)], ['For', `${own(receipt.title)}, ${escape(receipt.category.toLowerCase())}`], ['Agreed price', planPrice(receipt)],
      ['Paid by', methodNames[receipt.method]], ['Reference', own(receipt.reference)], ['Date paid', day(receipt.paid_on)], ['Issued', at(receipt.recorded_at)]])}
  </article>
  <div class="actions no-print"><button type="button" class="btn btn-primary" data-action="print">Print or save as PDF</button><button type="button" class="btn btn-secondary" data-action="dashboard">Back to dashboard</button></div>`;
}
