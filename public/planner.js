import { services } from './services.js';
import { weekdays, dayParts, whenText } from './areas.js';
import { escape } from './components.js';

// The homepage week planner, drawn as an urli: a bowl of water where each chosen day opens a flower. Days and times of day use the same ids as a care request,
// so the choice carries straight into the request form.
const start = {category:'Cooking', days:['mon','tue','wed','thu','fri'], periods:['evening']};
const partLabel = label => label.match(/^(.*?) \((.*)\)$/).slice(1);

export function describePlan({category, days, periods}) {
  if (!days.length) return 'Choose at least one day.';
  if (!periods.length) return 'Choose at least one time of day.';
  return `${category} ${whenText({days, periods})}.`;
}

export const planComplete = plan => Boolean(plan.days.length && plan.periods.length);

export function readPlan(form) {
  const data = new FormData(form);
  return {category:data.get('category'), days:data.getAll('days'), periods:data.getAll('periods')};
}

export function planner() {
  return `<form class="planner" data-planner aria-labelledby="planner-title">
    <h2 id="planner-title">When do you need help?</h2>
    <fieldset class="planner-services"><legend class="visually-hidden">Service</legend>
      ${services.map(({name}) => `<label><input type="radio" name="category" value="${escape(name)}" ${name === start.category ? 'checked' : ''}><span>${escape(name)}</span></label>`).join('')}
    </fieldset>
    <fieldset class="planner-days"><legend class="visually-hidden">Days</legend>
      <div class="urli">
        ${weekdays.map(([id, label]) => `<label data-day="${id}"><input type="checkbox" name="days" value="${id}" ${start.days.includes(id) ? 'checked' : ''}><i class="flower"></i><span>${label}</span></label>`).join('')}
      </div>
    </fieldset>
    <fieldset class="planner-times"><legend class="visually-hidden">Times of day</legend>
      ${dayParts.map(([id, label]) => {
        const [name, hours] = partLabel(label);
        return `<label><input type="checkbox" name="periods" value="${id}" ${start.periods.includes(id) ? 'checked' : ''}><span>${name}<small>${hours}</small></span></label>`;
      }).join('')}
    </fieldset>
    <div class="planner-result">
      <p role="status" data-plan-summary>${escape(describePlan(start))}</p>
      <button class="btn btn-primary" type="submit">Request ${escape(start.category.toLowerCase())}</button>
      <small>Free to send. You add your area and budget next.</small>
    </div>
  </form>`;
}

export function setupPlanner(root) {
  root.addEventListener('change', event => {
    const form = event.target.closest('[data-planner]');
    if (!form) return;
    form.dataset.touched = ''; // Ends the opening animation, so flowers answer taps at once.
    event.target.closest('[data-day]')?.toggleAttribute('data-opened', event.target.checked); // Ripples around this flower only.
    const plan = readPlan(form);
    form.querySelector('[data-plan-summary]').textContent = describePlan(plan);
    form.querySelector('[type=submit]').textContent = 'Request ' + plan.category.toLowerCase();
  });
}
