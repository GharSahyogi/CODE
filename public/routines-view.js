// Regular visits: the same days and time every week (src/routines.mjs).
import { indiaDate } from './agreement-terms.js';
import { availabilityText, dayParts, namesFrom, weekdays } from './areas.js';
import { choice, hidden, quickForm } from './business-view.js';
import { action, escape, facts, field, form, own, panel, row, visitLength } from './components.js';

const clock = new Intl.DateTimeFormat('en-IN', {hour:'numeric', minute:'2-digit', timeZone:'UTC'});
const dates = new Intl.DateTimeFormat('en-IN', {weekday:'short', day:'numeric', month:'short', timeZone:'UTC'});
const longDate = new Intl.DateTimeFormat('en-IN', {weekday:'short', day:'numeric', month:'short', year:'numeric', timeZone:'UTC'});
const at = date => Date.parse(date + 'T00:00:00Z');
const daysText = days => days.length === 7 ? 'Every day' : weekdays.filter(([id]) => days.includes(id)).map(([, label]) => label).join(', ');
const timeText = item => `${clock.format(item.start_minute * 60_000)} – ${clock.format((item.start_minute + item.duration_minutes) * 60_000)}`;
export const routineText = item => `${daysText(item.days)}, ${timeText(item)}`;
const addDays = (date, count) => new Date(at(date) + count * 86_400_000).toISOString().slice(0, 10);

const about = (item, role) => `<h3>${escape(item.category)} <small>Request #${item.request_id}</small></h3>` + facts([['Professional', role === 'professional' ? '' : own(item.professional_name)], ['Days', daysText(item.days)], ['Time', timeText(item)], ['Each visit', visitLength(item.duration_minutes)],
  ['First visit', item.first_date && (item.status === 'offered' || item.starts_on > indiaDate()) ? longDate.format(at(item.first_date)) : ''], ['Last day', item.ends_on ? longDate.format(at(item.ends_on)) : '']]);

// Setting a last day. Families and professionals use it as well as the team.
const stopForm = (item, role) => {
  const notice = item.notice_days ? addDays(indiaDate(), item.notice_days) : indiaDate();
  return `<details><summary>${item.ends_on ? 'Change the last day' : 'Stop these visits'}</summary>${form('routines/end', hidden({id:item.id}) + field('Last day', 'ends_on', item.ends_on ?? notice, 'date', `required min="${indiaDate()}"`) +
    `<small>${item.notice_days ? `The agreement asks for ${item.notice_days} days’ notice. ` : ''}Visits after this day are cancelled, and the other side is told.${role === 'family' && item.agreement ? ' Your agreement and its price carry on until our team ends it. Write to us in Support to stop that too.' : ''}</small>`, 'Save last day', 'Last day saved.')}</details>`;
};
const current = (item, role) => row(`${about(item, role)}
  ${item.missing.length ? `<p class="time-off-warning">No visit on these days: <strong>${item.missing.slice(0, 8).map(date => dates.format(at(date))).join('; ')}${item.missing.length > 8 ? '…' : ''}</strong></p>` : ''}
  ${stopForm(item, role)}`);

export function routinePanel(routines = [], role) {
  const offers = routines.filter(item => item.status === 'offered');
  const active = routines.filter(item => item.status === 'active');
  const replaced = item => { const old = active.find(other => other.id === item.replaces); return old ? `<p>This takes over from your visits on ${routineText(old)}.</p>` : ''; };
  const suggested = !offers.length ? '' : role === 'family'
    ? panel('Regular visits for you to check', offers.map(item => `${about(item, role)}${replaced(item)}
        <p>Accept once. Visits are then booked four weeks ahead, and keep going until either of you sets a last day. You can still move or cancel a single visit.</p>
        <div class="actions">${quickForm('routines/answer', {id:item.id, answer:'accept'}, 'Accept these visits', 'Your regular visits are booked.', {variant:'primary'})}
          ${quickForm('routines/answer', {id:item.id, answer:'decline'}, 'Decline', 'Regular visits declined.', {confirm:'Decline these regular visits?'})}</div>`).join('<hr>'), 'data-your-turn data-routine-offers')
    : panel('Waiting for the family', offers.map(item => row(`${about(item, role)}${replaced(item)}${quickForm('routines/withdraw', {id:item.id}, 'Withdraw', 'Suggestion withdrawn.', {confirm:'Withdraw these regular visits?'})}`)).join(''));
  return suggested + (active.length ? panel('Regular visits', active.map(item => current(item, role)).join(''), 'data-routines') : '');
}

const firstHour = {morning:'08:00', afternoon:'13:00', evening:'18:00', night:'21:00'};
// Suggests the days the family asked for. The team can fill it in for a professional they have spoken to.
export function routineForm(item, routines = [], role = 'professional') {
  // Someone else may share this family's visits, and has these days already.
  const taken = namesFrom(item.days_taken ?? 0, weekdays);
  const days = namesFrom(item.avail_days, weekdays).filter(day => !taken.includes(day));
  const [part] = namesFrom(item.avail_periods, dayParts);
  const tomorrow = addDays(indiaDate(), 1);
  const active = routines.filter(other => other.status === 'active' && other.enquiry_id === item.id);
  return `<details class="regular-offer"><summary>Set regular days</summary>
    <p>${role === 'admin' ? 'For a professional who would rather do this by phone. The family still has to accept.' : 'For visits on the same days every week. The family accepts once, and visits keep being booked until one of you sets a last day.'}</p>
    ${form('routines/offer', hidden({enquiry:item.id}) + `<fieldset><legend>Days</legend><div class="day-picks">${weekdays.map(([id, label]) =>
        `<label class="pick"><input type="checkbox" name="days" value="${id}" data-multi ${days.includes(id) ? 'checked' : ''}><span>${label}</span></label>`).join('')}</div>${taken.length ? `<p class="time-off-warning">Another professional already has visits on these days: <strong>${daysText(taken)}</strong></p>` : ''}${availabilityText(item) ? `<small>${taken.length ? 'The other days the family asked for are chosen.' : 'The days the family asked for are chosen.'}</small>` : ''}</fieldset>
      <div class="rate-fields">${field('Start time', 'time', firstHour[part] ?? '', 'time', 'required')}
        ${field('Visit length in minutes', 'duration_minutes', item.duration_minutes ?? '', 'number', 'required min="1" max="1440"' + (item.duration_minutes ? ' readonly' : ''))}
        ${field('First day', 'starts_on', tomorrow, 'date', `required min="${indiaDate()}" max="${addDays(indiaDate(), 60)}"`)}</div>
      ${active.length ? `<label>Is this a change?<select name="replaces"><option value="">No, add these visits</option>${active.map(other => `<option value="${other.id}">Yes, instead of ${routineText(other)}</option>`).join('')}</select></label>` : ''}
      ${role === 'admin' ? '<label class="check"><input type="checkbox" name="agreed" required> I’ve agreed these days with the professional</label>' : ''}`,
      'Send to the family', 'Sent to the family.')}</details>`;
}
// Under a connected introduction in the team's list.
export const teamRoutines = item => (item.routines ?? []).map(routine => row(`${about(routine, 'admin')}
  ${routine.status === 'offered' ? `<p class="muted">Waiting for the family.</p>${action('Withdraw', 'routines/withdraw', routine.id)}` : stopForm(routine)}`)).join('') + routineForm(item, item.routines, 'admin');

// Under a connected introduction in the team's list: a second professional for the days the first one doesn't work.
const reliefStatus = {requested:['requested', 'Asked'], accepted:['requested', 'Family is deciding'], family_accepted:['requested', 'Ready to connect'], connected:['connected', 'Sharing']};
export function reliefPanel({id, relief}) {
  if (!relief) return '';
  const {people, candidates} = relief;
  return `<details class="relief-cover" ${people.length ? 'open' : ''}><summary>Share these visits with another professional</summary>
    <p>For plans one person shouldn’t work alone, such as visits every day. Ask a second professional. Once they and the family agree, connect them, then set their days. The price and the agreement stay the same.</p>
    ${people.map(person => row(`<div class="entry-header"><p><strong>${escape(person.name)}</strong></p><span class="status" data-status="${reliefStatus[person.status][0]}">${reliefStatus[person.status][1]}</span></div>
      ${person.status === 'connected' ? '' : person.status === 'family_accepted' ? action('Mark as connected', 'admin/connect', person.id, '', 'primary') : ''}
      ${person.status === 'connected' ? '' : quickForm('admin/relief/withdraw', {id:person.id}, 'Withdraw', 'Request withdrawn.', {confirm:`Stop asking ${person.name} to share these visits?`})}`)).join('')}
    ${candidates.length ? form('admin/relief/ask', hidden({enquiry:id}) + choice('Professional', 'professional', [['', 'Choose someone'], ...candidates.map(person => [person.id, `${person.name}${person.days.length ? ` (${daysText(person.days)})` : ''}`])], '', 'required') +
      `<div class="rate-fields">${field('Their pay (₹, optional)', 'pay', '', 'text', 'inputmode="decimal" maxlength="12"')}${choice('For each', 'pay_unit', [['visit', 'Visit'], ['hour', 'Hour']])}</div>
      <small>Only your team and this professional see the pay. It is used for their monthly statement.</small>`, 'Ask them', 'We’ve asked them.')
      : '<p class="muted">Nobody else is approved for this service, area and time yet.</p>'}</details>`;
}
