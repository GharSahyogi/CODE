import { services } from './services.js';
import { weekdays, dayParts, whenText } from './areas.js';
import { escape, own, paise } from './components.js';
import { planPrice, planTerms } from './site-data.js';

// The homepage plan builder. Days and times use the same ids as the subscription form, so the choice carries straight
// into it. The house beside it has a window for each time of each day, and lights the ones you choose.
const start = {category:'Cooking', days:['mon','tue','wed','thu','fri'], periods:['evening']};
const partLabel = label => label.match(/^(.*?) \((.*)\)$/).slice(1);

// About how many visits a week like this comes to in a month.
export const visitsIn = ({days, periods}) => Math.round(days.length * periods.length * 52 / 12);

export function describePlan({category, days, periods}) {
  if (!days.length) return 'Choose at least one day.';
  if (!periods.length) return 'Choose at least one time of day.';
  return `${category} ${whenText({days, periods})}.`;
}
export const planComplete = plan => Boolean(plan.days.length && plan.periods.length);

export function readPlan(form) {
  const data = new FormData(form);
  return {category:data.get('category'), days:data.getAll('days'), periods:data.getAll('periods'), plan:data.get('plan') || ''};
}

// What a plan gives and costs over an average month, so weekly, monthly and per-visit prices can be compared.
const weeksInMonth = 52 / 12;
function overMonth(plan, visits) {
  if (plan.period === 'visit') return {visits, cost:plan.price_paise * visits};
  const times = plan.period === 'week' ? weeksInMonth : 1;
  return {visits:plan.visits ? plan.visits * times : null, cost:Math.round(plan.price_paise * times / (plan.months ?? 1))};
}
// The published plan for this service that fits what was chosen. Months differ by a few days, so plans within half a week's
// visits fit equally well, and the one that costs least over the month comes first. A price for each visit fits any number of
// visits, so it is suggested only when the service has no weekly or monthly plan.
export function closestPlan(plans = [], category, visits) {
  const halfWeek = visits / weeksInMonth / 2;
  const offered = plans.filter(plan => plan.category === category);
  const regular = offered.filter(plan => plan.period !== 'visit');
  const ranked = (regular.length ? regular : offered).map(plan => {
    const month = overMonth(plan, visits);
    return {plan, cost:month.cost, away:month.visits === null ? Number.MAX_VALUE : Math.max(0, Math.abs(month.visits - visits) - halfWeek)};
  });
  return ranked.sort((a, b) => a.away - b.away || a.cost - b.cost)[0]?.plan ?? null;
}

// Decorative: the sentence under it says the same thing.
const weekInLights = ({days, periods}) => `<div class="week-lights" aria-hidden="true">${dayParts.map(([part]) => weekdays.map(([day]) => `<i${days.includes(day) && periods.includes(part) ? ' class="is-lit"' : ''}></i>`).join('')).join('')}</div>`;

function result(choice, plans) {
  const visits = visitsIn(choice);
  const plan = planComplete(choice) ? closestPlan(plans, choice.category, visits) : null;
  return `${weekInLights(choice)}<div role="status"><p data-plan-summary>${escape(describePlan(choice))}</p>
      ${visits ? `<p class="planner-count">About ${visits} visits a month</p>` : ''}</div>
    ${plan ? `<input type="hidden" name="plan" value="${plan.id}">
      <div class="planner-plan"><p>Closest plan: <strong>${own(plan.name)}</strong></p>
        <p class="plan-price">${planPrice(plan)}</p>
        ${plan.period === 'month' && !plan.months ? '' : `<p>About ${paise(Math.round(overMonth(plan, visits).cost / 100) * 100)} a month</p>`}
        ${planTerms(plan) ? `<p class="muted">${escape(planTerms(plan))}</p>` : ''}</div>
      <div class="actions"><button class="btn btn-primary" type="submit">Choose this plan</button><a class="btn btn-ghost" href="/plans">Compare all plans</a></div>`
    : `<div class="planner-plan"><p>${plans.some(item => item.category === choice.category) ? 'Choose your days and times to see your plan.' : 'Prices for this service aren’t published yet.'}</p></div>
      <div class="actions"><button class="btn btn-primary" type="submit">${plans.some(item => item.category === choice.category) ? 'Choose this plan' : 'Tell me when it opens'}</button></div>`}`;
}

export function planner({plans = []} = {}) {
  return `<form class="planner" data-planner aria-labelledby="planner-title">
    <h2 id="planner-title">Build your plan</h2>
    <fieldset class="planner-services"><legend class="visually-hidden">What do you need?</legend>
      ${services.map(({id, name, chooseFor}) => `<label><input type="radio" name="category" value="${escape(name)}" ${name === start.category ? 'checked' : ''}>
        <img src="/care/square-${id}.webp" width="640" height="640" loading="lazy" alt=""><span><strong>${escape(name)}</strong><small>${escape(chooseFor)}</small></span></label>`).join('')}
    </fieldset>
    <fieldset class="planner-days"><legend>Which days?</legend>
      ${weekdays.map(([id, label]) => `<label data-day="${id}"><input type="checkbox" name="days" value="${id}" ${start.days.includes(id) ? 'checked' : ''}><span>${label}</span></label>`).join('')}
    </fieldset>
    <fieldset class="planner-times"><legend>What time of day?</legend>
      ${dayParts.map(([id, label]) => {
        const [name, hours] = partLabel(label);
        return `<label><input type="checkbox" name="periods" value="${id}" ${start.periods.includes(id) ? 'checked' : ''}><span>${name}<small>${hours}</small></span></label>`;
      }).join('')}
    </fieldset>
    <div class="planner-result" data-plan-result>${result(start, plans)}</div>
  </form>`;
}

// The choice is kept for this tab, so changing the language or coming back from another page doesn't undo it.
const saved = 'planner';
const keep = choice => { try { sessionStorage.setItem(saved, JSON.stringify(choice)); } catch { /* Private windows may refuse. */ } };
const kept = () => { try { return JSON.parse(sessionStorage.getItem(saved)); } catch { return null; } };

const update = (form, site) => {
  form.dataset.touched = ''; // What is on screen is now the visitor's own choice.
  form.querySelector('[data-plan-result]').innerHTML = result(readPlan(form), site.plans ?? []);
};
export function restorePlan(root, site) {
  const form = root.querySelector('[data-planner]');
  const choice = form && kept();
  if (!choice || !Array.isArray(choice.days) || !Array.isArray(choice.periods)) return;
  for (const input of form.querySelectorAll('[name=days], [name=periods]')) input.checked = choice[input.name].includes(input.value);
  for (const input of form.querySelectorAll('[name=category]')) if (input.value === choice.category) input.checked = true;
  update(form, site);
}

export function setupPlanner(root, site) {
  root.addEventListener('change', event => {
    const form = event.target.closest('[data-planner]');
    if (!form) return;
    const { category, days, periods } = readPlan(form);
    keep({ category, days, periods });
    update(form, site());
  });
}
