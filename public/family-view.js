import { serviceIcon, serviceUrl } from './catalogue-view.js';
import { services } from './services.js';
import { escape, money, badge, category, field, form, action } from './components.js';
import { requestArea } from './location.js';

function progress(status) {
  const current = {submitted:0, requested:1, accepted:2, family_accepted:2, connected:3}[status];
  if (current === undefined) return '';
  return `<ol class="progress" aria-label="Request progress">
    ${['Submitted','Introduction requested','Professional accepted','Connected'].map((label, index) =>
      `<li class="${index <= current ? 'complete' : ''}" ${index === current ? 'aria-current="step"' : ''}>${label}</li>`).join('')}
  </ol>`;
}

function requestCard(request, introductions) {
  const attached = introductions.filter(item => item.requirement_id === request.id && item.status !== 'cancelled');
  return `<article class="request-entry">
    <div class="entry-header"><h3>${escape(request.category)}</h3>${badge(request.status)}</div>
    <p>${escape(request.locality)} · ${escape(request.schedule)} · ${money(request.budget)} budget</p>
    ${request.details ? `<p>${escape(request.details)}</p>` : ''}
    ${progress(request.status)}
    ${attached.map(item => {
      if (item.status === 'accepted') return `<div class="decision">
        <p><strong>${escape(item.professional_name)} accepted the introduction.</strong></p>
        <p>Decide whether you’d like our team to help you connect.</p>
        <div class="actions">${action('Continue &amp; connect','family/respond',item.id,'data-status="accepted"','primary')}
        ${action('Decline','family/respond',item.id,'data-status="declined" data-confirm="Decline this introduction?"','danger')}</div>
      </div>`;
      const name = ['family_accepted','connected'].includes(item.status) ? ` · ${escape(item.professional_name)}` : '';
      return `<p class="muted">Introduction: ${badge(item.status)}${name}</p>`;
    }).join('')}
    ${['connected','cancelled'].includes(request.status) ? '' :
      action('Cancel request','requirements/cancel',request.id,'data-confirm="Cancel this request and any active introduction?"','danger')}
  </article>`;
}

export function familyOverview(data) {
  const area = requestArea();
  const waiting = new Set(data.enquiries.filter(item => item.status === 'accepted').map(item => item.requirement_id));
  const recent = data.requirements.filter(item => !['connected', 'cancelled'].includes(item.status));
  const decisions = recent.filter(item => waiting.has(item.id));
  const active = recent.filter(item => !waiting.has(item.id));
  const history = data.requirements.filter(item => ['connected', 'cancelled'].includes(item.status));
  const cards = requests => requests.map(item => requestCard(item, data.enquiries)).join('');
  return `<div class="family-welcome">
    <p>Request help around your household’s schedule or check how an introduction is progressing.</p>
    <button type="button" class="btn btn-secondary" data-request-area>${area ? escape(area) : 'Choose your request area'}</button>
  </div>
  ${decisions.length ? `<section class="family-section" aria-labelledby="family-decisions"><h2 id="family-decisions">Introductions to review</h2>${cards(decisions)}</section>` : ''}
  <section class="family-section" aria-labelledby="family-services">
    <div class="entry-header"><h2 id="family-services">What can we help with?</h2>
      <button class="btn btn-secondary" data-action="directory">Browse professionals</button></div>
    <div class="family-services">${services.map(service => `<article class="family-service">
      <span class="family-service-icon">${serviceIcon(service.id)}</span>
      <h3>${escape(service.name)}</h3><p>${escape(service.summary)}</p>
      <div class="family-service-actions">
        <button type="button" class="btn btn-primary" data-action="request-service" data-category="${escape(service.name)}" aria-label="Request ${escape(service.name)}">Request care</button>
        <a href="${serviceUrl(service.id)}" aria-label="About ${escape(service.name)}">Details</a>
      </div>
    </article>`).join('')}</div>
  </section>
  <section class="family-section request-register" id="customer-activity" aria-labelledby="family-requests">
    <h2 id="family-requests">Your requests</h2>
    ${cards(active) || (decisions.length ? '<p class="empty-state">Your active introductions are listed above.</p>' : '<p class="empty-state">You have no open requests. Choose a service above to get started.</p>')}
    ${history.length ? `<details class="family-history"><summary>Request history (${history.length})</summary>${cards(history)}</details>` : ''}
  </section>
  <div class="family-resources"><a href="/help">Help with your requests</a><a href="/founding-100#step=2">Founding 100 membership</a></div>`;
}

export function requestView(service, categories, locality = requestArea()) {
  const presets = ['Weekdays 9am–1pm','Weekdays 4–8pm','Full-day routine','Weekend hours'];
  const fields = category(service, categories) +
    field('Locality or PIN code','locality',locality,'text','required maxlength="100"') +
    field('Days, hours and frequency','schedule','','text','required maxlength="180" placeholder="Example: Weekdays, 3–7 pm"') +
    `<div class="schedule-chips" aria-label="Add a schedule suggestion">${presets.map(schedule =>
      `<button class="btn btn-secondary" type="button" data-schedule="${schedule}">${schedule}</button>`).join('')}</div>` +
    field('Budget in ₹','budget','','number','required min="0" max="1000000"') +
    '<label>Duties or preferences<textarea name="details" maxlength="1200"></textarea><small>Say if the budget is per visit or per month. For care, describe non-medical duties. Leave out names, home addresses and medical details.</small></label>';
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
    ${[['dashboard','My care'],['new-family-request','New request'],['directory','Professionals'],['account','Account']]
      .map(([intent,label]) => `<button type="button" class="btn btn-ghost" data-action="${intent}" ${intent === active ? 'aria-current="page"' : ''}>${label}</button>`).join('')}
  </nav></aside>`;
  section.append(content);
  document.body.classList.add('customer-mode');
  content.querySelector('h1').focus();
}
