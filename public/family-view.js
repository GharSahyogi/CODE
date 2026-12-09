import { services } from './services.js';
import { escape, money, badge, category, field, form, action } from './components.js';
import { requestArea } from './location.js';

function progress(status) {
  const current = {submitted:0, requested:1, accepted:2, family_accepted:2, connected:3}[status];
  if (current === undefined) return '';
  return `<ol class="progress" aria-label="Request progress">
    ${['Submitted','Intro requested','Pro accepted','Connected'].map((label, index) =>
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

export function familyOverview(data, user) {
  const open = data.requirements.filter(item => !['connected','cancelled','declined'].includes(item.status)).length;
  const decisions = data.enquiries.filter(item => item.status === 'accepted').length;
  return `<div class="overview-intro">
    <p>Welcome, <strong>${escape(user.name)}</strong>.${requestArea() ? ` <span class="muted">Saved area: ${escape(requestArea())}</span>` : ''}</p>
    <div class="actions"><button class="btn btn-primary" data-action="new-family-request">New support request</button><button class="btn btn-secondary" data-action="directory">Browse staff directory</button></div>
  </div>
  <section class="request-register" id="customer-activity">
    <div class="entry-header"><h2>Requests and introductions</h2><p class="muted"><strong>${open}</strong> open · <strong>${decisions}</strong> awaiting your decision</p></div>
    ${data.requirements.map(item => requestCard(item,data.enquiries)).join('') ||
      '<p class="empty-state">You haven’t sent a request yet. Tell us the service, area and schedule you need.</p>'}
  </section>
  <section class="family-launch"><h2>Request a service</h2><div class="actions">
    ${services.map(service => `<button type="button" class="btn btn-secondary" data-action="request-service" data-category="${escape(service.name)}">${escape(service.name)}</button>`).join('')}
  </div></section>
  <p class="founding-entry"><a href="/founding-100#step=3">Founding 100 membership</a></p>`;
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
  section.innerHTML = `<aside class="customer-sidebar"><nav aria-label="Family workspace">
    ${[['dashboard','Overview'],['new-family-request','New request'],['directory','Staff directory'],['account','Account']]
      .map(([intent,label]) => `<button type="button" class="btn btn-ghost" data-action="${intent}" ${intent === active ? 'aria-current="page"' : ''}>${label}</button>`).join('')}
  </nav></aside>`;
  section.append(content);
  document.body.classList.add('customer-mode');
  content.querySelector('h1').focus();
}
