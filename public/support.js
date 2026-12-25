import { escape, own, form, panel, empty } from './components.js';

const topics = {general:'General support', visit:'Visit support', attendance:'Attendance dispute'};
const filters = [['open','Open requests'], ['resolved','Resolved requests'], ['all','All requests']];
const time = new Intl.DateTimeFormat('en-IN', {timeZone:'Asia/Kolkata', dateStyle:'medium', timeStyle:'short'});

function message(item, admin) {
  const team = item.author_role === 'admin';
  const author = team ? 'Support team' : admin ? 'Reporter' : 'You';
  return `<li class="support-message ${team ? 'is-team' : ''}"><strong>${author}</strong>
    <small>${escape(time.format(item.created_at))} IST</small><p>${own(item.message)}</p></li>`;
}

export function supportCases(data, role) {
  const admin = role === 'admin';
  return data.items.map(item => {
    const open = item.status === 'open';
    const about = [item.visit_id && `Visit #${item.visit_id}`, admin && escape(item.reporter_name)].filter(Boolean).join(', ');
    const status = admin
      ? '<label>Status<select name="status"><option value="open">Keep open</option><option value="resolved">Resolve with this reply</option></select></label>'
      : '<input type="hidden" name="status" value="open">';
    return `<article class="support-case">
      <div class="entry-header"><h3>${topics[item.kind]} #${item.id}</h3>
        <span class="status" data-status="${open ? 'pending' : 'active'}">${open ? 'Open' : 'Resolved'}</span></div>
      ${about ? `<p class="muted">${about}</p>` : ''}
      <details><summary>Read and respond</summary>
        <ol class="support-thread">${item.messages.map(entry => message(entry, admin)).join('')}</ol>
        ${form('support/reply', `<input type="hidden" name="id" value="${item.id}"><input type="hidden" name="version" value="${item.version}">
          <label>Reply<textarea name="message" required maxlength="2000" rows="3"></textarea></label>${status}`,
          admin ? 'Send response' : open ? 'Send reply' : 'Reopen with reply', admin ? 'Response sent.' : 'Reply sent.')}
      </details></article>`;
  }).join('') || empty('No support requests in this view.');
}

export const supportMore = data => data.nextBefore
  ? `<button type="button" class="btn btn-secondary" data-api="support/older" data-before="${data.nextBefore}" data-filter="${data.filter}">Older requests</button>` : '';

function visitChoice(visits) {
  return `<label>Visit (needed for visit and attendance topics)<select name="visit"><option value="">Not about a visit</option>
    ${visits.map(visit => `<option value="${visit.id}">#${visit.id}, ${escape(visit.category)}, ${escape(time.format(visit.starts_at))}</option>`).join('')}
  </select></label>`;
}

export function supportPanel(data = {items:[], filter:'open'}, role, visits = []) {
  const admin = role === 'admin';
  const create = `<details class="support-new"><summary>Write to the support team</summary>${form('support/create',
    `<label>Topic<select name="kind">${Object.entries(topics).map(([id, name]) => `<option value="${id}">${name}</option>`).join('')}</select></label>
    ${visits.length ? visitChoice(visits) : ''}
    <label>What happened?<textarea name="message" required maxlength="2000" rows="4"></textarea></label>
    <small>Share only what we need to look into it. Never send passwords or payment details.</small>`,
    'Send to support', 'Support request sent.')}</details>`;
  return panel('Support', `<p class="muted">${admin
      ? 'Attendance disputes do not change recorded visit times.'
      : 'Only you and our support team can read these messages. This inbox is not monitored for emergencies: call 112 if someone is in danger.'}</p>
    ${admin ? '' : create}
    <div class="actions" role="group" aria-label="Filter support requests">${filters.map(([id, label]) =>
      `<button type="button" class="btn btn-secondary" data-api="support/filter" data-filter="${id}" aria-pressed="${data.filter === id}">${label}</button>`).join('')}</div>
    <div data-support-cases>${supportCases(data, role)}</div><div data-support-more>${supportMore(data)}</div>`,
    admin ? 'data-operations-panel="Support" data-support-panel' : 'data-support-panel');
}
