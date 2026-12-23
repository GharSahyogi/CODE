import { serviceIcon, serviceUrl } from './catalogue-view.js';
import { services } from './services.js';
import { escape, rate, rateFields, scheduleText, badge, category, field, form, action, area, availability, areaFields, availabilityFields, checksDone } from './components.js';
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

function requestCard(request, introductions) {
  const attached = introductions.filter(item => item.requirement_id === request.id && item.status !== 'cancelled');
  return `<article class="request-entry">
    <div class="entry-header"><h3>${escape(request.category)}</h3>${badge(request.status)}</div>
    ${nextSteps[request.status] ? `<p class="family-next-step">${nextSteps[request.status]}</p>` : ''}
    <p>${area(request)} · ${scheduleText(request)} · ${rate(request.budget, request.budget_unit)} budget</p>
    ${availability(request) ? `<p>Requested times: ${availability(request)}</p>` : ''}
    ${request.details ? `<p>${escape(request.details)}</p>` : ''}
    ${progress(request.status)}
    ${attached.map(item => {
      if (item.status === 'accepted') return `<div class="decision">
        <p><strong>${escape(item.professional_name)} accepted the introduction.</strong></p>
        ${checksDone(item.checks)}
        <p>Decide whether you’d like our team to help you connect.</p>
        <div class="actions">${action('Continue &amp; connect','family/respond',item.id,'data-status="accepted"','primary')}
        ${action('Decline','family/respond',item.id,'data-status="declined" data-confirm="Decline this introduction?"','danger')}</div>
      </div>`;
      const name = ['family_accepted','connected'].includes(item.status) ? ` · ${escape(item.professional_name)}` : '';
      return `<p class="muted">Introduction: ${badge(item.status)}${name}</p>${name ? checksDone(item.checks) : ''}`;
    }).join('')}
    <div class="family-service-actions">
      ${['connected','cancelled','declined'].includes(request.status) ? `<button class="btn btn-secondary" data-action="request-service" data-category="${escape(request.category)}" data-city="${escape(request.city || '')}" data-locality="${escape(request.locality)}">Request again</button>` : ''}
      ${['connected','cancelled'].includes(request.status) ? '' :
        action('Cancel request','requirements/cancel',request.id,'data-confirm="Cancel this request and any active introduction?"','ghost')}
    </div>
  </article>`;
}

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
      ${cards(history) || '<p class="muted">Your past requests will appear here.</p>'}
    </section>
  </div>`;
}

export function familyOverview(data) {
  const current = data.requirements.filter(item => !['connected', 'cancelled', 'declined'].includes(item.status));
  const waiting = new Set(data.enquiries.filter(item => item.status === 'accepted').map(item => item.requirement_id));
  const latest = current.find(item => waiting.has(item.id)) || current[0];
  const lastService = data.requirements[0];
  return `<div class="family-home-grid">
    <section class="family-welcome family-quick-start">
      <div><h2>Find care for your home</h2><p>Choose a service and tell us when you need help.</p></div>
      <div class="actions">
        <button class="btn btn-primary" data-action="new-family-request">Request care</button>
        <button type="button" class="btn btn-secondary" data-request-area>Choose your request area</button>
      </div>
    </section>
    ${latest ? `<section class="family-current"><div class="entry-header"><h2>Current request</h2>${badge(latest.status)}</div>
      <p><strong>${escape(latest.category)}</strong> · ${area(latest)}</p>
      <p>${nextSteps[latest.status] || ''}</p>
      <button class="btn btn-secondary" data-action="family-activity">${waiting.has(latest.id) ? 'Review introduction' : 'Track requests'}</button>
    </section>` : `<section class="family-current"><h2>${lastService ? 'Need care again?' : 'Your activity'}</h2>
      <p>${lastService ? `Start another ${escape(lastService.category.toLowerCase())} request.` : 'Track your requests and review introductions here.'}</p>
      ${lastService ? `<button class="btn btn-secondary" data-action="request-service" data-category="${escape(lastService.category)}" data-city="${escape(lastService.city || '')}" data-locality="${escape(lastService.locality)}">Request again</button>` : '<button class="btn btn-secondary" data-action="family-activity">View activity</button>'}
    </section>`}
  </div>
  <section class="family-section" aria-labelledby="family-services">
    <div class="entry-header"><h2 id="family-services">Explore services</h2>
      <button class="btn btn-secondary" data-action="directory">Browse professionals</button></div>
    <div class="family-services">${services.map(service => `<article class="family-service">
      <div class="family-service-top">
        <span class="family-service-icon">${serviceIcon(service.id)}</span>
        <button type="button" class="btn btn-ghost family-service-info" data-service-info aria-haspopup="dialog" aria-label="About ${escape(service.name)}">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/></svg>
        </button>
      </div>
      <h3>${escape(service.name)}</h3><p>${escape(service.summary)}</p>
      <div class="family-service-actions">
        <button type="button" class="btn btn-primary" data-action="request-service" data-category="${escape(service.name)}" aria-label="Request ${escape(service.name)}">Request care</button>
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
  </section>
  <section class="family-section"><h2>Plan care that fits your routine</h2>
    <div class="family-guides">
      <a href="${serviceUrl('nanny')}"><strong>Plan recurring childcare</strong><span>See what to include when you need regular help.</span></a>
      <a href="${serviceUrl('cooking')}"><strong>Get ready for home cooking</strong><span>Think through meals, dietary preferences and timing.</span></a>
      <a href="/how-it-works"><strong>What happens after a request?</strong><span>See how our team coordinates introductions.</span></a>
    </div>
  </section>
  <div class="family-resources"><a href="/help">Help with your requests</a><a href="/founding-100#step=2">Founding 100 membership</a></div>`;
}

export function requestView(service, categories, place = preferredArea(), times = {}) {
  const presets = ['Weekdays 9am–1pm','Weekdays 4–8pm','Full-day routine','Weekend hours'];
  const fields = category(service, categories) +
    areaFields(place) +
    availabilityFields(times) +
    field('Exact hours and frequency','schedule','','text','required maxlength="180" placeholder="Example: Weekdays, 3–7 pm"') +
    `<div class="schedule-chips" aria-label="Add a schedule suggestion">${presets.map(schedule =>
      `<button class="btn btn-secondary" type="button" data-schedule="${schedule}">${schedule}</button>`).join('')}</div>` +
    field('Minutes per visit (optional)','duration_minutes','','number','min="1" max="1440" step="1" placeholder="Example: 90"') +
    rateFields('budget') +
    '<label>Duties or preferences<textarea name="details" maxlength="1200"></textarea><small>For care, describe non-medical duties. Leave out names, home addresses and medical details.</small></label>';
  return `<div class="request-editor" id="customer-request">
    <p class="pilot-note">Our team reviews your request before arranging an introduction. No payment is collected.</p>
    ${form('requirements',fields,'Submit request','Request submitted.')}
  </div>`;
}

export function familyNavigation(root, active) {
  const section = root.querySelector('.workspace');
  const content = document.createElement('div');
  content.className = 'customer-content';
  content.append(...section.childNodes);
  section.classList.add('customer-workspace');
  section.innerHTML = `<aside class="family-nav"><nav aria-label="Your GharSahyogi account">
    ${[['dashboard','My care'],['family-activity','Activity'],['directory','Professionals'],['account','Account']]
      .map(([intent,label]) => `<button type="button" class="btn btn-ghost" data-action="${intent}" ${intent === active ? 'aria-current="page"' : ''}>${label}</button>`).join('')}
  </nav></aside>`;
  section.append(content);
  for (const button of content.querySelectorAll('[data-service-info]')) {
    button.addEventListener('click', () => button.closest('.family-service').querySelector('dialog').showModal());
  }
  document.body.classList.add('customer-mode');
  content.querySelector('h1').focus();
}
