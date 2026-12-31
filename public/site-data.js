// What the founder has published: plans, open areas and business details. The server writes it into each page.
import { escape, own, paise, visitLength } from './components.js';
import { servesText } from './areas.js';
import { services } from './services.js';

export function siteData() {
  try { return JSON.parse(document.querySelector('#site-data')?.textContent || '{}'); }
  catch { return {}; }
}

// Puts the plans as they are now into the page, so every view reads the same ones.
export function replacePlans(plans) {
  const element = document.querySelector('#site-data');
  if (element) element.textContent = JSON.stringify({ ...siteData(), plans });
}

// "₹8,500 per month", or "₹60,000 for 3 months" when one price covers them all.
export const planPrice = plan => paise(plan.price_paise) + (plan.months ? ` for ${plan.months} months` : ` per ${plan.period}`);
export const planTerms = plan => [
  plan.visits && (plan.period === 'visit' ? '' : `${plan.visits} ${plan.visits === 1 ? 'visit' : 'visits'} a ${plan.period}`),
  plan.visit_minutes && `${visitLength(plan.visit_minutes)} each visit`,
  plan.notice_days && `${plan.notice_days} days’ notice to stop`
].filter(Boolean).join(', ');

// What one visit comes to, so plans of different sizes can be compared.
const eachVisit = plan => plan.visits && plan.period !== 'visit' ? `About ${paise(Math.round(plan.price_paise / (plan.visits * (plan.months ?? 1)) / 100) * 100)} a visit` : '';

export const planLines = plan => plan.includes ? `<ul class="inclusions" data-own>${plan.includes.split('\n').map(line => `<li>${escape(line)}</li>`).join('')}</ul>` : '';
// The kinds of help among some plans, each with its own plans, starting with the kind that costs least.
export function kindsOf(plans) {
  const kinds = new Map();
  for (const plan of [...plans].sort((a, b) => a.price_paise - b.price_paise)) kinds.set(plan.kind || '', [...kinds.get(plan.kind || '') ?? [], plan]);
  return [...kinds].map(([kind, plans]) => ({ kind, plans }));
}
const kindName = kind => kind ? own(kind) : 'Standard';
// The choice shows one kind at a time (style.css), so it works before any script has loaded.
export function planCards(plans, heading = 'h3') {
  const kinds = kindsOf(plans);
  if (kinds.length < 2) return cards(plans, heading);
  const name = 'kind-' + services.find(service => service.name === plans[0].category)?.id;
  return `<div class="plan-kinds"><fieldset class="kind-choice"><legend>Which kind of help fits best?</legend>
      ${kinds.map(({ kind, plans }, index) => `<label><input type="radio" name="${name}" value="${index}" ${index ? '' : 'checked'}>
        <span><strong>${kindName(kind)}</strong><small>${own(plans[0].summary)}</small><b>From ${planPrice(plans[0])}</b></span></label>`).join('')}
    </fieldset><p class="muted">Not sure? <a href="/help">Write to us</a> and we’ll help you decide.</p>
    ${kinds.map(({ plans }) => cards(plans, heading, false)).join('')}</div>`;
}
// Plans side by side. The same facts sit on the same line in each, and the price is always shown.
const cards = (plans, heading, summaries = true) => `<div class="plan-list">${plans.map(plan => `<article class="plan">
      <${heading}>${own(plan.name)}</${heading}>
      <p class="plan-summary">${summaries ? own(plan.summary) : ''}</p>
      <div class="plan-cost"><p class="plan-price">${planPrice(plan)}</p>${eachVisit(plan) ? `<p class="muted">${eachVisit(plan)}</p>` : ''}</div>
      <p class="plan-terms">${escape(planTerms(plan))}</p>
      <div>${planLines(plan)}</div>
      <button type="button" class="btn btn-primary" data-action="subscribe" data-category="${escape(plan.category)}" data-plan="${plan.id}">Choose this plan<span class="visually-hidden" data-own>: ${escape(plan.name)}</span></button>
    </article>`).join('')}</div>`;
export const notYet = category => `<div class="plan-soon"><p>Prices for this service aren’t published yet.</p>
  <button type="button" class="btn btn-secondary" data-action="subscribe" data-category="${escape(category)}">Tell me when it opens</button></div>`;
export const plansFor = (service, site) => (site.plans ?? []).filter(plan => plan.category === service.name);
// Services with a published price come first, so a page opens on something a family can choose today.
export const pricedFirst = site => [...services].sort((a, b) => Boolean(plansFor(b, site).length) - Boolean(plansFor(a, site).length));
// "From ₹8,500 per month", for the smallest plan.
export function priceFrom(service, site) {
  const [cheapest] = plansFor(service, site).sort((a, b) => a.price_paise - b.price_paise);
  return cheapest ? `From ${planPrice(cheapest)}` : '';
}
export const planPromise = 'You pay nothing until you’ve approved your professional and accepted the terms.';

// Where a service is offered, once the founder has chosen areas.
export function openText(service, site) {
  if (!site.areas?.length && !site.limited) return '';
  const places = (site.areas ?? []).filter(area => !area.service || area.service === service.name);
  if (!places.length) return 'Not open yet. Choose a plan to join the waiting list.';
  return `Open in ${places.map(area => area.localities.length ? servesText(area) : 'all of ' + area.cityName).join('; ')}.`;
}

// The plans for one service as choices in the subscription form, under a heading for each kind of help.
export function planChoice(plans, chosen) {
  const kinds = kindsOf(plans);
  const first = plans.find(item => item.id === Number(chosen)) ?? (kinds.length > 1 ? kinds[0].plans[0] : plans[0]);
  const option = plan => `<label>
    <input type="radio" name="plan" value="${plan.id}" required data-minutes="${plan.visit_minutes ?? ''}" data-revision="${plan.revision ?? ''}" ${plan === first ? 'checked' : ''}>
    <span><strong>${own(plan.name)}</strong><b>${planPrice(plan)}</b><small>${escape(planTerms(plan))}</small></span></label>`;
  return `<fieldset class="plan-choice"><legend>Plan</legend>${kinds.length < 2 ? plans.map(option).join('')
    : kinds.map(({ kind, plans }) => `<p class="kind-heading">${kindName(kind)}</p>${plans.map(option).join('')}`).join('')}</fieldset>`;
}
