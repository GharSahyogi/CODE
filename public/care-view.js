// Safety concerns, attendance corrections, reports and people's data.
import { indiaDate } from './agreement-terms.js';
import { at, choice, hidden, quickForm } from './business-view.js';
import { empty, escape, own, facts, field, form, paise, panel, row, visitLength } from './components.js';
import { visitTime } from './visits.js';

export const concerns = {behaviour:'How someone behaved', injury:'An injury or accident', child:'A child’s or older person’s welfare', property:'Theft or damage', other:'Something else'};
const states = {open:['requested', 'New'], looking:['accepted', 'Being looked into'], closed:['active', 'Closed']};
const badge = status => `<span class="status" data-status="${states[status][0]}">${states[status][1]}</span>`;
const text = value => `<p class="note-text" data-own>${escape(value)}</p>`;

export function safetyPanel({safety = [], visits = []}) {
  const mine = safety.map(item => row(`<div class="entry-header"><h3>${concerns[item.kind]} <small>Report #${item.id}</small></h3>${badge(item.status)}</div>
    <p class="muted">Sent ${at(item.created_at)}${item.visit_id ? `, about visit #${item.visit_id}` : ''}.</p>
    <details><summary>Messages and updates</summary><ol class="support-thread">${item.notes.map(note => `<li class="support-message ${note.author_role === 'admin' ? 'is-team' : ''}"><strong>${note.author_role === 'admin' ? 'Our team' : 'You'}</strong> <small>${at(note.created_at)}</small>${text(note.note)}</li>`).join('')}</ol>
      ${form('safety/add', hidden({id:item.id}) + '<label>Add something<textarea name="note" required maxlength="3000" rows="3"></textarea></label>', 'Send', 'Added to your report.')}</details>`)).join('');
  return panel('Safety', `<p><strong>If anyone is in danger now, call 112.</strong> This page is not watched all the time.</p>
    ${mine}
    <details><summary>Report a safety concern</summary>${form('safety/report', choice('What is this about?', 'kind', [['', 'Choose one'], ...Object.entries(concerns)], '', 'required') +
      choice('How urgent is it?', 'urgency', [['', 'Choose one'], ['urgent', 'Urgent: someone could be hurt or is at risk'], ['standard', 'Not urgent, but you should know']], '', 'required') +
      (visits.length ? choice('Which visit? (optional)', 'visit', [['', 'Not about one visit'], ...visits.map(visit => [visit.id, `#${visit.id}, ${visit.category}, ${at(visit.starts_at)}`])]) : '') +
      '<label>What happened?<textarea name="details" required maxlength="3000" rows="5"></textarea></label><small>Only our team can read this. The site doesn’t tell the other person that you reported it.</small>',
      'Send to our team', 'Your report was sent. We’ll update you here.')}</details>`, 'data-safety-panel');
}

function safetySection({items, team, filter, nextBefore}) {
  return panel('Safety concerns', `<p class="muted">Private to the team and the person who reported it. Never tell the other side who reported without agreeing it with them first.</p>
    <div class="filter-chips" role="group" aria-label="Safety concern status">${[['open', 'Open'], ['closed', 'Closed']].map(([value, label]) => `<button type="button" class="btn btn-secondary" data-business-filter="${value}" aria-pressed="${value === filter}">${label}</button>`).join('')}</div>
    ${items.map(item => row(`<div class="entry-header"><h3>${concerns[item.kind]} <small>#${item.id}</small></h3>${badge(item.status)}</div>
      ${item.urgency === 'urgent' && item.status !== 'closed' ? '<p class="urgent">Urgent</p>' : ''}
      ${facts([['Reported by', `${escape(item.reporter_name)} (${item.reporter_role})`], ['When', at(item.created_at)], ['Owner', escape(item.owner_name) || 'Nobody yet'], ['Visit', item.visit_id ? `#${item.visit_id}, ${at(item.starts_at)}` : ''],
        ['Family', escape(item.family_name)], ['Professional', escape(item.professional_name)], ['What was decided', escape(item.outcome), 'long']])}
      <ol class="support-thread">${item.notes.map(note => `<li class="support-message ${note.shared ? '' : 'is-private'}"><strong>${escape(note.author)}</strong> <small>${at(note.created_at)}${note.shared ? '' : ', team only'}</small>${text(note.note)}</li>`).join('')}</ol>
      <details><summary>Update</summary>${form('admin/safety/update', hidden({id:item.id, version:item.version}) + `<div class="rate-fields">${choice('Status', 'status', Object.entries(states).map(([value, [, label]]) => [value, label]), item.status === 'open' ? 'looking' : item.status)}
        ${choice('Owner', 'owner', [['', 'Nobody yet'], ...team.map(person => [person.id, person.name])], item.owner_id ?? '')}</div>
        <label>Note (optional)<textarea name="note" maxlength="3000" rows="3"></textarea></label><label class="check"><input type="checkbox" name="shared"> Show this note to the person who reported it</label>
        <label>What was decided (needed to close)<textarea name="outcome" maxlength="600" rows="2">${escape(item.outcome ?? '')}</textarea></label><small>The decision is only visible to the team.</small>`, 'Save', 'Safety concern updated.')}</details>`)).join('') || empty(filter === 'open' ? 'No open concerns.' : 'No closed concerns.')}
    ${nextBefore ? `<button type="button" class="btn btn-secondary" data-business-before="${nextBefore}">Older concerns</button>` : ''}`);
}

const outcomes = {completed:'Happened', cancelled:'Did not happen', confirmed:'Booked, not marked complete', moved:'Moved', offered:'Offered'};
const localInput = time => time ? new Date(time + 330 * 60_000).toISOString().slice(0, 16) : '';
function attendanceSection({visit, corrections = []}) {
  return panel('Correct a visit record', `<p class="muted">For when a family and a professional disagree about what happened. Both are told about a change, and the original record is kept.</p>
    <form class="inline-lookup" data-visit-lookup><label>Visit number<input name="visit" type="number" min="1" required value="${visit?.id ?? ''}"></label><button class="btn btn-secondary" type="submit">Find visit</button></form>
    ${visit ? row(`<div class="entry-header"><h3>${escape(visit.category)} <small>Visit #${visit.id}</small></h3></div>
      ${facts([['Family', escape(visit.family_name)], ['Professional', escape(visit.professional_name)], ['Booked', visitTime(visit.starts_at, (visit.ends_at - visit.starts_at) / 60_000)], ['Record says', outcomes[visit.status]],
        ['Start recorded', at(visit.checked_in_at)], ['Finish recorded', at(visit.completed_at)], ['Family confirmed', at(visit.family_confirmed_at)]])}
      ${['confirmed', 'completed', 'cancelled'].includes(visit.status) && visit.starts_at < Date.now() ? form('admin/attendance/correct', hidden({visit:visit.id}) + choice('What happened?', 'outcome', [['happened', 'The visit happened'], ['missed', 'The visit did not happen']], visit.status === 'cancelled' ? 'missed' : 'happened') +
        `<div class="rate-fields">${field('Started, if it happened (IST)', 'started', localInput(visit.checked_in_at ?? visit.starts_at), 'datetime-local')}${field('Finished, if it happened (IST)', 'finished', localInput(Math.min(visit.completed_at ?? visit.ends_at, Date.now())), 'datetime-local')}</div>` +
        '<label>Reason<textarea name="reason" required maxlength="400" rows="3"></textarea></label><small>Write what you checked. This changes what a family owes when the price is per visit.</small>', 'Save correction', 'Visit record corrected.') : '<p class="muted">This visit can’t be corrected: it hasn’t started, or it was never booked.</p>'}
      ${corrections.length ? `<h4>Earlier corrections</h4><ul class="plain-list">${corrections.map(item => `<li>${at(item.created_at)}, ${escape(item.corrected_by)}: ${outcomes[item.before.status]} changed to ${outcomes[item.after.status].toLowerCase()}. ${escape(item.reason)}</li>`).join('')}</ul>` : ''}`) : ''}`);
}

const paidDate = new Intl.DateTimeFormat('en-IN', {dateStyle:'medium', timeZone:'UTC'});
const monthName = new Intl.DateTimeFormat('en-IN', {month:'long', year:'numeric', timeZone:'UTC'});
export const monthText = month => monthName.format(Date.parse(month + '-01T00:00:00Z'));
export function statementView(item) {
  return `<article class="statement"><h3>${own(item.name)}, ${monthText(item.month)}</h3>
    ${facts([['Completed visits', String(item.visits.length)], ['Time', visitLength(item.minutes) || 'None'], ['For visits and hours', paise(item.pay)], ...item.monthly.map(work => [`Monthly pay: ${escape(work.title)}`, paise(work.pay_paise)]), ['Total for the month', paise(item.total)], ['Paid so far', paise(item.paid)]])}
    ${item.payouts.length ? `<ul class="plain-list">${item.payouts.map(entry => `<li>${paise(entry.amount_paise)}, ${{upi:'UPI', bank:'Bank transfer', cash:'Cash'}[entry.method]}, ${paidDate.format(Date.parse(entry.paid_on + 'T00:00:00Z'))}${entry.reference ? `, reference ${escape(entry.reference)}` : ''}</li>`).join('')}</ul>` : ''}
    ${item.unpriced ? `<p>${item.unpriced} ${item.unpriced === 1 ? 'visit has' : 'visits have'} no agreed pay in the records.</p>` : ''}
    ${item.visits.length ? `<div class="table-scroll" tabindex="0" role="region" aria-label="Visits in this statement"><table><thead><tr><th>Visit</th><th>Service</th><th>Length</th><th>Pay</th></tr></thead><tbody>${item.visits.map(visit => `<tr><td>${at(visit.starts_at)}</td><td>${escape(visit.category)}</td><td>${visitLength(visit.minutes)}</td>
      <td>${visit.pay !== null ? paise(visit.pay) : visit.pay_unit === 'month' ? 'In monthly pay' : 'Not agreed'}</td></tr>`).join('')}</tbody></table></div>` : ''}
    <p class="muted">Visit lengths are as booked. Monthly pay is shown for a full month. This is a record of work, not a payslip.</p></article>`;
}
function reportsSection({summary:sum, professionals}) {
  const today = indiaDate();
  const thisMonth = today.slice(0, 7);
  return panel(monthText(sum.month), `<form class="inline-lookup" data-month-lookup><label>Month<input name="month" type="month" required max="${thisMonth}" value="${sum.month}"></label><button class="btn btn-secondary" type="submit">Show month</button></form>
      ${facts([['Received', paise(sum.received)], ['Refunded', paise(sum.refunded)], ['Paid to professionals', paise(sum.paid_out)], ['Owed by families today', paise(sum.owed_now)], ['New requests', String(sum.requests)], ['Agreements accepted', String(sum.agreements)], ['Visits completed', String(sum.visits)],
        ['Past visits not marked complete', String(sum.missed)], ['Safety concerns', String(sum.safety)]])}`) +
    panel('Download a spreadsheet', form('admin/reports/export', choice('Records', 'report', [['payments', 'Payments and receipts'], ['payouts', 'Paid to professionals'], ['agreements', 'Agreements'], ['visits', 'Visits'], ['requests', 'Requests']]) +
      `<div class="rate-fields">${field('From', 'from', thisMonth + '-01', 'date', 'required')}${field('To', 'to', today, 'date', 'required')}</div><small>These files hold personal details. Keep them safe, and delete copies you no longer need.</small>`, 'Download', 'Spreadsheet downloaded.')) +
    panel('A professional’s month', professionals.length ? form('admin/statements', choice('Professional', 'professional', professionals.map(person => [person.id, person.name])) + field('Month', 'month', thisMonth, 'month', `required max="${thisMonth}"`), 'Show statement', '') + '<div data-statement></div>'
      : empty('Statements appear once a professional is connected with a family.'));
}

function peopleSection({retention, requests, support}) {
  const due = requests + support;
  return panel('How long you keep data', `<p class="muted">After these periods you can clear what people wrote in old requests and support messages. Dates, visits, agreements, payments and safety reports are not touched. Nothing is cleared until you press the button.</p>
    ${form('admin/settings/save', hidden({key:'retention'}) + `<div class="rate-fields">${field('Closed requests, in months', 'requests', retention.requests ?? '', 'number', 'min="1" max="120"')}${field('Resolved support messages, in months', 'support', retention.support ?? '', 'number', 'min="1" max="120"')}</div><small>Leave empty to keep them. Your privacy notice should say the same.</small>`, 'Save periods', 'Retention periods saved.')}`) +
    panel('Clear old records', due ? `${facts([['Requests', String(requests)], ['Support conversations', String(support)]])}${form('admin/retention/clear', hidden({requests, support}) + '<label class="check"><input type="checkbox" name="approved" required> Clear what was written in these records. This can’t be undone.</label>', 'Clear old records', 'Old records cleared.')}`
      : empty('Nothing is old enough to clear.'));
}

const manual = {lawyer:'A lawyer has reviewed the policies', accountant:'An accountant has confirmed registration and tax', monitor:'An outside monitor checks /healthz', volume_backups:'Railway’s own volume backups are on',
  phones:'The site was tried on a real iPhone and Android phone', support_cover:'Someone is responsible for support and safety every day'};
function checklistSection({groups, manual:ticks}) {
  const all = groups.flatMap(group => group.items);
  const done = all.filter(item => item.done).length;
  return panel('Ready to open?', `<p>${done === all.length ? 'Everything the site can check is ready.' : `${done} of ${all.length} things are ready.`}</p>
    ${groups.map(group => `<h3>${group.title}</h3><ul class="ready-list">${group.items.map(item => `<li data-done="${item.done}"><div><strong>${item.title}</strong><span class="visually-hidden">${item.done ? ': ready' : ': not ready'}</span><p>${escape(item.detail)}</p></div>
      ${item.section && !item.done ? `<button type="button" class="btn btn-secondary" data-operations-section="${item.section}">Open<span class="visually-hidden"> ${item.section}</span></button>` : ''}</li>`).join('')}</ul>`).join('')}`) +
    panel('Check these yourself', `<p class="muted">The site can’t see these. Tick them when they’re done.</p>${form('admin/settings/save', hidden({key:'launch'}) + Object.entries(manual).map(([key, label]) => `<label class="check"><input type="checkbox" name="${key}" ${ticks[key] ? 'checked' : ''}> ${label}</label>`).join(''), 'Save', 'Saved.')}`);
}

export const careSections = {
  before:{'Launch checklist': {path:'admin/checklist', render:checklistSection}, Safety: {path:'admin/safety', render:safetySection}},
  after:{'Visit records': {path:'admin/attendance', render:attendanceSection}, Reports: {path:'admin/reports', render:reportsSection}},
  last:{'People’s data': {path:'admin/retention', render:peopleSection}}
};
