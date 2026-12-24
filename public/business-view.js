// Administrator screens for running the business. Each section loads its own data when it is opened,
// and reloads in place after a change (loadQueue in app.js).
import { escape, facts, field, form, panel, empty, row } from './components.js';

const dateTime = new Intl.DateTimeFormat('en-IN', {timeZone:'Asia/Kolkata', dateStyle:'medium', timeStyle:'short'});
const at = time => time ? dateTime.format(time) : '';
const hidden = values => Object.entries(values).map(([name, value]) => `<input type="hidden" name="${name}" value="${escape(value)}">`).join('');

// A single button that posts fixed values, with an optional question first.
export function quickForm(path, values, label, message, {variant = 'secondary', confirm = ''} = {}) {
  return `<form class="quick-form" data-api="${path}" data-message="${escape(message)}" ${confirm ? `data-confirm="${escape(confirm)}"` : ''}>${hidden(values)}
    <p class="error" role="alert" hidden></p><button class="btn btn-${variant}" type="submit">${label}</button></form>`;
}

function team({members, invitations}) {
  return panel('Team', `<p class="muted">Administrators can see and change everything. Give each person their own account, so the activity history shows who did what.</p>
    ${members.map(item => row(`<div class="entry-header"><h3>${escape(item.name)}${item.you ? ' <small>You</small>' : ''}</h3></div>
      ${facts([['Email', escape(item.email)], ['Last active', at(item.last_seen_at) || 'Not yet'], ['Sign-in code', item.sign_in_code ? 'On' : 'Off']])}
      ${item.you ? '<p class="muted">Turn on a sign-in code for yourself in Account.</p>' : `<div class="actions">
        ${item.sign_in_code ? quickForm('admin/team/reset-code', {id:item.id}, 'Turn off sign-in code', 'Sign-in code turned off.', {confirm:`Turn off the sign-in code for ${item.name}? Do this only if they can no longer get in.`}) : ''}
        ${quickForm('admin/team/remove', {id:item.id}, 'Remove', 'Administrator removed.', {variant:'danger', confirm:`Remove ${item.name}? They are signed out at once.`})}</div>`}`)).join('')}`) +
    panel('Invite someone', `${form('admin/team/invite', field('Their email', 'email', '', 'email', 'required maxlength="254"') +
      '<small>You get a link to send them yourself. It works once and expires after 48 hours.</small>', 'Create invitation link', 'Invitation created.')}
    ${invitations.map(item => row(`<p><strong>${escape(item.email)}</strong></p><p class="muted">Invited by ${escape(item.invited_by)}. Expires ${at(item.expires)}.</p>
      ${quickForm('admin/team/revoke', {id:item.id}, 'Cancel invitation', 'Invitation cancelled.')}`)).join('')}`);
}

export const businessSections = {
  Team: {path:'admin/team', render:team}
};
