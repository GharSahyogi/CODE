import { servicePhoto } from './catalogue-view.js';
import { services } from './services.js';
import { escape, own, facts, visitLength, usualWeek, badge, field, form, action, area, availability, areaFields, availabilityFields, checksDone, requestPrice } from './components.js';
import { servesText } from './areas.js';
import { planChoice, plansFor, priceFrom, siteData } from './site-data.js';
import { indiaDate } from './agreement-terms.js';
import { day } from './agreements-view.js';
import { phoneField } from './people-view.js';
import { visitTime } from './visits.js';
import { preferredArea } from './location.js';

// Declined means the search goes on, so to a family it reads as the first step again.
const stage = status => status === 'declined' ? 'submitted' : status;
const over = status => ['connected', 'cancelled'].includes(status);

function progress(status) {
  const current = {submitted:0, requested:1, accepted:2, family_accepted:2, connected:3}[stage(status)];
  if (current === undefined) return '';
  return `<ol class="progress" aria-label="Setting up your subscription">
    ${['Plan chosen','Asking a professional','Your approval','Matched'].map((label, index) =>
      `<li class="${index <= current ? 'complete' : ''}" ${index === current ? 'aria-current="step"' : ''}>${label}</li>`).join('')}
  </ol>`;
}

const nextSteps = {
  submitted: 'We’re finding a professional for your days and area.',
  requested: 'We’ve asked a professional. We’re waiting for their answer.',
  accepted: 'A professional is ready. See their checks and decide.',
  family_accepted: 'You approved your professional. Our team will connect you shortly.',
  connected: 'You’re matched. Your visits and terms appear on your home page.',
  cancelled: 'You cancelled this before it started.'
};

// Names the person the family chose while they wait to hear back from them.
function nextStep(request, introductions) {
  const own = introductions.filter(item => item.requirement_id === request.id);
  if (request.status === 'connected' && own.some(item => item.status === 'accepted')) return 'Another professional can share your visits. See their checks and decide.';
  if (request.requested_name && request.status === 'submitted' && !own.length) {
    return `We’re checking whether ${escape(request.requested_name)} is free for you.`;
  }
  if (request.status === 'requested' && own.some(item => item.asked_for && item.status === 'requested')) {
    return `We’re waiting for ${escape(request.requested_name)} to respond.`;
  }
  return nextSteps[stage(request.status)] ?? '';
}

function requestCard(request, introductions) {
  const attached = introductions.filter(item => item.requirement_id === request.id && ['accepted', 'family_accepted', 'connected'].includes(item.status));
  const next = nextStep(request, introductions);
  const closed = over(request.status);
  return `<article class="request-entry">
    <div class="entry-header"><h3>${escape(request.category)}</h3>${badge(stage(request.status))}</div>
    ${next ? `<p class="family-next-step">${next}</p>` : ''}
    ${progress(request.status)}
    ${attached.map(item => item.status === 'accepted' ? `<div class="decision">
        <p><strong>${escape(item.professional_name)} is ready to ${item.relief_for ? 'share your visits' : 'work with you'}.</strong></p>
        ${checksDone(item.checks)}
        <p>${item.relief_for ? 'They would come on the days your usual professional doesn’t. Your price stays the same.' : 'Approve them, or say no and we’ll look for someone else.'}</p>
        <div class="actions">${action('Approve','family/respond',item.id,'data-status="accepted"','primary')}
        ${action('Find someone else','family/respond',item.id,'data-status="declined" data-confirm="Say no to this professional? We’ll look for someone else."')}</div>
      </div>` : `<div class="introduced"><p><strong>${own(item.professional_name)}</strong></p>${item.relief_for ? `<p class="muted">${item.status === 'connected' ? 'Shares your visits' : 'You approved them to share your visits. Our team will connect them shortly.'}</p>` : ''}${checksDone(item.checks)}</div>`).join('')}
    ${closed ? '<details><summary>Details</summary>' : ''}${facts([['Plan', own(request.plan_name)], [request.plan_name ? 'Price' : 'Budget', requestPrice(request)], ['Professional you chose', own(request.requested_name)], ['First visit wanted', request.requested_start ? visitTime(request.requested_start, request.duration_minutes) : ''],
      ['Start from', request.start_on ? day(request.start_on) : ''], ['Area', area(request)], ['Days', availability(request)], ['Exact times', own(request.schedule)], ['Each visit', visitLength(request.duration_minutes)], ['Details', own(request.details), 'long']])}${closed ? '</details>' : ''}
    ${closed ? '' : `<div class="family-service-actions">${action('Cancel','requirements/cancel',request.id,'data-confirm="Cancel this subscription before it starts? You owe nothing."','ghost')}</div>`}
  </article>`;
}

export const olderRequestsButton = before => `<button type="button" class="btn btn-secondary" data-action="older-requests" data-before="${before}">Show older</button>`;
export const requestCards = (requests, introductions = []) => requests.map(item => requestCard(item, introductions)).join('');
export function familyActivity(data) {
  const waiting = new Set(data.enquiries.filter(item => item.status === 'accepted').map(item => item.requirement_id));
  // A running subscription comes back here while the family decides on someone to share its visits.
  const active = data.requirements.filter(item => !over(item.status) || waiting.has(item.id));
  const decisions = active.filter(item => waiting.has(item.id));
  const inProgress = active.filter(item => !waiting.has(item.id));
  const history = data.requirements.filter(item => over(item.status) && !waiting.has(item.id));
  const cards = requests => requests.map(item => requestCard(item, data.enquiries)).join('');
  return `<div class="family-activity" id="customer-activity">
    ${decisions.length ? `<section class="family-section request-register"><h2>Ready for your approval</h2>${cards(decisions)}</section>` : ''}
    <section class="family-section request-register"><h2>Being set up</h2>
      ${cards(inProgress) || '<p class="muted">Nothing is being set up.</p>'}
    </section>
    <section class="family-section request-register"><h2>Matched and cancelled</h2>
      <div data-older-requests>${cards(history) || '<p class="muted">Your earlier plans will appear here.</p>'}</div>
      ${data.olderRequests ? olderRequestsButton(data.olderRequests) : ''}
    </section>
  </div>`;
}

// What is being set up now, then everything a family can add.
export function familyOverview(data) {
  const waiting = new Set(data.enquiries.filter(item => item.status === 'accepted').map(item => item.requirement_id));
  const current = data.requirements.filter(item => !over(item.status) || waiting.has(item.id));
  const latest = current.find(item => waiting.has(item.id)) || current[0];
  const site = siteData();
  return `${latest ? `<section class="family-current" ${waiting.has(latest.id) ? 'data-your-turn' : ''}>
      <div class="entry-header"><h2>${escape(latest.category)}</h2>${badge(stage(latest.status))}</div>
      <p>${nextStep(latest, data.enquiries)}</p>
      ${progress(latest.status)}
      <button class="btn ${waiting.has(latest.id) ? 'btn-primary' : 'btn-secondary'}" data-action="family-activity">${waiting.has(latest.id) ? 'Meet your professional' : 'See details'}</button>
    </section>` : ''}
  <section class="family-find" aria-labelledby="family-services">
    <div class="entry-header"><h2 id="family-services">${data.requirements.length ? 'Add another service' : 'Choose your first plan'}</h2>
      <button class="btn btn-ghost" data-action="directory">Browse professionals</button></div>
    <div class="family-services">${services.map(service => `<article class="family-service">
      ${servicePhoto(service.id, {described:false})}
      <div><h3>${escape(service.name)}</h3><p>${escape(service.summary)}</p><p class="help-price">${priceFrom(service, site) || 'Prices coming soon'}</p></div>
      <div class="family-service-actions">
        <button type="button" class="btn btn-secondary" data-action="subscribe" data-category="${escape(service.name)}">${plansFor(service, site).length ? 'Choose a plan' : 'Tell me when it opens'}<span class="visually-hidden">: ${escape(service.name)}</span></button>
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
    <div class="family-resources"><a href="/plans">Compare all plans</a><a href="/how-it-works">How it works</a><a href="/founding-100#step=2">Founding 100 membership</a></div>
  </section>`;
}

const nextNote = '<div class="requested-person" data-next><h2>What happens next</h2><ol><li>We find a professional for your days and area.</li><li>You see their checks and approve them.</li><li>You accept the terms and visits begin.</li></ol><p><strong>Nothing to pay now.</strong> You can cancel from your dashboard at any time.</p></div>';

const dayName = new Intl.DateTimeFormat('en-IN', {weekday:'short', day:'numeric', month:'short', timeZone:'UTC'});
const clock = new Intl.DateTimeFormat('en-IN', {hour:'numeric', minute:'2-digit', timeZone:'UTC'});
// Open times as buttons to pick from, a day at a time.
// from: the start date the family gave, which leaves out earlier days.
export function openTimesList({days}, chosen = '', from = '') {
  if (!days.length) return `<legend>Choose a first visit (optional)</legend><p class="muted" role="status">${from ? 'No open times from your start date in the next two weeks.' : 'No open times of this length in the next two weeks.'} Continue without one, and agree a time together.</p>`;
  if (!days.some(day => chosen.slice(0, 10) === day.date && day.times.includes(chosen.slice(11)))) chosen = '';
  return `<legend>Choose a first visit (optional)</legend><p class="muted" role="status">Open times for the next two weeks, in India.</p>
    <label class="open-time"><input type="radio" name="start" value="" ${chosen ? '' : 'checked'}><span>Not yet</span></label>
    ${days.map(day => { const name = dayName.format(Date.parse(day.date + 'T00:00Z')); return `<div role="group" aria-label="${name}"><p>${name}</p><div>${day.times.map(time => `<label class="open-time"><input type="radio" name="start" value="${day.date}T${time}" ${chosen === `${day.date}T${time}` ? 'checked' : ''}>
      <span>${clock.format(Date.parse(`${day.date}T${time}Z`))}</span></label>`).join('')}</div></div>`; }).join('')}`;
}

// Prices on the site are the same for everyone, so members are told what comes off.
export const memberSaving = discount => discount ? `<p class="founding-saving"><strong>You save ${discount}% as a Founding 100 member.</strong> We take it off the price in the terms you accept.</p>` : '';

// The subscription form. person: the directory profile the family chose, if any.
export function subscribeView(service, {plans = siteData().plans ?? [], place = preferredArea(), times = {}, person = null, plan = '', phone = ''} = {}) {
  const offered = plans.filter(item => item.category === service);
  // Each part has its name on the left and its fields on the right.
  const part = (title, fields) => `<section class="form-part"><h2>${title}</h2><div>${fields}</div></section>`;
  if (!offered.length) return `<div class="request-editor" id="customer-request">
    <div class="requested-person"><h2>${escape(service)}</h2><p>Prices for this service aren’t published yet. Tell us where you live and we’ll send you an update when you can subscribe.</p></div>
    ${form('waiting-list/join', `<input type="hidden" name="category" value="${escape(service)}">` + part('Your area', areaFields(place)), 'Tell me when it opens', 'You’re on the waiting list. We’ll tell you here when we open.')}</div>`;
  const fields = `<input type="hidden" name="category" value="${escape(service)}">` + (person ? `<input type="hidden" name="professional" value="${person.id}">` : '') +
    part('Your plan', planChoice(offered, plan) + '<p><a href="/plans">Compare all plans</a></p>') +
    part('Days and times', availabilityFields(times) +
      field('Exact times','schedule','','text','required maxlength="180" placeholder="Example: Weekdays, 3–7 pm"') +
      (person?.shares_openings ? '<fieldset class="open-times" data-open-times><legend>Choose a first visit (optional)</legend><p class="muted" role="status">Finding open times…</p></fieldset>' : '') +
      field('Start from (optional)','start_on','','date',`min="${indiaDate()}"`)) +
    part('Your home', areaFields(place) +
      (phone ? '' : phoneField('', siteData().phone) + '<small>For our team to call you about your subscription. Nobody else sees it unless you choose to show it.</small>')) +
    part('What the work involves', '<input type="hidden" name="detailsShown" value="true"><label>Duties or preferences<textarea name="details" maxlength="1200"></textarea><small>Describe the duties, and any food allergies. Leave out names, home addresses and other medical details. A professional reads this before accepting.</small></label>');
  return `<div class="request-editor" id="customer-request">
    ${person ? `<div class="requested-person" data-requested-person>
      <p><strong>${own(person.name)}</strong> serves ${escape(servesText(person))}.</p>
      ${usualWeek(person)}
      <p>We’ll ask ${escape(person.name)} first. If they can’t take it, we’ll look for someone else.</p>
      <p><strong>Nothing to pay now.</strong> You can cancel from your dashboard at any time.</p>
      <button type="button" class="btn btn-secondary" data-action="any-professional">Let our team choose instead</button>
    </div>` : nextNote}
    ${form('requirements',fields,'Confirm my plan','Plan confirmed. We’re finding your professional.')}
  </div>`;
}
export { nextNote };

// Icon paths for the bottom bar on small screens. Larger screens show the labels alone.
const familyViews = [
  ['dashboard', 'Home', 'M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1Z'],
  ['family-activity', 'Subscriptions', 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01'],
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
