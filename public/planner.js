import { services } from './services.js';
import { weekdays, dayParts, whenText } from './areas.js';
import { escape, own, paise } from './components.js';
import { planPrice, planTerms } from './site-data.js';

// The homepage plan builder, drawn as the wall calendar where many homes already tick off the days their help comes.
// It shows a real month, so a family sees how many visits its week adds up to and which plan is closest.
// Days and times use the same ids as the subscription form, so the choice carries straight into it.
const start = {category:'Cooking', days:['mon','tue','wed','thu','fri'], periods:['evening']};
const partLabel = label => label.match(/^(.*?) \((.*)\)$/).slice(1);
const monthText = new Intl.DateTimeFormat('en-IN', {month:'long', year:'numeric', timeZone:'UTC'});

// The next full month in India: the first one a new subscription would run all the way through.
export function nextMonth(now = Date.now()) {
  const today = new Date(now + 330 * 60_000);
  const first = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 1));
  const length = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return {name:monthText.format(first), offset:(first.getUTCDay() + 6) % 7, length};
}
// Every date in the month that falls on one weekday (0 is Monday), with a gap where the month hasn't started.
function datesOf(index, {offset, length}) {
  const first = index - offset + 1;
  return Array.from({length:Math.ceil((offset + length) / 7)}, (_, week) => first + week * 7).map(date => date > 0 && date <= length ? date : null);
}
export const visitsIn = ({days, periods}, month) => periods.length * weekdays.reduce((sum, [id], index) =>
  sum + (days.includes(id) ? datesOf(index, month).filter(Boolean).length : 0), 0);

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

// What a plan gives and costs over the month on the calendar, so weekly, monthly and per-visit prices can be compared.
// weeks: how many of the family's own weeks fit in it, counted from the days they ticked. A month with five Mondays has more.
function overMonth(plan, visits, weeks) {
  if (plan.period === 'visit') return {visits, cost:plan.price_paise * visits};
  const times = plan.period === 'week' ? weeks : 1;
  return {visits:plan.visits ? plan.visits * times : null, cost:Math.round(plan.price_paise * times)};
}
// The published plan for this service that fits what was ticked. Months differ by a few days, so plans within half a week's
// visits fit equally well, and the one that costs least over the month comes first.
export function closestPlan(plans = [], category, visits, weekly = visits * 7 / 30.4) {
  const weeks = weekly ? visits / weekly : 0;
  const ranked = plans.filter(plan => plan.category === category).map(plan => {
    const month = overMonth(plan, visits, weeks);
    return {plan, cost:month.cost, away:month.visits === null ? Number.MAX_VALUE : Math.max(0, Math.abs(month.visits - visits) - weekly / 2)};
  });
  return ranked.sort((a, b) => a.away - b.away || a.cost - b.cost)[0]?.plan ?? null;
}

function result(choice, plans, month) {
  const visits = visitsIn(choice, month);
  const weekly = choice.days.length * choice.periods.length;
  const plan = planComplete(choice) ? closestPlan(plans, choice.category, visits, weekly) : null;
  return `<div role="status"><p data-plan-summary>${escape(describePlan(choice))}</p>
      ${visits ? `<p class="planner-count">${visits} ${visits === 1 ? 'visit' : 'visits'} in ${month.name}</p>` : ''}</div>
    ${plan ? `<input type="hidden" name="plan" value="${plan.id}">
      <div class="planner-plan"><p>Closest plan: <strong>${own(plan.name)}</strong></p>
        <p class="plan-price">${planPrice(plan)}</p>
        ${plan.period === 'month' ? '' : `<p>About ${paise(Math.round(overMonth(plan, visits, visits / weekly).cost / 100) * 100)} in ${month.name}</p>`}
        ${planTerms(plan) ? `<p class="muted">${escape(planTerms(plan))}</p>` : ''}</div>
      <div class="actions"><button class="btn btn-primary" type="submit">Choose this plan</button><a class="btn btn-ghost" href="/plans">Compare all plans</a></div>`
    : `<div class="planner-plan"><p>${plans.some(item => item.category === choice.category) ? 'Tick the days and times to see your plan.' : 'Prices for this service aren’t published yet.'}</p></div>
      <div class="actions"><button class="btn btn-primary" type="submit">${plans.some(item => item.category === choice.category) ? 'Choose this plan' : 'Tell me when it opens'}</button></div>`}`;
}

export function planner({plans = []} = {}, now = Date.now()) {
  const month = nextMonth(now);
  return `<form class="planner" data-planner data-month="${escape(JSON.stringify(month))}" aria-labelledby="planner-title">
    <h2 id="planner-title" class="visually-hidden">Build your month</h2>
    <fieldset class="planner-services"><legend>What do you need?</legend>
      ${services.map(({name}) => `<label><input type="radio" name="category" value="${escape(name)}" ${name === start.category ? 'checked' : ''}><span>${escape(name)}</span></label>`).join('')}
    </fieldset>
    <fieldset class="planner-days"><legend class="visually-hidden">Days</legend>
      <div class="calendar">
        <p class="calendar-month">${month.name}</p>
        <div class="calendar-days">${weekdays.map(([id, label], index) => `<label data-day="${id}"><input type="checkbox" name="days" value="${id}" ${start.days.includes(id) ? 'checked' : ''}><span>${label}</span>
          <span class="dates" aria-hidden="true">${datesOf(index, month).map(date => `<i${date ? '' : ' data-empty'}>${date ?? ''}</i>`).join('')}</span></label>`).join('')}</div>
      </div>
    </fieldset>
    <fieldset class="planner-times"><legend>What time of day?</legend>
      ${dayParts.map(([id, label]) => {
        const [name, hours] = partLabel(label);
        return `<label><input type="checkbox" name="periods" value="${id}" ${start.periods.includes(id) ? 'checked' : ''}><span>${name}<small>${hours}</small></span></label>`;
      }).join('')}
    </fieldset>
    <div class="planner-result" data-plan-result>${result(start, plans, month)}</div>
  </form>`;
}

// The choice is kept for this tab, so changing the language or coming back from another page doesn't undo it.
const saved = 'planner';
const keep = choice => { try { sessionStorage.setItem(saved, JSON.stringify(choice)); } catch { /* Private windows may refuse. */ } };
const kept = () => { try { return JSON.parse(sessionStorage.getItem(saved)); } catch { return null; } };

const update = (form, site) => {
  form.dataset.touched = ''; // Ends the opening animation, so ticks answer at once.
  form.querySelector('[data-plan-result]').innerHTML = result(readPlan(form), site.plans ?? [], JSON.parse(form.dataset.month));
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
