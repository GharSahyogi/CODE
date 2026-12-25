// Money, for the team and for a family that is paying. The site keeps records and never moves money itself.
import { indiaDate } from './agreement-terms.js';
import { at, choice, hidden, quickForm } from './business-view.js';
import { empty, escape, facts, field, form, paise, panel, phoneLink, row, visitLength } from './components.js';

const dateText = new Intl.DateTimeFormat('en-IN', {dateStyle:'medium', timeZone:'UTC'});
const monthName = new Intl.DateTimeFormat('en-IN', {month:'long', year:'numeric', timeZone:'UTC'});
const day = date => date ? dateText.format(Date.parse(date + 'T00:00:00Z')) : '';
const methods = {upi:'UPI', bank:'Bank transfer', cash:'Cash'};
const plural = (count, one, many = one + 's') => `${count} ${count === 1 ? one : many}`;

function families({families:list, owed, reminders}) {
  const late = item => item.days === 0 ? 'Due today' : `Due for ${plural(item.days, 'day')}`;
  return panel('Families with something to pay', list.length ? `<p>${paise(owed)} in all, from ${plural(list.length, 'agreement')}. The longest is first.</p>
      ${list.map(item => row(`<div class="entry-header"><h3>${escape(item.family_name)} <small>${escape(item.title)}</small></h3><span class="status" data-status="${item.days >= 7 ? 'declined' : 'requested'}">${late(item)}</span></div>
        ${facts([['To pay', paise(item.balance)], ['Since', day(item.since)], ['Mobile', phoneLink(item.family_phone)], ['Professional', escape(item.professional_name)], ['Says they’ve paid', item.reported ? `${paise(item.reported)}, to check` : ''], ['Last reminded', at(item.reminded_at)]])}
        ${quickForm('admin/money/remind', {agreement:item.id}, 'Remind them now', 'Reminder sent.', {confirm:`Send ${item.family_name} a reminder to pay ${paise(item.balance)}?`})}`)).join('')}` : empty('Nobody owes anything today.')) +
    panel('Reminders to pay', form('admin/settings/save', hidden({key:'reminders'}) + `<p class="muted">Sent once for each payment, between 8 am and 9 pm, in the app, by email and as a phone notification. Not sent while you are checking a payment they told you about. You always hear when something is a week late.</p>
      ${[['due', 'On the day a payment is due'], ['three', 'Three days later'], ['seven', 'A week later']].map(([key, label]) => `<label class="check"><input type="checkbox" name="${key}" ${reminders[key] ? 'checked' : ''}> ${label}</label>`).join('')}`, 'Save reminders', 'Reminders saved.'));
}

function professionals({professionals:list, month}) {
  const thisMonth = indiaDate().slice(0, 7);
  return panel('Paying professionals', `<form class="inline-lookup" data-month-lookup><label>Month of work<input name="month" type="month" required max="${thisMonth}" value="${month}"></label><button class="btn btn-secondary" type="submit">Show month</button></form>
    <p class="muted">Worked out from completed visits and the pay in each agreement. Monthly pay is counted in full. Recording a payment here doesn’t send any money.</p>
    ${list.map(person => {
      const left = person.total - person.paid;
      return row(`<div class="entry-header"><h3>${escape(person.name)}</h3><span class="status" data-status="${left > 0 ? 'requested' : 'connected'}">${left > 0 ? `${paise(left)} left to pay` : 'Paid'}</span></div>
        ${facts([['Worked out', paise(person.total)], ['Paid so far', paise(person.paid)], ['Completed visits', String(person.visits)], ['Time', visitLength(person.minutes)], ['Visits with no agreed pay', person.unpriced ? String(person.unpriced) : ''], ['Mobile', phoneLink(person.phone)]])}
        ${person.payouts.length ? `<ul class="payment-list">${person.payouts.map(item => `<li ${item.status === 'void' ? 'data-void' : ''}><div><strong>${paise(item.amount_paise)}</strong><p class="muted">${[methods[item.method], day(item.paid_on), item.reference && `reference ${escape(item.reference)}`, `recorded by ${escape(item.recorded_by)}`].filter(Boolean).join(', ')}</p>
          ${item.status === 'void' ? `<p>Cancelled: ${escape(item.void_reason)}</p>` : ''}</div>${item.status === 'void' ? '' : `<div class="actions"><details><summary>Cancel this entry</summary>${form('admin/payouts/void', hidden({id:item.id}) + field('Reason', 'reason', '', 'text', 'required maxlength="300"'), 'Cancel entry', 'Entry cancelled.')}</details></div>`}</li>`).join('')}</ul>` : ''}
        <details><summary>Record a payment</summary>${form('admin/payouts/record', hidden({professional:person.id, month}) + `<div class="rate-fields">${field('Amount (₹)', 'amount', left > 0 ? left / 100 : '', 'text', 'required inputmode="decimal" maxlength="12"')}
          ${choice('How it was paid', 'method', Object.entries(methods))}${field('Date paid', 'paid_on', indiaDate(), 'date', `required max="${indiaDate()}"`)}</div>${field('Transaction reference (not needed for cash)', 'reference', '', 'text', 'maxlength="80" autocomplete="off"')}
          <small>${escape(person.name)} is told, and sees it on their monthly statement.</small>`, 'Record payment', 'Payment recorded.')}</details>
        <details><summary>See their statement</summary>${form('admin/statements', hidden({professional:person.id, month}), 'Show statement', '')}<div data-statement></div></details>`);
    }).join('') || empty(`No completed work in ${monthName.format(Date.parse(month + '-01T00:00:00Z'))}.`)}`);
}
const moneySection = data => families(data) + professionals(data);
export const moneySections = {Money: {path:'admin/money', render:moneySection}};

// A family paying from their own UPI app. The button suits a phone, the code suits a computer.
export function payDialog({agreement, title, amount_paise, upi_id, payee, link, qr}) {
  return `<div class="entry-header"><h2 id="pay-title">Pay ${paise(amount_paise)}</h2><button type="button" class="btn btn-ghost modal-close">Close</button></div>
    <ol class="pay-steps">
      <li><p>Open your UPI app. The amount is already filled in.</p>
        <a class="btn btn-primary pay-open" href="${escape(link)}">Open my UPI app</a>
        <figure class="pay-code"><img src="${escape(qr)}" width="200" height="200" alt="Code to scan with a UPI app"><figcaption>Or scan this with your UPI app.</figcaption></figure></li>
      <li><p>Check that it says this before you pay:</p>
        ${facts([['Pay to', `<span data-own>${escape(payee)}</span>`], ['UPI ID', `<span data-own>${escape(upi_id)}</span>`], ['Amount', paise(amount_paise)], ['For', `<span data-own>${escape(title)}</span>`]])}
        <p class="muted">We never ask for your UPI PIN.</p></li>
      <li><p>Come back and tell us, so we can check it and send your receipt.</p>
        ${form('payments/tell', hidden({agreement, method:'upi'}) + `<div class="rate-fields">${field('Amount (₹)', 'amount', amount_paise / 100, 'text', 'required inputmode="decimal" maxlength="12"')}${field('Date paid', 'paid_on', indiaDate(), 'date', `required max="${indiaDate()}"`)}</div>
          ${field('UPI transaction number', 'reference', '', 'text', 'required maxlength="80" autocomplete="off" inputmode="numeric"')}<small>Your UPI app shows it after you pay. It usually has 12 digits.</small>`, 'I’ve paid', 'Thank you. We’ll check and confirm it here.')}</li>
    </ol>`;
}
