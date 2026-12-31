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

// The monthly plan for the same care as a package: the same service, hours and kind of help, and the same start to its name
// ("Mother and baby care" in "Mother and baby care, 3 months"). Only when there is no doubt which one it is.
export function monthlyTwin(pack, plans) {
  if (!pack.months) return null;
  const about = plan => plan.name.replace(/,[^,]*$/, '');
  const same = plans.filter(plan => plan.period === 'month' && !plan.months && plan.visit_minutes === pack.visit_minutes && about(plan) === about(pack));
  return same.length === 1 ? same[0] : null;
}

// What one visit comes to, so plans of different sizes can be compared.
const eachVisit = plan => plan.visits && plan.period !== 'visit' ? `About ${paise(Math.round(plan.price_paise / (plan.visits * (plan.months ?? 1)) / 100) * 100)} a visit` : '';

export const planLines = plan => plan.includes ? `<ul class="inclusions" data-own>${plan.includes.split('\n').map(line => `<li>${escape(line)}</li>`).join('')}</ul>` : '';
// The kinds of help among some plans, each with its own plans, starting with the kind that costs least.
export function kindsOf(plans) {
  const kinds = new Map();
  for (const plan of [...plans].sort((a, b) => a.price_paise - b.price_paise)) kinds.set(plan.kind || '', [...kinds.get(plan.kind || '') ?? [], plan]);
  return [...kinds].map(([kind, plans]) => ({ kind, plans }));
}
export const kindName = kind => kind ? own(kind) : 'Standard';
// Every plan on a line of its own, under a heading for each kind of help when there is more than one.
export function planRows(plans, heading = 'h3') {
  const kinds = kindsOf(plans);
  if (kinds.length < 2) return rows(kinds.flatMap(item => item.plans), heading);
  return kinds.map(({ kind, plans }) => `<p class="kind-heading">${kindName(kind)}</p>${rows(plans, heading)}`).join('');
}
const rows = (plans, heading) => `<ul class="plan-list">${plans.map(plan => `<li class="plan">
      <div><${heading}>${own(plan.name)}</${heading}>
        ${plan.summary ? `<p class="plan-summary">${own(plan.summary)}</p>` : ''}
        ${planTerms(plan) ? `<p class="plan-terms">${escape(planTerms(plan))}</p>` : ''}
        ${plan.includes ? `<details class="plan-includes"><summary>What’s included<span class="visually-hidden" data-own>: ${escape(plan.name)}</span></summary>${planLines(plan)}</details>` : ''}</div>
      <div class="plan-cost"><p class="plan-price">${planPrice(plan)}</p>${eachVisit(plan) ? `<p class="muted">${eachVisit(plan)}</p>` : ''}
        <button type="button" class="btn btn-secondary" data-action="subscribe" data-category="${escape(plan.category)}" data-plan="${plan.id}">Choose this plan<span class="visually-hidden" data-own>: ${escape(plan.name)}</span></button></div>
    </li>`).join('')}</ul>`;
export const notYet = category => `<div class="plan-soon"><p>Prices for this service aren’t published yet.</p>
  <button type="button" class="btn btn-secondary" data-action="subscribe" data-category="${escape(category)}">Tell me when it opens</button></div>`;
export const plansFor = (service, site) => (site.plans ?? []).filter(plan => plan.category === service.name);
// Services with a published price come first, so a page opens on something a family can choose today.
export const pricedFirst = site => [...services].sort((a, b) => Boolean(plansFor(b, site).length) - Boolean(plansFor(a, site).length));
// The service a page starts on: elderly care when it has a price, and otherwise the first that has one.
export const startingService = site => pricedFirst(site).find(service => service.id === 'elderly-care' && plansFor(service, site).length) ?? pricedFirst(site)[0];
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
