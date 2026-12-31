import { services } from './services.js';
import { whenText } from './areas.js';
import { escape, own, paise, visitLength } from './components.js';
import { kindName, planPrice, pricedFirst, startingService } from './site-data.js';

// The price builder on the homepage and the Plans page. It only ever offers combinations the founder has published:
// first the kind of help, then how often, then how long each visit is. What it ends on is a real plan.
const oftenOf = plan => plan.months ? `${plan.months} months` : { visit:'One visit', week:'Every week', month:'Every month' }[plan.period];
const hoursOf = plan => String(plan.visit_minutes ?? '');
const hoursText = minutes => !minutes ? 'Agreed with you' : minutes % 60 ? visitLength(minutes) : `${minutes / 60} ${Number(minutes) === 60 ? 'hour' : 'hours'}`;

// What tells two plans apart when they are equally often and equally long: the kind of help the founder gave them, or
// else the first part of their names ("Baby care" in "Baby care, 4 hours").
const namings = [plan => plan.kind || '', plan => plan.name.replace(/,[^,]*$/, ''), plan => plan.name];
const naming = plans => namings.find(name => new Set(plans.map(plan => [name(plan), oftenOf(plan), hoursOf(plan)].join('|'))).size === plans.length) ?? namings[2];

// choice: {category, kind, often, hours}. Whatever isn't offered together falls back to the nearest that is.
// kept: the id of a plan chosen earlier, which is the same in every language while the names are not.
export function choosePlan(plans, choice) {
  const offered = plans.filter(plan => plan.category === choice.category).sort((a, b) => a.price_paise - b.price_paise);
  const steps = { kind:naming(offered), often:oftenOf, hours:hoursOf };
  const before = offered.find(plan => plan.id === Number(choice.kept));
  if (before) choice = Object.fromEntries(Object.entries(steps).map(([name, read]) => [name, read(before)]));
  let left = offered;
  const groups = Object.entries(steps).map(([name, read]) => {
    const here = new Set(left.map(read));
    const value = here.has(choice[name]) ? choice[name] : name === 'often' && here.has('Every month') ? 'Every month' : [...here][0];
    const values = [...new Set(offered.map(read))];
    if (name === 'hours') values.sort((a, b) => a - b);
    if (name === 'often') values.sort((a, b) => (offered.find(plan => read(plan) === a).months ?? 0) - (offered.find(plan => read(plan) === b).months ?? 0));
    left = left.filter(plan => read(plan) === value);
    return { name, options:values.map(item => ({ value:item, open:here.has(item), chosen:item === value })) };
  });
  return { plan:left[0] ?? null, groups };
}

export function describePlan({category, days, periods}) {
  if (!days.length) return 'Choose your days and times, or add them later.';
  if (!periods.length) return 'Choose at least one time of day.';
  return `${category} ${whenText({days, periods})}.`;
}

// The days and times on the homepage sit further down the page and belong to this form by its id.
export function readPlan(form) {
  const data = new FormData(form);
  return {category:data.get('category'), kind:data.get('kind') ?? undefined, often:data.get('often') ?? undefined, hours:data.get('hours') ?? undefined,
    days:data.getAll('days'), periods:data.getAll('periods'), plan:data.get('plan') || ''};
}

const questions = { kind:'Which kind of help fits best?', often:'How often?', hours:'How many hours a visit?' };
const optionText = (name, value) => name === 'kind' ? kindName(value) : name === 'hours' ? hoursText(value) : value;
const asked = groups => groups.filter(group => group.options.length > 1);
const questionList = groups => asked(groups).map(({ name, options }) => `<fieldset class="options"><legend>${questions[name]}</legend>
    <div>${options.map(option => `<label class="option"><input type="radio" name="${name}" value="${escape(option.value)}" ${option.chosen ? 'checked' : ''} ${option.open ? '' : 'disabled'}><span>${optionText(name, option.value)}</span></label>`).join('')}</div></fieldset>`).join('');

// "₹8,500" as wheels that turn to the next price (pages.css).
const wheels = text => [...text].map(letter => /\d/.test(letter) ? `<span class="wheel" data-digit="${letter}"><span>${[...'0123456789'].join('\n')}</span></span>` : `<span>${letter}</span>`).join('');
const unitText = plan => planPrice(plan).replace(/^\S+ /, '');
// What a visit and an hour come to, so plans of different sizes can be compared.
function aboutText(plan) {
  const visit = plan.period === 'visit' ? plan.price_paise : plan.visits && plan.price_paise / (plan.visits * (plan.months ?? 1));
  if (!visit) return '';
  const hour = plan.visit_minutes > 60 ? `${paise(Math.round(visit / plan.visit_minutes * 60 / 100) * 100)} an hour` : '';
  return [plan.period === 'visit' ? '' : `${paise(Math.round(visit / 100) * 100)} a visit`, hour].filter(Boolean).join(', ');
}
const fact = ([name, value]) => value ? `<div><dt>${name}</dt><dd>${value}</dd></div>` : '';

function priceDetails({ plan, groups }, service) {
  if (!plan) return `<p class="price-name">${escape(service.name)}</p><p class="price-soon">Prices coming soon</p>
    <p class="muted">We haven’t published a plan for this service yet. We can tell you when it opens.</p>
    <button class="btn btn-primary" type="submit">Tell me when it opens</button>`;
  const timed = asked(groups).some(group => group.name === 'hours');
  return `<input type="hidden" name="plan" value="${plan.id}"><p class="price-name">${own(plan.name)}</p>
    <div class="price-figure" aria-hidden="true" data-price="${paise(plan.price_paise)}">${wheels(paise(plan.price_paise))}</div><p class="price-unit" aria-hidden="true">${unitText(plan)}</p>
    <dl class="price-facts">${[['Visits', plan.period === 'visit' ? 'One' : plan.visits && `${plan.visits} a ${plan.period}`], ['Each visit', timed ? '' : hoursText(plan.visit_minutes)],
      ['Notice to stop', plan.notice_days ? `${plan.notice_days} days` : 'None'], ['About', aboutText(plan)], ['Due before you approve someone', '₹0']].map(fact).join('')}</dl>
    ${plan.summary ? `<p class="muted">${own(plan.summary)}</p>` : ''}
    <button class="btn btn-primary" type="submit">Choose this plan</button>`;
}
const spoken = ({ plan }) => plan ? planPrice(plan) : 'Prices coming soon';

export function planner(site = {}) {
  const plans = site.plans ?? [];
  const service = startingService(site);
  const chosen = choosePlan(plans, { category:service.name });
  return `<form class="planner" data-planner id="plan-form" aria-label="Build your plan">
    <div class="planner-choices">
      <fieldset class="options planner-services"><legend>What do you need?</legend>
        <div>${pricedFirst(site).map(({ name }) => `<label class="option"><input type="radio" name="category" value="${escape(name)}" ${name === service.name ? 'checked' : ''}><span>${escape(name)}</span></label>`).join('')}</div></fieldset>
      <div class="planner-questions" data-plan-questions="${escape(service.name)}">${questionList(chosen.groups)}</div>
    </div>
    <div class="price-panel" data-service="${service.id}"><p class="visually-hidden" role="status" data-plan-said>${spoken(chosen)}</p><div data-plan-price>${priceDetails(chosen, service)}</div></div>
  </form>`;
}

// The choice is kept for this tab, so changing the language or coming back from another page doesn't undo it.
const saved = 'planner';
const keep = choice => { try { sessionStorage.setItem(saved, JSON.stringify(choice)); } catch { /* Private windows may refuse. */ } };
const kept = () => { try { return JSON.parse(sessionStorage.getItem(saved)); } catch { return null; } };
// What someone has ticked so far, for pages that don't show the days themselves.
export const keptTimes = () => ({ days:kept()?.days ?? [], periods:kept()?.periods ?? [] });

function update(form, site, choice = readPlan(form)) {
  form.dataset.touched = ''; // What is on screen is now the visitor's own choice.
  const service = services.find(item => item.name === choice.category);
  const chosen = choosePlan(site.plans ?? [], choice);
  const questions = form.querySelector('[data-plan-questions]');
  // The same questions stay where they are, so the keyboard keeps its place. Only what can be chosen changes.
  if (questions.dataset.planQuestions === choice.category) {
    for (const { name, options } of chosen.groups) for (const option of options) {
      const input = [...questions.querySelectorAll(`[name=${name}]`)].find(item => item.value === option.value);
      if (input) Object.assign(input, { checked:option.chosen, disabled:!option.open });
    }
  } else {
    questions.dataset.planQuestions = choice.category;
    questions.innerHTML = questionList(chosen.groups);
  }
  form.querySelector('.price-panel').dataset.service = service.id;
  form.querySelector('[data-plan-said]').textContent = spoken(chosen);
  const price = form.querySelector('[data-plan-price]');
  const before = price.querySelector('[data-price]');
  price.innerHTML = priceDetails(chosen, service);
  turn(before, price.querySelector('[data-price]'));
  // Elsewhere on the page: the days, and the sample dashboard.
  for (const line of document.querySelectorAll('[data-plan-summary]')) line.textContent = describePlan(choice);
  for (const line of document.querySelectorAll('[data-plan-chosen]')) line.innerHTML = chosenPlan(chosen, service);
  return chosen;
}
export const chosenPlan = ({ plan }, service) => plan ? `${own(plan.name)}<strong>${planPrice(plan)}</strong>` : `${escape(service.name)}<strong>Prices coming soon</strong>`;
// Puts the old wheels back and turns them to the new price, when both have as many digits.
function turn(before, after) {
  if (!before || !after || before.dataset.price.length !== after.dataset.price.length) return;
  const digits = [...after.dataset.price];
  before.dataset.price = after.dataset.price;
  after.replaceWith(before);
  before.getBoundingClientRect(); // The browser has to see where they stood.
  [...before.children].forEach((wheel, index) => { if (wheel.dataset.digit) wheel.dataset.digit = digits[index]; });
}

export function restorePlan(root, site) {
  const form = root.querySelector('[data-planner]');
  const choice = form && kept();
  if (!choice || !services.some(service => service.name === choice.category)) return;
  const times = [...form.elements].filter(input => ['days', 'periods'].includes(input.name));
  for (const input of times) input.checked = choice[input.name]?.includes(input.value) ?? false;
  for (const input of form.querySelectorAll('[name=category]')) input.checked = input.value === choice.category;
  update(form, site, { days:[], periods:[], category:choice.category, kept:choice.plan, ...times.length ? readPlan(form) : keptTimes() });
}

export function setupPlanner(root, site) {
  root.addEventListener('change', event => {
    const form = event.target.form;
    if (!form?.matches('[data-planner]')) return;
    const choice = readPlan(form);
    if (!form.elements.days) Object.assign(choice, keptTimes());
    update(form, site(), choice);
    keep({ category:choice.category, plan:readPlan(form).plan, days:choice.days, periods:choice.periods });
  });
}
