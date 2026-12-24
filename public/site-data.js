// What the founder has published: plans, open areas and business details. The server writes it into each page.
import { escape, own, paise, visitLength } from './components.js';
import { servesText } from './areas.js';

export function siteData() {
  try { return JSON.parse(document.querySelector('#site-data')?.textContent || '{}'); }
  catch { return {}; }
}

export const planPrice = plan => `${paise(plan.price_paise)} per ${plan.period}`;
export const planTerms = plan => [
  plan.visits && (plan.period === 'visit' ? '' : `${plan.visits} ${plan.visits === 1 ? 'visit' : 'visits'} a ${plan.period}`),
  plan.visit_minutes && `${visitLength(plan.visit_minutes)} each visit`,
  plan.notice_days && `${plan.notice_days} days’ notice to stop`
].filter(Boolean).join(', ');

// Plans for one service on its public page. Nothing is shown until a plan is published.
export function planSection(service, site) {
  const plans = (site.plans ?? []).filter(plan => plan.category === service.name);
  if (!plans.length) return '';
  return `<section id="care-plans" aria-labelledby="care-plans-title"><h2 id="care-plans-title">Plans and prices</h2>
    <div class="plan-list">${plans.map(plan => `<article class="plan">
      <div class="plan-head"><h3>${own(plan.name)}</h3><p class="plan-price">${planPrice(plan)}</p></div>
      ${plan.summary ? `<p>${own(plan.summary)}</p>` : ''}
      ${planTerms(plan) ? `<p class="muted">${escape(planTerms(plan))}</p>` : ''}
      ${plan.includes ? `<ul data-own>${plan.includes.split('\n').map(line => `<li>${escape(line)}</li>`).join('')}</ul>` : ''}
      <button type="button" class="btn btn-secondary" data-action="family" data-category="${escape(service.name)}" data-plan="${plan.id}">Ask for this plan<span class="visually-hidden">: ${escape(plan.name)}</span></button>
    </article>`).join('')}</div>
    <p class="muted">You agree the final plan with our team before anything starts.</p></section>`;
}

// Where a service is offered, once the founder has chosen areas.
export function openText(service, site) {
  if (!site.areas?.length) return '';
  const places = site.areas.filter(area => !area.service || area.service === service.name);
  if (!places.length) return 'Not open yet. Send a request to join the waiting list.';
  return `Open in ${places.map(area => area.localities.length ? servesText(area) : 'all of ' + area.cityName).join('; ')}.`;
}

export function planChoice(site, chosen) {
  const plans = site.plans ?? [];
  if (!plans.length) return '';
  const groups = [...new Set(plans.map(plan => plan.category))];
  return `<label>Plan (optional)<select name="plan"><option value="">Not sure yet</option>${groups.map(group => `<optgroup label="${escape(group)}">
    ${plans.filter(plan => plan.category === group).map(plan => `<option value="${plan.id}" ${plan.id === Number(chosen) ? 'selected' : ''}>${escape(plan.name)}, ${planPrice(plan)}</option>`).join('')}</optgroup>`).join('')}</select></label>`;
}
