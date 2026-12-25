import { servicePhoto, serviceUrl } from './catalogue-view.js';
import { services } from './services.js';
import { escape, own, facts, rate, rateFields, visitLength, usualWeek, badge, category, field, form, action, area, availability, areaFields, availabilityFields, checksDone } from './components.js';
import { servesText } from './areas.js';
import { planChoice, siteData } from './site-data.js';
import { phoneField } from './people-view.js';
import { visitTime } from './visits.js';
import { preferredArea } from './location.js';

function progress(status) {
  const current = {submitted:0, requested:1, accepted:2, family_accepted:2, connected:3}[status];
  if (current === undefined) return '';
  return `<ol class="progress" aria-label="Request progress">
    ${['Submitted','Introduction requested','Professional accepted','Connected'].map((label, index) =>
      `<li class="${index <= current ? 'complete' : ''}" ${index === current ? 'aria-current="step"' : ''}>${label}</li>`).join('')}
  </ol>`;
}

const nextSteps = {
  submitted: 'Our team is reviewing your care needs.',
  requested: 'We’re waiting for the professional to respond.',
  accepted: 'Review the introduction and decide whether to connect.',
  family_accepted: 'Our team will coordinate your introduction.',
  connected: 'You’re connected. When your professional offers a time, you can confirm it in Visits.',
  declined: 'This introduction didn’t go ahead. You can send another request.',
  cancelled: 'This request was cancelled.'
};

// Names the person the family asked for while they wait to hear back from them.
function nextStep(request, introductions) {
  const own = introductions.filter(item => item.requirement_id === request.id);
  if (request.requested_name && request.status === 'submitted' && !own.length) {
    return `Our team is reviewing your request for ${escape(request.requested_name)}.`;
  }
  if (request.status === 'requested' && own.some(item => item.asked_for && item.status === 'requested')) {
    return `We’re waiting for ${escape(request.requested_name)} to respond.`;
  }
  return nextSteps[request.status] ?? '';
}

function requestCard(request, introductions) {
  const attached = introductions.filter(item => item.requirement_id === request.id && item.status !== 'cancelled');
  const next = nextStep(request, introductions);
  const closed = ['connected', 'cancelled', 'declined'].includes(request.status);
  return `<article class="request-entry">
    <div class="entry-header"><h3>${escape(request.category)}</h3>${badge(request.status)}</div>
    ${next ? `<p class="family-next-step">${next}</p>` : ''}
    ${progress(request.status)}
    ${attached.map(item => {
      if (item.status === 'accepted') return `<div class="decision">
        <p><strong>${escape(item.professional_name)} accepted the introduction.</strong></p>
        ${checksDone(item.checks)}
        <p>Decide whether you’d like our team to help you connect.</p>
        <div class="actions">${action('Continue &amp; connect','family/respond',item.id,'data-status="accepted"','primary')}
        ${action('Decline','family/respond',item.id,'data-status="declined" data-confirm="Decline this introduction?"','danger')}</div>
      </div>`;
      const name = ['family_accepted','connected'].includes(item.status) ? own(item.professional_name) : '';
      return `<div class="introduced">${name ? `<p><strong>${name}</strong></p>${checksDone(item.checks)}` : `<p>Introduction ${badge(item.status)}</p>`}</div>`;
    }).join('')}
    ${closed ? '<details><summary>Request details</summary>' : ''}${facts([['You asked for', own(request.requested_name)], ['First visit wanted', request.requested_start ? visitTime(request.requested_start, request.duration_minutes) : ''], ['Plan', own(request.plan_name)], ['Area', area(request)], ['Hours', escape(request.schedule)], ['Each visit', visitLength(request.duration_minutes)],
      ['Requested times', availability(request)], ['Budget', rate(request.budget, request.budget_unit)], ['Details', own(request.details), 'long']])}${closed ? '</details>' : ''}
    <div class="family-service-actions">
      ${closed ? `<button class="btn btn-secondary" data-action="request-service" data-category="${escape(request.category)}" data-city="${escape(request.city || '')}" data-locality="${escape(request.locality)}">Request again</button>` : ''}
      ${['connected','cancelled'].includes(request.status) ? '' :
        action('Cancel request','requirements/cancel',request.id,'data-confirm="Cancel this request and any active introduction?"','ghost')}
    </div>
  </article>`;
}

export const olderRequestsButton = before => `<button type="button" class="btn btn-secondary" data-action="older-requests" data-before="${before}">Show older requests</button>`;
export const requestCards = (requests, introductions = []) => requests.map(item => requestCard(item, introductions)).join('');
export function familyActivity(data) {
  const waiting = new Set(data.enquiries.filter(item => item.status === 'accepted').map(item => item.requirement_id));
  const closed = new Set(['connected', 'cancelled', 'declined']);
  const active = data.requirements.filter(item => !closed.has(item.status));
  const decisions = active.filter(item => waiting.has(item.id));
  const inProgress = active.filter(item => !waiting.has(item.id));
  const history = data.requirements.filter(item => closed.has(item.status));
  const cards = requests => requests.map(item => requestCard(item, data.enquiries)).join('');
  return `<div class="family-activity" id="customer-activity">
    ${decisions.length ? `<section class="family-section request-register"><h2>Ready for your review</h2>${cards(decisions)}</section>` : ''}
    <section class="family-section request-register"><h2>In progress</h2>
      ${cards(inProgress) || '<p class="muted">No requests in progress.</p>'}
    </section>
    <section class="family-section request-register"><h2>Past requests</h2>
      <div data-older-requests>${cards(history) || '<p class="muted">Your past requests will appear here.</p>'}</div>
      ${data.olderRequests ? olderRequestsButton(data.olderRequests) : ''}
    </section>
  </div>`;
}

export function familyOverview(data) {
  const current = data.requirements.filter(item => !['connected', 'cancelled', 'declined'].includes(item.status));
  const waiting = new Set(data.enquiries.filter(item => item.status === 'accepted').map(item => item.requirement_id));
  const latest = current.find(item => waiting.has(item.id)) || current[0];
  const lastService = data.requirements[0];
  return `${latest ? `<section class="family-current" ${waiting.has(latest.id) ? 'data-your-turn' : ''}>
      <div class="entry-header"><h2>Current request</h2>${badge(latest.status)}</div>
      <p><strong>${escape(latest.category)}</strong> in ${area(latest)}</p>
      <p>${nextStep(latest, data.enquiries)}</p>
      ${progress(latest.status)}
      <button class="btn ${waiting.has(latest.id) ? 'btn-primary' : 'btn-secondary'}" data-action="family-activity">${waiting.has(latest.id) ? 'Review introduction' : 'Track requests'}</button>
    </section>` : lastService ? `<section class="family-current"><h2>Need care again?</h2>
      <p>Start another ${escape(lastService.category.toLowerCase())} request.</p>
      <button class="btn btn-secondary" data-action="request-service" data-category="${escape(lastService.category)}" data-city="${escape(lastService.city || '')}" data-locality="${escape(lastService.locality)}">Request again</button>
    </section>` : ''}
  <section class="family-find" aria-labelledby="family-services">
    <h2 id="family-services">Find care for your home</h2>
    <p>Choose a service and tell us when you need help.</p>
    <div class="actions">
      <button class="btn btn-primary" data-action="new-family-request">Request care</button>
      <button type="button" class="btn btn-secondary" data-request-area>Choose your request area</button>
      <button class="btn btn-ghost" data-action="directory">Browse professionals</button>
    </div>
    <div class="family-services">${services.map(service => `<article class="family-service">
      ${servicePhoto(service.id, {described:false})}
      <div><h3>${escape(service.name)}</h3><p>${escape(service.summary)}</p></div>
      <div class="family-service-actions">
        <button type="button" class="btn btn-secondary" data-action="request-service" data-category="${escape(service.name)}">Request<span class="visually-hidden"> ${escape(service.name)}</span></button>
        <button type="button" class="btn btn-ghost" data-service-info aria-haspopup="dialog">What’s covered<span class="visually-hidden"> by ${escape(service.name)}</span></button>
      </div>
      <dialog class="family-scope-dialog" aria-labelledby="family-scope-${service.id}">
        <div class="entry-header"><h2 id="family-scope-${service.id}">${escape(service.name)}</h2>
          <form method="dialog"><button class="btn btn-secondary" autofocus>Close</button></form></div>
        <p>${escape(service.description)}</p>
        <h3>What’s included</h3>
        <ul>${service.includes.map(item => `<li>${escape(item)}</li>`).join('')}</ul>
        <h3>Outside this service</h3>
        <ul>${service.excludes.map(item => `<li>${escape(item)}</li>`).join('')}</ul>
      </dialog>
    </article>`).join('')}</div>
  </section>`;
}

export const familyGuides = () => `<section><h2>Plan care that fits your routine</h2>
  <ul class="family-guides">
    <li><a href="${serviceUrl('nanny')}">Plan recurring childcare</a><p>See what to include when you need regular help.</p></li>
    <li><a href="${serviceUrl('cooking')}">Get ready for home cooking</a><p>Think through meals, dietary preferences and timing.</p></li>
    <li><a href="/how-it-works">What happens after a request?</a><p>See how our team coordinates introductions.</p></li>
  </ul>
  <div class="family-resources"><a href="/help">Help with your requests</a><a href="/founding-100#step=2">Founding 100 membership</a></div></section>`;

export const requestNote = '<div class="requested-person"><h2>What happens after a request?</h2><p>Our team reviews your request before arranging an introduction. No payment is collected.</p><a href="/how-it-works">Read how introductions work</a></div>';

// person: the directory profile the family is asking for, if any.
const dayName = new Intl.DateTimeFormat('en-IN', {weekday:'short', day:'numeric', month:'short', timeZone:'UTC'});
const clock = new Intl.DateTimeFormat('en-IN', {hour:'numeric', minute:'2-digit', timeZone:'UTC'});
// Open times as buttons to pick from, a day at a time.
export function openTimesList({days}, chosen = '') {
  if (!days.length) return '<legend>Choose a first visit (optional)</legend><p class="muted" role="status">No open times of this length in the next two weeks. Send your request without one, and agree a time together.</p>';
  return `<legend>Choose a first visit (optional)</legend><p class="muted" role="status">Open times for the next two weeks, in India.</p>
    <label class="open-time"><input type="radio" name="start" value="" ${chosen ? '' : 'checked'}><span>Not yet</span></label>
    ${days.map(day => { const name = dayName.format(Date.parse(day.date + 'T00:00Z')); return `<div role="group" aria-label="${name}"><p>${name}</p><div>${day.times.map(time => `<label class="open-time"><input type="radio" name="start" value="${day.date}T${time}" ${chosen === `${day.date}T${time}` ? 'checked' : ''}>
      <span>${clock.format(Date.parse(`${day.date}T${time}Z`))}</span></label>`).join('')}</div></div>`; }).join('')}`;
}

export function requestView(service, categories, place = preferredArea(), times = {}, person = null, plan = '', phone = '') {
  const presets = ['Weekdays 9am–1pm','Weekdays 4–8pm','Full-day routine','Weekend hours'];
  // Each part has its name on the left and its fields on the right.
  const part = (title, fields) => `<section class="form-part"><h2>${title}</h2><div>${fields}</div></section>`;
  const fields = (person ? `<input type="hidden" name="professional" value="${person.id}">` : '') +
    part('The help you need', category(service, categories) +
      planChoice(siteData(), plan) +
      areaFields(place)) +
    part('Days and times',
      (person?.shares_openings ? '<fieldset class="open-times" data-open-times><legend>Choose a first visit (optional)</legend><p class="muted" role="status">Finding open times…</p></fieldset>' : '') +
      availabilityFields(times) +
      field('Exact hours and frequency','schedule','','text','required maxlength="180" placeholder="Example: Weekdays, 3–7 pm"') +
      `<div class="schedule-chips" aria-label="Add a schedule suggestion">${presets.map(schedule =>
        `<button class="btn btn-secondary" type="button" data-schedule="${schedule}">${schedule}</button>`).join('')}</div>` +
      field(person?.shares_openings ? 'Minutes per visit' : 'Minutes per visit (optional)','duration_minutes',person?.shares_openings ? 60 : '','number','min="1" max="1440" step="1" placeholder="Example: 90"')) +
    part('Budget and contact', rateFields('budget') +
      (phone ? '' : phoneField('', siteData().phone) + '<small>For our team to call you about this request. Nobody else sees it unless you choose to show it.</small>')) +
    part('What the work involves', '<input type="hidden" name="detailsShown" value="true"><label>Duties or preferences<textarea name="details" maxlength="1200"></textarea><small>Describe the duties, and any food allergies. Leave out names, home addresses and other medical details. A professional you ask for, or that we introduce, reads this before accepting.</small></label>');
  return `<div class="request-editor" id="customer-request">
    ${person ? `<div class="requested-person" data-requested-person>
      <p><strong>${own(person.name)}</strong> serves ${escape(servesText(person))}.</p>
      ${usualWeek(person)}
      <p>${siteData().direct ? `We send your request straight to ${escape(person.name)}, and you’re connected as soon as they accept.` : `Our team reviews your request, then asks ${escape(person.name)}.`} If they can’t take it, we’ll look for someone else. No payment is collected.</p>
      <button type="button" class="btn btn-secondary" data-action="any-professional">Let our team choose instead</button>
    </div>` : requestNote}
    ${form('requirements',fields,'Submit request','Request submitted.')}
  </div>`;
}

// Icon paths for the bottom bar on small screens. Larger screens show the labels alone.
const familyViews = [
  ['dashboard', 'My care', 'M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1Z'],
  ['family-activity', 'Activity', 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01'],
  ['directory', 'Professionals', 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm-6 9a6 6 0 0 1 12 0m1-15.5a3.5 3.5 0 0 1 0 6.5m5 9a6 6 0 0 0-4-5.6'],
  ['account', 'Account', 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8a7 7 0 0 1 14 0']
];

export function familyNavigation(root, active) {
  const section = root.querySelector('.workspace');
  section.classList.add('customer-workspace');
  section.querySelector('.work-body').classList.add('customer-content');
  section.querySelector('.work-head .shell').insertAdjacentHTML('beforeend', `<nav class="family-nav" aria-label="Your GharSahyogi account">
    ${familyViews.map(([intent, label, path]) => `<button type="button" data-action="${intent}" ${intent === active ? 'aria-current="page"' : ''}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>${label}</button>`).join('')}
  </nav>`);
  for (const button of section.querySelectorAll('[data-service-info]')) {
    button.addEventListener('click', () => button.closest('.family-service').querySelector('dialog').showModal());
  }
  document.body.classList.add('customer-mode');
  section.querySelector('h1').focus();
}
